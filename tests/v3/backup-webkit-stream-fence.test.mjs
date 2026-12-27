import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from 'esbuild';
import {webkit} from 'playwright';

test('WebKit file-backed streaming and exact 8 MiB fallback fence',async()=>{
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const bundle=await build({stdin:{contents:"import {createBackupDownloadSink} from './src/services/v3/backup-browser.ts';window.makeSink=createBackupDownloadSink;",resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser',target:'es2022'});
 const server=createServer((req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; worker-src 'self' blob:");
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}
  else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script src="/fixture.js"></script>')}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const profile=mkdtempSync(join(tmpdir(),'todo-r704-webkit-fence-'));let context;
 try{
  context=await webkit.launchPersistentContext(profile,{headless:true});
  const page=context.pages()[0]??await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.makeSink);
  const evidence=await page.evaluate(async()=>{
   const limit=8*1024*1024,chunk=new Uint8Array(65536).fill(91),root=await navigator.storage.getDirectory();
   const count=async()=>{let n=0;for await(const key of root.keys())if(key.startsWith('todo-v3-export-'))n++;return n};
   const initial=await count();const streamed=await window.makeSink();
   try{
    // Concurrent initial writes and an overlapping seal must preserve order.
    await Promise.all([streamed.write(chunk),streamed.write(new Uint8Array(chunk.length).fill(42))]);
    for(let i=2;i<128;i++)await streamed.write(chunk);
    const [,sealed]=await Promise.all([streamed.write(new Uint8Array(chunk.length).fill(99)),streamed.seal()]);
    if(sealed.mode!=='opfs'||sealed.size!==129*chunk.length)throw Error('OPFS streaming mismatch');
    let file;for await(const key of root.keys())if(key.startsWith('todo-v3-export-'))file=await (await root.getFileHandle(key)).getFile();
    if(!file||file.size!==sealed.size)throw Error('OPFS file missing');
    for(let i=0;i<file.size;i+=chunk.length){const b=new Uint8Array(await file.slice(i,i+chunk.length).arrayBuffer());const expected=i===chunk.length?42:i===128*chunk.length?99:91;if(b.length!==chunk.length||b.some(v=>v!==expected))throw Error('OPFS slice mismatch')}
   }finally{await streamed.dispose()}
   const clean=await count()===initial;
   // Inject only the unavailable directory operation. WebKit can replace
   // the JS wrapper for navigator.storage between the two fallback runs.
   let attempts=0;
   const unavailable=async()=>{attempts++;throw Error('synthetic OPFS unavailable')};
   const exact=await window.makeSink(unavailable);
   try{
    for(let i=0;i<128;i++)await exact.write(chunk);
    const sealed=await exact.seal();
    if(sealed.mode!=='bounded-blob'||sealed.size!==limit)throw Error('exact fallback mismatch');
   }finally{await exact.dispose()}
   const over=await window.makeSink(unavailable);let rejected=false,unsealable=false;
   try{
    for(let i=0;i<128;i++)await over.write(chunk);
    if(over.mode!=='bounded-blob'||attempts!==2)throw Error('over-limit fallback did not run');
    try{await over.write(Uint8Array.of(1))}catch(e){rejected=/cannot deliver large streamed backup/.test(String(e))}
    try{await over.seal()}catch(e){unsealable=/size mismatch/.test(String(e))}
   }finally{await over.dispose()}
   return {opfsBytes:129*chunk.length,fallbackBytes:limit,rejected,unsealable,clean,remaining:await count()}
  });
  assert.deepEqual(evidence,{opfsBytes:8454144,fallbackBytes:8388608,rejected:true,unsealable:true,clean:true,remaining:0});console.log('WEBKIT_STREAM_FENCE',JSON.stringify(evidence));
 }finally{await context?.close();await new Promise(r=>server.close(r));rmSync(profile,{recursive:true,force:true})}
});
