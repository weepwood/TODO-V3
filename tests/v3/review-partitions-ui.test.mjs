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
 const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});if(await section.getAttribute('aria-expanded')==='false')await section.click();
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
