import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
async function withWorkspaceTabs(fixture,verify){
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture},bundle:true,write:false,outdir:'multitab-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});
   await verify(context,server,engine);
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
}
test('shared V3 tabs edit, invalidate and preserve conflicting drafts',()=>withWorkspaceTabs('tests/v3/fixtures/ui-demo.tsx',async(context,server,engine)=>{
   const a=await context.newPage(),b=await context.newPage();
   const init=async p=>{p.setDefaultTimeout(12000);await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);await p.locator('.task-body').filter({hasText:'整理今天的任务'}).waitFor()};
   await Promise.all([init(a),init(b)]);
   const row=(p,title)=>p.locator('.task-body').filter({hasText:title}),title=p=>p.locator('.details').getByRole('textbox',{name:'任务标题',exact:true});
   await row(a,'整理今天的任务').click();await row(b,'制定本周计划').click();
   await Promise.all([title(a).fill('Tab A task'),title(b).fill('Tab B task')]);
   await Promise.all([a.locator('.details').getByText('已保存到本机',{exact:true}).waitFor(),b.locator('.details').getByText('已保存到本机',{exact:true}).waitFor()]);
   for(const p of [a,b]){await row(p,'Tab A task').waitFor();await row(p,'Tab B task').waitFor()}
   // Same task: hold B's draft with manual mode, let A commit, and
   // verify B observes the conflict without overwriting A.
   const detailB=b.locator('.details'),manageB=detailB.getByRole('button',{name:/^任务设置：/});
   await manageB.click();
   await detailB.getByRole('button',{name:'自动保存：开',exact:true}).click();
   await detailB.getByRole('button',{name:'返回任务',exact:true}).click();
   await row(b,'Tab A task').click();await title(b).fill('Tab B conflicting draft');
   await title(a).fill('Tab A newer revision');
   await a.locator('.details').getByText('已保存到本机',{exact:true}).waitFor();
   await b.locator('.details').getByText('版本已变化',{exact:true}).waitFor();
   assert.equal(await title(b).inputValue(),'Tab B conflicting draft');
   assert.equal(await b.evaluate(async()=>{const a=window.fixture.app;return (await a.find('40000000-0000-4000-8000-000000000100')).title}),'Tab A newer revision');
   await a.evaluate(()=>window.fixture.close());await a.close();
   await manageB.click();
   await detailB.getByRole('button',{name:'自动保存：关',exact:true}).waitFor();
   await detailB.getByRole('button',{name:'返回任务',exact:true}).click();
   assert.equal(await title(b).inputValue(),'Tab B conflicting draft');
   const c=await context.newPage();await initExisting(c);
   async function initExisting(p){p.setDefaultTimeout(12000);await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);await row(p,'Tab A newer revision').waitFor();await row(p,'Tab B task').waitFor()}
   await c.evaluate(()=>window.fixture.close());await c.close();await b.evaluate(()=>window.fixture.close());await b.close();
   console.log('V3_MULTITAB_REAL_IDB_UI_OK '+engine.name());
}));

test('shared V3 tabs reject a stale conflict archive and require confirmation of the new queue',()=>withWorkspaceTabs('tests/v3/fixtures/recovery-r7.tsx',async(context,server,engine)=>{
 const a=await context.newPage(),b=await context.newPage();
 for(const page of [a,b]){
  page.setDefaultTimeout(12000);
  await page.goto('http://127.0.0.1:'+server.address().port+'/?mode=source');
  await page.waitForFunction(()=>window.fixture||window.fixtureError);
  assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
  await page.getByRole('button',{name:'关闭',exact:true}).click();
 }
 const archive=a.getByRole('button',{name:'保留冲突并恢复权威数据'}),dialog=a.getByRole('dialog',{name:'冲突记录',exact:true});
 const confirmArchive=async()=>{
  const confirmation=a.waitForEvent('dialog').then(async d=>{await d.accept();return d.message()});
  await archive.click();return confirmation;
 };
 const seen=await a.evaluate(async()=>{
  const {app}=window.fixture;
  await app.execute({type:'task.edit',id:'40000000-0000-4000-8000-000000000011',baseRevision:'1',patch:{title:'First intent'}});
  await app.sync();
  // Pause only the first confirmed call. Both tabs still use the real application and IndexedDB.
  const discard=app.discardRejected;
  app.discardRejected=async expected=>{
   app.discardRejected=discard;
   window.fixture.expected=expected;
   await new Promise(resolve=>{window.fixture.resume=resolve});
   return discard(expected);
  };
  const {viewVersion,pendingCount,rejection}=await app.workspaceContext('summary');
  return {viewVersion,pendingCount,operationId:rejection.operationId};
 });
 const firstPrompt=await confirmArchive();
 await a.waitForFunction(()=>!!window.fixture.resume);
 const pending=await b.evaluate(async()=>{
  const {app}=window.fixture;
  await app.execute({type:'task.create',id:'40000000-0000-4000-8000-000000000012',listId:'40000000-0000-4000-8000-000000000010',title:'Later intent',notes:'',priority:0});
  return (await app.status()).pending;
 });
 assert.equal(pending.length,2);
 await a.evaluate(()=>window.fixture.resume());
 await a.getByRole('alert').filter({hasText:'本地数据已变化，请重新读取后操作'}).waitFor();
 await a.locator('.v3-statusbar').getByText('待同步 2 项 · 有冲突',{exact:true}).waitFor();
 assert.equal(await dialog.count(),0);
 assert.deepEqual(await a.evaluate(()=>window.fixture.expected),seen);
 assert.match(firstPrompt,/1 项/);
 assert.deepEqual(await a.evaluate(async()=>{const {app}=window.fixture;return [(await app.status()).pending,await app.conflicts(),await app.history()]}),[pending,[],[]]);
 assert.match(await confirmArchive(),/2 项/);
 await dialog.waitFor();
 await dialog.locator('summary').nth(1).waitFor();
 assert.deepEqual(await b.evaluate(async()=>{const {app}=window.fixture;return [(await app.status()).pending,(await app.history()).map(h=>h.operation)]}),[[],pending.map(p=>p.operation)]);
 await Promise.all([a,b].map(page=>page.evaluate(()=>window.fixture.close())));
 console.log('V3_MULTITAB_CONFLICT_ARCHIVE_OK '+engine.name());
}));

