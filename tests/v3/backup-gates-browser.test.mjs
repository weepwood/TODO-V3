import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7-04 full backup browser download, readback, cross-tab fence and attachment failure',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/backup-gates.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; worker-src 'self' blob:");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><button id="export">导出</button><input id="file" type="file"><pre id="result"></pre><script src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch(engine===chromium?{args:['--enable-precise-memory-info']}:{});try{
   const context=await browser.newContext({acceptDownloads:true}),url='http://127.0.0.1:'+server.address().port;
   const a=await context.newPage(),b=await context.newPage();await a.goto(url);await b.goto(url);
   for(const p of [a,b]){p.setDefaultTimeout(45000);await p.waitForFunction(()=>window.fixture)}
   await a.evaluate(()=>window.fixture.seed());
   // Synthetic reported quota on an actual browser database. Confirm
   // refusal before any export file or stage records are created.
   const snapshot=()=>a.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('todo-v3-records',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    const records=await new Promise((resolve,reject)=>{const r=db.transaction('records').objectStore('records').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});db.close();
    let files=[];try{const root=await navigator.storage.getDirectory();for await(const name of root.keys())files.push(name)}catch{}
    return {records,files:files.sort()};
   });
   const beforeCapacity=await snapshot();
   await a.evaluate(()=>window.fixture.setReportedQuota(1));
   await a.locator('#export').click();await a.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('ERROR'));
   assert.match(await a.locator('#result').textContent(),/capacity insufficient: backup requires [0-9]+ bytes; available 1 bytes/);
   assert.deepEqual(await snapshot(),beforeCapacity);
   await a.evaluate(()=>window.fixture.setReportedQuota(undefined));
   console.log('R706_BROWSER_CAPACITY',engine.name(),JSON.stringify({zeroRecordChanges:true,zeroFileChanges:true,available:1}));

   await b.evaluate(()=>window.fixture.holdWriter());
   await a.locator('#export').click();await a.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('ERROR'));
   assert.match(await a.locator('#result').textContent(),/close all workspace writer sessions/);
   await b.evaluate(()=>window.fixture.releaseWriter());
   await a.evaluate(()=>window.fixture.setPause(true));await a.locator('#export').click();await a.waitForFunction(()=>document.querySelector('#result').textContent==='paused');
   // One competing session would touch all three actual stores. It cannot
   // acquire the writer lease while the source is captured.
   await assert.rejects(b.evaluate(()=>window.fixture.attemptWriter()),/backup capture in progress/);
   const downloading=a.waitForEvent('download');await a.evaluate(()=>window.fixture.resume());const download=await downloading;
   await a.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('{'));
   const stats=JSON.parse(await a.locator('#result').textContent()),path=await download.path(),bytes=readFileSync(path);
   const records=bytes.toString().trimEnd().split('\n').map(JSON.parse).filter(r=>r.type==='record'),manifest=records.filter(r=>r.section==='attachment-metadata'),chunks=records.filter(r=>r.section==='attachment-binary');
   assert.equal(manifest.length,2);assert.equal(chunks.length,5);
   for(const m of manifest){const parts=chunks.filter(r=>r.payload.attachmentId===m.key).map(r=>Buffer.from(r.payload.base64,'base64'));const content=Buffer.concat(parts);
    assert.equal(content.length,m.payload.size);assert.equal(createHash('sha256').update(content).digest('hex'),m.payload.sha256);
    const i=Number(m.key.slice(-1));assert.deepEqual(content,Buffer.from(Uint8Array.from({length:m.payload.size},(_,j)=>(j*31+i)%251)));
   }
   assert.equal(records.find(r=>r.section==='preferences'&&r.key==='theme').payload,'dark');
   assert.equal(records.filter(r=>r.section==='notification-history').length,0);
   await a.locator('#file').setInputFiles(path);await a.waitForFunction(()=>document.querySelector('#result').textContent.includes('"parsed"'));
   const parsed=JSON.parse(await a.locator('#result').textContent());assert.equal(parsed.parsed,stats.count);assert.equal(parsed.profile,'full-local-v1');
   await a.locator('#file').setInputFiles({name:'bad.todov3backup',mimeType:'application/octet-stream',buffer:bytes.subarray(0,-7)});await a.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('ERROR'));
   await a.evaluate(()=>window.fixture.setPause(false));
   for(const mode of ['corrupt','missing','dangling']){
    await a.evaluate(mode=>window.fixture.change(mode),mode);
    // Reseed cache for dangling check without changing corrupted manifest.
    if(mode==='dangling')await a.evaluate(()=>window.fixture.repairAttachments());
    await a.locator('#export').click();await a.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('ERROR'));
    const message=await a.locator('#result').textContent();assert.match(message,mode==='corrupt'?/attachment content checksum/:mode==='missing'?/missing attachment/:/backup reference.*missing/);
   }
   console.log('R704_BROWSER',engine.name(),JSON.stringify({...stats,parseMs:parsed.elapsedMs,attachments:2,attachmentBytes:830010,chunks:5,concurrentRejected:2,invalidRejected:4}));
   // Separate clean workspace for large delivery (the first fixture is now deliberately corrupt).
   const largeContext=await browser.newContext({acceptDownloads:true});try{
    const p=await largeContext.newPage();p.setDefaultTimeout(45000);await p.goto(url);await p.waitForFunction(()=>window.fixture);
    await p.evaluate(()=>window.fixture.seed());await p.evaluate(()=>window.fixture.addLargeAttachment());
    const outcome=p.waitForEvent('download',{timeout:10000}).catch(()=>null);
    await p.locator('#export').click();await p.waitForFunction(()=>{const s=document.querySelector('#result').textContent;return s.startsWith('{')||s.startsWith('ERROR')});
    const text=await p.locator('#result').textContent();
    if(text.startsWith('ERROR')){assert.equal(engine,webkit);assert.match(text,/cannot deliver large streamed backup/);console.log('R704_BROWSER_LARGE',engine.name(),JSON.stringify({safeRejected:true,reason:text}));}
    else{
     const info=JSON.parse(text);assert.equal(info.mode,'opfs');assert.ok(info.bytes>8*1024*1024);const dl=await outcome;assert.ok(dl);await p.locator('#file').setInputFiles(await dl.path());await p.waitForFunction(()=>document.querySelector('#result').textContent.includes('"parsed"'));
     const parsed=JSON.parse(await p.locator('#result').textContent());assert.equal(parsed.parsed,info.count);console.log('R704_BROWSER_LARGE',engine.name(),JSON.stringify({...info,parseMs:parsed.elapsedMs}));
    }
    await p.evaluate(()=>window.fixture.cleanup());
   }finally{await largeContext.close()}
   await a.evaluate(()=>window.fixture.cleanup());await context.close();
  }finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
