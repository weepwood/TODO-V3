import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R5.8 P3 evidence drill cursor invalidation and forecast degradation/recovery',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'p3-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(15000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/?r58-p3=1');
 await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 await p.evaluate(async()=>{const app=window.fixture.app;for(const method of ['maintainStatisticsAggregate','maintainListStatisticsAggregate','maintainPartitions','maintainEvidence']){let done=false;for(let i=0;i<200;i++)if(await app[method](32)){done=true;break}if(!done)throw Error(method+' not ready')}});
 if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});
 if(await section.getAttribute('aria-expanded')==='false')await section.click();
 await side.getByRole('button',{name:'统计',exact:true}).click();
 const stats=p.getByRole('region',{name:'统计',exact:true}),tabs=stats.getByRole('group',{name:'统计视图',exact:true});
 await tabs.getByRole('button',{name:'活动分析',exact:true}).click();
 const day=await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-2);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
 await stats.locator('.heatmap button[data-day="'+day+'"]').click();
 const drill=stats.locator('[data-p3-drill]:visible'),tasks=drill.getByRole('region',{name:'完成记录',exact:true}),focus=drill.getByRole('region',{name:'专注记录',exact:true});
 await tasks.getByText('第 1 页 · 共 65 项',{exact:true}).waitFor();
 assert.equal(await tasks.locator('.activity-task-link').count(),50);
 await focus.getByRole('button',{name:'下一页',exact:true}).waitFor();
 await tasks.getByRole('button',{name:'下一页',exact:true}).click();await tasks.getByText('第 2 页 · 共 65 项',{exact:true}).waitFor();
 assert.equal(await tasks.locator('.activity-task-link').count(),15);
 await tasks.getByRole('button',{name:'P3 任务 051',exact:true}).waitFor();
 await focus.getByRole('button',{name:'下一页',exact:true}).click();await focus.getByText(/第 2 页 · 共 /).waitFor();
 // Actual local write advances the view version, not a fabricated cursor.
 await p.evaluate(async()=>{const app=window.fixture.app,list=(await app.listCatalog('list'))[0];await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'P3 version fence',notes:'',priority:0})});
 for(const region of [tasks,focus]){await region.getByText(/当前游标失效/).waitFor();assert.equal(await region.locator('.activity-task-link,.record-row').count(),0);await region.getByRole('button',{name:'重新加载首页',exact:true}).click();await region.getByText(/第 1 页 · 共 /).waitFor()}
 await tasks.getByText('第 1 页 · 共 65 项',{exact:true}).waitFor();assert.equal(await tasks.locator('.activity-task-link').count(),50);
 console.log('V3_P3_CURSOR_OK',engine.name(),viewport.width);
 await tabs.getByRole('button',{name:'任务概览',exact:true}).click();
 await stats.locator('.v3-forecast-disclosure:visible summary').click();
 await stats.locator('[data-p3-forecast]:visible .insight-metrics').waitFor();
 // Only simulate the port's readiness/budget outcomes; healthy queries use actual IDB.
 await p.evaluate(async()=>{const app=window.fixture.app;const probe=window.fixture.p3={full:app.statisticsWorkspace,drill:app.activityDrillPage,forecast:app.durationEvidence,status:app.indexMaintenanceStatus,ready:false,budget:false};app.statisticsWorkspace=()=>Promise.reject(Error('统计超过本机安全读取上限，未生成不完整图表'));app.activityDrillPage=(...a)=>probe.ready?probe.drill(...a):Promise.resolve(null);app.durationEvidence=(...a)=>!probe.ready?Promise.resolve(null):probe.budget?Promise.resolve({today:a[0],zone:a[1],viewVersion:a[2],scopeListId:a[5],unavailable:'budget'}):probe.forecast(...a);app.indexMaintenanceStatus=async()=>{const flags=await probe.status();flags[10]=probe.ready;return flags};const list=(await app.listCatalog('list'))[0];await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'P3 budget fence',notes:'',priority:0})});
 const aggregate=stats.locator('[data-aggregate-overview]');await aggregate.waitFor();
 await aggregate.locator('.heatmap button[data-day="'+day+'"]').click();
 const limitedDrill=aggregate.locator('[data-p3-drill]'),limitedTasks=limitedDrill.getByRole('region',{name:'完成记录',exact:true});
 await limitedTasks.getByText(/尚未就绪/).waitFor();assert.equal(await limitedDrill.locator('.metric-value').count(),0);
 await aggregate.locator('.v3-forecast-disclosure summary').click();
 const forecast=aggregate.locator('[data-p3-forecast]');await forecast.getByText(/预测证据尚未就绪/).waitFor();assert.equal(await forecast.locator('.insight-metrics,.forecast-result,.forecast-backtest').count(),0);
 const setReady=async(ready,budget=false)=>p.evaluate(([r,b])=>{window.fixture.p3.ready=r;window.fixture.p3.budget=b;window.fixture.app.refreshFromPeer()},[ready,budget]);
 await setReady(true,true);await forecast.getByText(/预测证据超过安全读取预算/).waitFor();assert.equal(await forecast.locator('.insight-metrics,.forecast-result,.forecast-backtest').count(),0);
 await limitedTasks.getByText('第 1 页 · 共 65 项',{exact:true}).waitFor();
 await setReady(false);await forecast.getByText(/预测证据尚未就绪/).waitFor();await limitedTasks.getByText(/尚未就绪/).waitFor();
 await setReady(true);await forecast.locator('.insight-metrics').waitFor();await forecast.locator('.forecast-result').first().waitFor();await limitedTasks.getByText('第 1 页 · 共 65 项',{exact:true}).waitFor();
 await limitedTasks.getByRole('button',{name:'下一页',exact:true}).click();await limitedTasks.getByText('第 2 页 · 共 65 项',{exact:true}).waitFor();
 await limitedTasks.getByRole('button',{name:'返回首页',exact:true}).click();await limitedTasks.getByText('第 1 页 · 共 65 项',{exact:true}).waitFor();
 console.log('V3_P3_DEGRADATION_OK',engine.name(),viewport.width);
 await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
