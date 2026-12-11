import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7-05 real IndexedDB merge, page interruption, duplicate and conflict acknowledgement',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/isolated-merge.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; worker-src 'self' blob:");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><pre id="result"></pre><script src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{
   const context=await browser.newContext(),url='http://127.0.0.1:'+server.address().port;
   const page=async()=>{const p=await context.newPage();p.setDefaultTimeout(45000);await p.goto(url);await p.waitForFunction(()=>window.fixture);return p};
   const inspector=await page(),{slot,key}=await inspector.evaluate(()=>window.fixture.seed()),initial=await inspector.evaluate(s=>window.fixture.status(s),slot);
   let active=key;
   for(const mode of ['close-tab','switch-transaction','after-switch','duplicate','conflict','ignore']){
    const p=await page();await p.evaluate(({slot,mode})=>{void window.fixture.run(slot,mode)},{slot,mode});
    if(mode==='close-tab')await p.waitForFunction(()=>document.querySelector('#result').textContent==='paused-input');
    else if(mode==='switch-transaction'||mode==='after-switch'){
     await p.waitForFunction(()=>document.querySelector('#result').textContent.startsWith('ERROR'));
     assert.match(await p.locator('#result').textContent(),/simulated/);
    }else{
     await p.waitForFunction(()=>/^(\{|ERROR)/.test(document.querySelector('#result').textContent));
     const output=JSON.parse(await p.locator('#result').textContent());
     if(mode==='duplicate')assert.equal(output.duplicate,true);
     if(mode==='conflict')assert.equal(output.report.status,'unresolved');
     if(mode==='ignore')assert.equal(output.ignored,true);
    }
    if(mode==='close-tab'){const blocked=await inspector.evaluate(s=>window.fixture.heal(s),slot);assert.equal(blocked.status,'blocked');assert.match(blocked.reason,/worker still holds/);}
    await p.close();
    const visible=await inspector.evaluate(s=>window.fixture.status(s),slot);
    assert.deepEqual(visible.source,initial.source);assert.deepEqual(visible.original,initial.original);assert.deepEqual(visible.indexes,Array(12).fill(true));assert.equal(visible.queue,0);assert.equal(visible.nextPush,null);
    if(mode==='close-tab'||mode==='switch-transaction'){assert.equal(visible.active,key);assert.equal(visible.imported.length,0);assert.ok(visible.pending)}
    else{
     assert.equal(visible.imported.length,2);
     if(mode==='after-switch'){assert.notEqual(visible.active,key);assert.ok(visible.pending);active=visible.active}
     if(mode==='duplicate'){assert.equal(visible.active,active);assert.equal(visible.pending,null)}
     if(mode==='conflict'){assert.equal(visible.reports.filter(r=>r.status==='unresolved').length,1);assert.notEqual(visible.active,active);active=visible.active}
     if(mode==='ignore'){assert.equal(visible.reports.filter(r=>r.status==='ignored').length,1);assert.equal(visible.audits.length,1);assert.notEqual(visible.active,active)}
    }
    await inspector.reload();await inspector.waitForFunction(()=>window.fixture);
    const healed=await inspector.evaluate(s=>window.fixture.heal(s),slot);assert.deepEqual(healed,visible.pending?{status:'recovered',outcome:mode==='after-switch'?'committed':'aborted',reason:null}:{status:'clean',reason:null});
    const settled=await inspector.evaluate(s=>window.fixture.status(s),slot);assert.equal(settled.active,visible.active);assert.equal(settled.pending,null);assert.deepEqual(settled.original,visible.original);assert.deepEqual(settled.imported,visible.imported);assert.deepEqual(settled.reports,visible.reports);assert.deepEqual(settled.audits,visible.audits);
    console.log('R705_MERGE_BROWSER',engine.name(),mode,JSON.stringify({original:7,imported:visible.imported.length,indexes:12,sourceUnchanged:true,reopen:true,autoHeal:!!visible.pending,liveLockBlocked:mode==='close-tab',replay:0}));
   }
   await context.close();
  }finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
