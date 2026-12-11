import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7-05 real IndexedDB overwrite, page teardown and rollback publication',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/isolated-overwrite.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; worker-src 'self' blob:");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><pre id="result"></pre><script src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{
   const context=await browser.newContext(),url='http://127.0.0.1:'+server.address().port;
   const page=async()=>{const p=await context.newPage();p.setDefaultTimeout(45000);await p.goto(url);await p.waitForFunction(()=>window.fixture);return p};
   const inspector=await page(),{slot,key}=await inspector.evaluate(()=>window.fixture.seed()),initial=await inspector.evaluate(s=>window.fixture.status(s),slot);
   assert.equal(initial.title,'本机标题 1');
   let newKey;
   for(const mode of ['close-tab','switch-transaction','after-switch','rollback-after']){
    const p=await page();await p.evaluate(({slot,mode})=>{void window.fixture.run(slot,mode)},{slot,mode});
    if(mode==='close-tab')await p.waitForFunction(()=>document.querySelector('#result').textContent==='paused-candidate');
    else{await p.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('ERROR'));assert.match(await p.locator('#result').textContent(),/simulated/)}
    if(mode==='close-tab'){const blocked=await inspector.evaluate(s=>window.fixture.heal(s),slot);assert.equal(blocked.status,'blocked');assert.match(blocked.reason,/worker still holds/);}
    await p.close();
    const visible=await inspector.evaluate(s=>window.fixture.status(s),slot);
    assert.deepEqual(visible.source,initial.source);assert.deepEqual(visible.indexes,Array(12).fill(true));assert.equal(visible.queue,0);assert.equal(visible.nextPush,null);assert.equal(visible.entities,7);
    if(mode==='after-switch'){newKey=visible.active;assert.notEqual(newKey,key);assert.equal(visible.title,'远端标题 1');assert.equal(visible.status,'unresolved');assert.equal(visible.protections,1)}
    else if(mode==='rollback-after'){assert.notEqual(visible.active,newKey);assert.equal(visible.title,initial.title);assert.equal(visible.status,initial.status);assert.deepEqual(visible.audit,initial.audit);assert.equal(visible.protections,1)}
    else {assert.equal(visible.active,key);assert.equal(visible.title,initial.title);assert.deepEqual(visible.audit,initial.audit);assert.equal(visible.protections,0)}
    assert.ok(visible.pending);await inspector.reload();await inspector.waitForFunction(()=>window.fixture);
    const healed=await inspector.evaluate(s=>window.fixture.heal(s),slot);assert.deepEqual(healed,{status:'recovered',outcome:mode==='after-switch'||mode==='rollback-after'?'committed':'aborted',reason:null});
    const settled=await inspector.evaluate(s=>window.fixture.status(s),slot);assert.equal(settled.active,visible.active);assert.equal(settled.pending,null);assert.deepEqual(settled.audit,visible.audit);
    console.log('R705_BROWSER',engine.name(),mode,JSON.stringify({complete:true,entities:7,indexes:12,sourceUnchanged:true,settled:true,autoHeal:true,liveLockBlocked:mode==='close-tab',replay:0}));
   }
   // Real tab teardown after a committed physical deletion batch.
   const before=await inspector.evaluate(s=>window.fixture.status(s),slot);
   const listed=await inspector.evaluate(s=>window.fixture.protectionState(s),slot),generation=listed.listing.protections[0].generation;
   const deletion=await page();await deletion.evaluate(s=>{void window.fixture.deleteSnapshot(s,true)},slot);
   await deletion.waitForFunction(()=>document.querySelector('#result').textContent==='paused-delete');
   const blocked=await inspector.evaluate(s=>window.fixture.heal(s),slot);assert.equal(blocked.status,'blocked');assert.match(blocked.reason,/worker still holds/);
   await deletion.close();
   const interrupted=await inspector.evaluate(s=>window.fixture.status(s),slot);
   assert.ok(interrupted.pending);assert.equal(interrupted.active,before.active);
   await inspector.reload();await inspector.waitForFunction(()=>window.fixture);
   const healed=await inspector.evaluate(s=>window.fixture.heal(s),slot);assert.deepEqual(healed,{status:'recovered',outcome:'deleted',reason:null});
   const settled=await inspector.evaluate(s=>window.fixture.status(s),slot);
   const after=await inspector.evaluate(({slot,generation})=>window.fixture.protectionState(slot,generation),{slot,generation});
   assert.deepEqual(settled,{...before,protections:0,pending:null});assert.equal(after.listing.protections.length,0);
   assert.deepEqual(after.remaining,[['restore:state',JSON.stringify({id:generation,state:'aborted'})]]);
   console.log('R706_DELETE_BROWSER',engine.name(),JSON.stringify({closedTab:true,autoHeal:true,liveLockBlocked:true,recovered:true,tombstone:1,activeUnchanged:true,sourceUnchanged:true}));
   await context.close();
  }finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
