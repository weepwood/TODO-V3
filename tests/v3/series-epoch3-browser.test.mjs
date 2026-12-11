import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('epoch3 isolated IndexedDB cross-tab serialization, old host rejection, reload, archive roundtrip',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/series-epoch3-browser.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><script src="/fixture.js"></script></html>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{
   const ctx=await browser.newContext();try{
    const open=async(url=base)=>{const p=await ctx.newPage();await p.goto(url);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);return p};
    const a=await open(),b=await open();await a.evaluate(()=>window.fixture.initialize());
    const before=await a.evaluate(()=>window.fixture.host.snapshot());
    const proposal=await a.evaluate(()=>{const f=window.fixture;return f.req(1,0,f.bind())});
    const other=await b.evaluate(()=>{const f=window.fixture;return f.req(2,0,f.bind(23),f.d2)});
    await Promise.all([a.evaluate(q=>window.fixture.host.preview(q),proposal),b.evaluate(q=>window.fixture.host.preview(q),other)]);
    const results=await Promise.allSettled([a.evaluate(q=>window.fixture.host.apply(q),proposal),b.evaluate(q=>window.fixture.host.apply(q),other)]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.match(results.find(r=>r.status==='rejected').reason.message,/view-changed/);
    const winner=results[0].status==='fulfilled'?proposal:other,loser=winner===proposal?other:proposal;
    const image=await a.evaluate(()=>window.fixture.host.snapshot());assert.equal(image.version,'1');
    assert.equal(image.rows.filter(r=>r.occurrence?.seriesId.endsWith('000000000010')).length,1);
    assert.deepEqual(image.rows.filter(r=>r.id!==winner.command.id),before.rows.filter(r=>r.id!==winner.command.id));
    await assert.rejects(b.evaluate(q=>window.fixture.host.apply(q),{...loser,expectedVersion:'1'}),/occurrence-exists/);
    await assert.rejects(a.evaluate(()=>window.fixture.oldOpen()),/unsupported V3 local format/);
    await assert.rejects(a.evaluate(q=>window.fixture.host.apply(q),{...winner,syncEpoch:2,protocolVersion:1}),/client-upgrade-required/);
    assert.deepEqual(await b.evaluate(q=>window.fixture.host.apply(q),winner),results.find(r=>r.status==='fulfilled').value);
    await a.evaluate(()=>{const f=window.fixture;return f.host.apply(f.req(3,1,f.edit(f.rule(),'Edited series')))});
    await a.evaluate(()=>window.fixture.close());await a.reload();await a.waitForFunction(()=>window.fixture||window.fixtureError);
    const history=await a.evaluate(id=>window.fixture.host.history(id),winner.command.id);assert.equal(history.rule.title,'Series');assert.equal(history.rule.revision,'1');
    assert.equal((await a.evaluate(()=>window.fixture.host.history(window.fixture.id(26)))).status,'unknown');
    const text=await a.evaluate(()=>window.fixture.host.export()),target=await open(base+'/?restore=1');
    await target.evaluate(text=>window.fixture.host.restore(text),text);
    assert.deepEqual(await target.evaluate(()=>window.fixture.host.snapshot()),await a.evaluate(()=>window.fixture.host.snapshot()));
    assert.equal(await target.evaluate(()=>window.fixture.host.export()),text);
    await Promise.all([a,b,target].map(p=>p.evaluate(()=>window.fixture.close())));
    console.log('SERIES_EPOCH3_IDB_OK',engine.name(),'one winner, one stale rejection, duplicate-key rejected, history preserved, archive exact');
   }finally{await ctx.close()}
  }finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
