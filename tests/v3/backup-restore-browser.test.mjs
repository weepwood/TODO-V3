import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7-04 real IndexedDB isolation, interrupted page, atomic root abort and restart',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/backup-restore.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; worker-src 'self' blob:");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><button id="export">导出</button><input id="file" type="file"><pre id="result"></pre><input id="restore-file" type="file"><pre id="recovery-result"></pre><script src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{for(const legacy of [true,false]){
   const context=await browser.newContext({acceptDownloads:true}),url='http://127.0.0.1:'+server.address().port;
   const page=async()=>{const p=await context.newPage();p.setDefaultTimeout(45000);await p.goto(url);await p.waitForFunction(()=>window.recoveryFixture);return p};
   const src=await page();await src.evaluate(legacy=>window.fixture.seed(legacy),legacy);
   await src.evaluate(()=>window.recoveryFixture.retainDraft());
   const dl=src.waitForEvent('download');await src.locator('#export').click();const download=await dl,path=await download.path();
   const frames=readFileSync(path,'utf8').trimEnd().split('\n').map(JSON.parse);
   const records=frames.filter(f=>f.type==='record');
   const goals=records.filter(f=>f.section==='goals').map(({key,kind,payload})=>({key,kind,payload}));
   assert.deepEqual(goals.map(g=>g.key),legacy?['project-goals']:['project-goals','project-goals:history']);
   assert.equal(goals[0].payload.length,1);
   if(!legacy)assert.deepEqual(goals[1].payload,[{at:'2026-12-05T00:00:00.000Z',action:'create',goal:goals[0].payload[0]}]);
   const expectedHashes=frames.filter(f=>f.type==='record'&&f.section==='attachment-metadata').map(f=>f.payload.sha256);
   const inspect=await page(),initial=await inspect.evaluate(()=>window.recoveryFixture.status('00000000-0000-4000-8000-000000000000'));
   let published=0;
   for(const mode of ['close-tab','before-root','root-transaction','after-root','success']){
    const p=await page(),key=await p.evaluate(()=>window.recoveryFixture.reserve());
    await p.locator('#restore-file').setInputFiles(path);
    await p.evaluate(({key,mode})=>{void window.recoveryFixture.start(key,mode)},{key,mode});
    if(mode==='close-tab')await p.waitForFunction(()=>document.querySelector('#recovery-result').textContent==='interrupted-at-batch');
    else await p.waitForFunction(()=>{const t=document.querySelector('#recovery-result').textContent;return t.startsWith('ERROR')||t.startsWith('{')});
    if(mode!=='close-tab'){
     const t=await p.locator('#recovery-result').textContent();
     if(mode==='success')assert.match(t,/"published"/);else assert.match(t,/simulated renderer interruption/);
    }
    await p.close(); // true page teardown and fresh DB connection
    const result=await inspect.evaluate(key=>window.recoveryFixture.status(key),key);
    assert.deepEqual(result.current,initial.current);
    if(mode==='after-root'||mode==='success'){
     published++;assert.equal(result.published,true);assert.equal(result.records,records.length);
     assert.deepEqual(result.goals,goals);
     if(legacy)assert.equal(result.records,28);
     else assert.equal(result.records,29);
     assert.equal(result.draftMatches,true);assert.equal(result.visible,8);
     assert.deepEqual(result.indexes,Array(12).fill(true));assert.deepEqual(result.hashes,expectedHashes);
     assert.equal(result.pending,0);assert.equal(result.nextPush,null);assert.equal(result.theme,'dark');assert.equal(result.syncRejected,true);
    }else{
     assert.equal(result.published,false);
     const residual=await inspect.evaluate(key=>window.recoveryFixture.cleanup(key),key);
     assert.equal(residual.length,1);assert.equal(JSON.parse(residual[0][1]).state,'aborted');
    }
    assert.equal(result.roots,published);
    console.log('R704_RESTORE_IDB',engine.name(),mode,JSON.stringify({legacy,published:result.published,roots:result.roots,sourceUnchanged:true,records:result.records??0,indexes:result.indexes?.filter(Boolean).length??0,attachments:result.hashes?.length??0}));
   }
   await src.evaluate(()=>window.fixture.cleanup());await context.close();
  }}finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
