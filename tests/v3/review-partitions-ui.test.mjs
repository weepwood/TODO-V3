import {revealMore} from './fixtures/sidebar.mjs';
import {localWorkspace} from './fixtures/local-workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R5.8 P4 review partitions, action preview, stale cursors and independent budget recovery',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'p4-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(15000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/?r58-p4=1');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 await p.evaluate(async()=>{const app=window.fixture.app;for(const method of ['maintainStatisticsAggregate','maintainPartitions','maintainEvidence','maintainReviewReport']){let done=false;for(let i=0;i<300;i++)if(await app[method](32)){done=true;break}if(!done)throw Error(method+' not ready')}const probe=window.fixture.p4={full:app.reviewModel,summary:app.reviewReportSummary,page:app.reviewReportPage,status:app.indexMaintenanceStatus,fullCalls:0,ready:true,budget:false};app.reviewModel=(...a)=>{probe.fullCalls++;return probe.full(...a)}});
 if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 const side=p.locator('.sidebar');await revealMore(side);const section=side.getByRole('button',{name:'业务模块',exact:true});if(await section.getAttribute('aria-expanded')==='false')await section.click();
 await side.getByRole('button',{name:'统计',exact:true}).click();
 const stats=p.getByRole('region',{name:'统计',exact:true});await stats.getByRole('button',{name:'任务回顾',exact:true}).click();
 const review=p.getByRole('region',{name:'任务回顾',exact:true}),bounded=review.locator('[data-p4-review]');
 await bounded.locator('.review-metrics .metric-value').first().waitFor();
 assert.equal(await bounded.locator('.review-metrics .metric-value').count(),6);
 assert.equal(await p.evaluate(()=>window.fixture.p4.fullCalls),0);
 await bounded.getByText('当前待办冲突 · 1 项',{exact:true}).waitFor();
 const tasks=bounded.locator('[data-p4-page="completed"]'),pending=bounded.locator('[data-p4-page="outstanding"]'),action=bounded.locator('[data-p4-page="action"]');
 for(const region of [tasks,pending,action]){
  await region.getByText('第 1 页',{exact:true}).waitFor();assert.equal(await region.locator('.review-task-row').count(),50);
  await region.getByRole('button',{name:'下一页',exact:true}).click();await region.getByText('第 2 页',{exact:true}).waitFor();assert.ok(await region.locator('.review-task-row').count()>0);assert.ok(await region.locator('.review-task-row').count()<50);
 }
 await action.locator('.review-task-row').first().getByRole('checkbox').check();
 await action.getByRole('button',{name:'安排所选 1 项到明天',exact:true}).waitFor();
 // Genuine local write invalidates all second-page cursors and selected commands.
 await p.evaluate(async()=>{const app=window.fixture.app,list=(await app.listCatalog('list'))[0];await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'P4 version fence',notes:'',priority:0})});
 for(const region of [tasks,pending,action]){await region.getByText(/当前游标失效/).waitFor();assert.equal(await region.locator('.review-task-row').count(),0);await region.getByRole('button',{name:'重新加载首页',exact:true}).click();await region.getByText('第 1 页',{exact:true}).waitFor();assert.equal(await region.locator('.review-task-row').count(),50)}
 console.log('V3_P4_CURSOR_OK',engine.name(),viewport.width);
 // Degradation simulated at application port only; healthy results use real IDB.
 await p.evaluate(()=>{const app=window.fixture.app,probe=window.fixture.p4;app.reviewReportSummary=async(...a)=>{const model=await probe.summary(...a);return !probe.ready?{...model,metrics:{status:'not-ready'},conflicts:{status:'not-ready'},deviation:{status:'not-ready'},habits:{status:'not-ready'},longTrend:{status:'not-ready'}}:probe.budget?{...model,conflicts:{status:'budget'}}:model};app.reviewReportPage=async(...a)=>{const model=await probe.page(...a);if(!probe.ready){const {value,...base}=model;return {...base,status:'not-ready'}}return model};app.indexMaintenanceStatus=async()=>{const flags=await probe.status();flags[11]=probe.ready;return flags};probe.ready=false;app.refreshFromPeer()});
 await bounded.getByText(/回顾摘要尚未就绪/).waitFor();assert.equal(await bounded.locator('.review-metrics .metric-value').count(),0);await tasks.getByText(/尚未就绪/).waitFor();assert.equal(await tasks.locator('.review-task-row').count(),0);
 const state=async(ready,budget=false)=>p.evaluate(([r,b])=>{const probe=window.fixture.p4;probe.ready=r;probe.budget=b;window.fixture.app.refreshFromPeer()},[ready,budget]);
 await state(true,true);await bounded.getByText(/冲突区间超过安全读取预算/).waitFor();assert.equal(await bounded.locator('.review-metrics .metric-value').count(),5);assert.equal(await bounded.locator('.review-metrics').getByText('当前待办冲突',{exact:true}).count(),0);await tasks.getByText('第 1 页',{exact:true}).waitFor();
 await state(false);await bounded.getByText(/回顾摘要尚未就绪/).waitFor();
 await state(true);await bounded.getByText('当前待办冲突 · 1 项',{exact:true}).waitFor();assert.equal(await bounded.locator('.review-metrics .metric-value').count(),6);
 assert.equal(await p.evaluate(()=>window.fixture.p4.fullCalls),0);
 await action.getByText('第 1 页',{exact:true}).waitFor();const row=action.locator('.review-task-row').first(),title=await row.locator('strong').innerText();
 p.once('dialog',dialog=>dialog.accept());await row.getByRole('button',{name:'安排明天',exact:true}).click();
 await action.getByText('第 1 页',{exact:true}).waitFor();await action.locator('strong').filter({hasText:title}).waitFor({state:'detached'});
 console.log('V3_P4_DEGRADATION_OK',engine.name(),viewport.width);
 await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('bounded review defers the disclosure until visible pages settle and shares readiness checks',()=>localWorkspace(async(page,engine)=>{
 const side=page.locator('.sidebar');
 await page.evaluate(()=>{
  const app=window.fixture.app,read=app.reviewReportPage,status=app.indexMaintenanceStatus;
  const probe=window.fixture.reviewProbe={pages:[],checks:0,release:[],hold:true,details:[],aborts:0,pause:true};
  app.indexMaintenanceStatus=async()=>{probe.checks++;return status()};
  app.reviewReportPage=async(...args)=>{
   const kind=args[4];probe.pages.push(kind);
   if(probe.pause&&(kind==='planned'||kind==='focus')){
    args.at(-1).addEventListener('abort',()=>probe.aborts++,{once:true});
    return new Promise((_,reject)=>probe.details.push(()=>reject(Error('late '+kind))));
   }
   const row=await read(...args);
   if(kind==='action'&&row.status==='exact')probe.actionVersion=row.viewVersion;
   return kind==='overdue'&&probe.hold?new Promise(resolve=>probe.release.push(()=>resolve(row))):row;
  };
 });
 await page.getByRole('button',{name:'打开导航',exact:true}).click();
 const group=side.getByRole('button',{name:'工作台工具',exact:true});
 if(await group.getAttribute('aria-expanded')==='false')await group.click();
 await side.getByRole('button',{name:'任务回顾',exact:true}).click();
 const review=page.locator('[data-p4-review=true]');
 const first=kind=>review.locator('[data-p4-page="'+kind+'"]').getByText('第 1 页',{exact:true});
 const summary=review.getByText('当前计划及专注明细',{exact:true});
 const extra=()=>page.evaluate(()=>window.fixture.reviewProbe.pages.filter(k=>k==='planned'||k==='focus').sort());
 await review.locator('.review-metrics .metric-value').first().waitFor();
 await first('completed').waitFor();
 await first('outstanding').waitFor();
 await page.waitForFunction(()=>window.fixture.reviewProbe.release.length);
 assert.equal(await summary.isVisible(),false,engine);
 assert.deepEqual(await extra(),[]);
 await page.evaluate(()=>{
  const p=window.fixture.reviewProbe;p.hold=false;
  p.release.splice(0).forEach(release=>release());
 });
 await first('overdue').waitFor();
 await summary.waitFor();
 assert.deepEqual(await extra(),[]);
 await page.evaluate(()=>{const app=window.fixture.app,p=window.fixture.reviewProbe;p.checks=0;for(let i=0;i<12;i++)app.refreshFromIndexes()});
 await page.waitForFunction(()=>window.fixture.reviewProbe.checks>0);
 assert.ok(await page.evaluate(()=>window.fixture.reviewProbe.checks<=2),engine);
 await summary.click();
 await page.waitForFunction(()=>window.fixture.reviewProbe.details.length===2);
 assert.deepEqual(await extra(),['focus','planned']);
 await summary.focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.fixture.reviewProbe.aborts===2);
 await page.evaluate(()=>{window.fixture.reviewProbe.pause=false});
 await summary.click();
 await first('planned').waitFor();
 await first('focus').waitFor();
 assert.deepEqual(await extra(),['focus','focus','planned','planned']);
 await page.evaluate(async()=>{
  window.fixture.reviewProbe.details.splice(0).forEach(release=>release());
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
 });
 assert.equal(await review.getByRole('alert').count(),0);
 assert.ok(await first('focus').isVisible());assert.ok(await first('planned').isVisible());
 await summary.focus();await page.keyboard.press('Enter');
 await first('planned').waitFor({state:'hidden'});
 // On page one there is no cursor. Refreshing the same task at a new
 // version must still invalidate the previously selected action.
 const action=review.locator('[data-p4-page="action"]'),row=action.locator('.review-task-row').first();
 const title=await row.locator('strong').innerText(),check=row.getByRole('checkbox');
 await check.check();
 const batch=action.getByRole('button',{name:'安排所选 1 项到明天',exact:true});
 await batch.waitFor();
 const version=await page.evaluate(async()=>{
  const app=window.fixture.app,version=window.fixture.reviewProbe.actionVersion;
  const list=(await app.listCatalog('list'))[0];
  await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'New review version',notes:'',priority:0});
  return version;
 });
 await page.waitForFunction(v=>window.fixture.reviewProbe.actionVersion!==v,version);
 await first('action').waitFor();
 assert.equal(await row.locator('strong').innerText(),title);
 assert.equal(await check.isChecked(),false);
 assert.equal(await batch.count(),0);
},{viewport:{width:390,height:844}}));