test('shared V3 browser sessions serialize initialization, sync, reminders and binding rotation',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/multitab-coordination.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script src="/fixture.js"></script>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const context=await browser.newContext(),a=await context.newPage(),b=await context.newPage();
   for(const p of [a,b]){p.setDefaultTimeout(10000);await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.probe)}
   const counts=key=>Promise.all([a,b].map(p=>p.evaluate(k=>window.probe[k],key)));
   await Promise.all([a,b].map(p=>p.evaluate(()=>window.openFixture())));
   assert.equal((await counts('bootstraps')).reduce((x,y)=>x+y),1);
   await a.evaluate(()=>{window.probe.hold=true;window.pendingSync=window.syncFixture()});
   await a.waitForFunction(()=>window.probe.pulls===1);
   await b.evaluate(()=>{window.pendingSync=window.syncFixture()});
   await waitForState(b,async()=>{const s=await navigator.locks.query();return s.pending.some(l=>l.name.endsWith(':sync'))});
   assert.deepEqual(await counts('pulls'),[1,0]);
   await a.evaluate(()=>{window.probe.hold=false;window.probe.release()});
   await Promise.all([a,b].map(p=>p.evaluate(()=>window.pendingSync)));
   assert.deepEqual(await counts('pulls'),[1,1]);
   // Idle synchronization produces local status updates but no peer loop.
   await a.waitForTimeout(150);assert.deepEqual(await counts('notifications'),[1,1]);
   await a.evaluate(()=>{window.pendingDelivery=window.deliverFixture(true)});
   await a.waitForFunction(()=>window.probe.deliveries===1);
   await b.evaluate(()=>{window.pendingDelivery=window.deliverFixture()});
   await waitForState(b,async()=>{const s=await navigator.locks.query();return s.pending.some(l=>l.name.endsWith(':delivery'))});
   assert.deepEqual(await counts('deliveries'),[1,0]);
   await a.evaluate(()=>window.probe.deliveryRelease());
   assert.deepEqual(await Promise.all([a,b].map(p=>p.evaluate(()=>window.pendingDelivery))),[true,false]);
   assert.deepEqual(await counts('deliveries'),[1,0]);
   // Old exclusive clients cannot coexist with the new shared leases.
   assert.equal(await a.evaluate(()=>navigator.locks.request('todo-v3-session:'+JSON.stringify(['30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001']),{ifAvailable:true},lock=>!!lock)),false);
   await Promise.all([a,b].map(p=>p.evaluate(()=>window.closeFixture())));
   await a.evaluate(()=>window.reserveBinding());
   const scopes=await Promise.all([a,b].map(p=>p.evaluate(()=>window.openHost())));
   assert.deepEqual(scopes[0],scopes[1]);assert.equal((await counts('connects')).reduce((x,y)=>x+y),1);
   const original=await a.evaluate(()=>window.readBinding());
   await assert.rejects(a.evaluate(()=>window.rebindHost()),/请先关闭其他标签页/);
   assert.equal(await b.evaluate(()=>window.readBinding()),original);
   await b.evaluate(()=>window.closeHost());
   await a.evaluate(()=>window.openHost());
   await a.evaluate(()=>window.rebindHost());
   const rotated=JSON.parse(await a.evaluate(()=>window.readBinding()));assert.equal(rotated.scope,null);assert.notEqual(rotated.deviceId,scopes[0].deviceId);
   console.log('V3_MULTITAB_COORDINATION_OK '+engine.name());
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
