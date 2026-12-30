import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {localWorkspace} from './fixtures/local-workspace.mjs';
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
 const side=p.locator('.sidebar');await revealMore(side);const section=side.getByRole('button',{name:'业务模块',exact:true});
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

test('统计工作区合并索引通知并拒绝过期或跨清单的数据',()=>localWorkspace(async(p,engine)=>{
 await p.evaluate(async()=>{
  const app=window.fixture.app;
  for(const method of ['maintainStatisticsAggregate','maintainListStatisticsAggregate','maintainPartitions','maintainEvidence']){
   let ready=false;
   for(let i=0;i<300;i++)if(await app[method](32)){ready=true;break}
   if(!ready)throw Error(method);
  }
  const probe=window.fixture.activityProbe={checks:0,pages:0,mode:'normal',faults:[],inflight:0};
  const status=app.indexMaintenanceStatus,read=app.activityDrillPage;
  const overview=app.statisticsOverview,full=app.statisticsWorkspace,partitions=app.statisticsPartitions;
  app.statisticsPartitions=async(...args)=>{
   const result=await partitions(...args);
   if(args[5]&&probe.mode==='delay-partitions')await new Promise(resolve=>{probe.release=resolve});
   return result;
  };
  app.indexMaintenanceStatus=async()=>{
   probe.checks++;probe.inflight++;
   try{return await status()}finally{probe.inflight--}
  };
  app.activityDrillPage=(...a)=>{probe.pages++;return read(...a)};
  app.statisticsOverview=async(...args)=>{
   const model=await overview(...args);
   if(model&&args[4]){
    if(['old','scope','zone'].includes(probe.mode))probe.faults.push(probe.mode);
    if(probe.mode==='zone')return {...model,zone:'UTC'};
    if(probe.mode==='old')return {...model,viewVersion:'0',active:333333,pending:333333};
    if(probe.mode==='scope')return {...model,scopeListId:null,active:333333,pending:333333};
   }
   return model;
  };
  app.statisticsWorkspace=async(...args)=>{
   const model=await full(...args);
   if(['bad-day','bad-version'].includes(probe.mode))probe.faults.push(probe.mode);
   if(probe.mode==='bad-version')return {...model,viewVersion:'0'};
   return probe.mode==='bad-day'?{...model,today:'2000-01-01'}:model;
  };
 });
 const side=p.locator('.sidebar');await revealMore(side);const group=side.getByRole('button',{name:'业务模块',exact:true});
 if(await group.getAttribute('aria-expanded')==='false')await group.click();
 await side.getByRole('button',{name:'统计',exact:true}).click();
 const stats=p.getByRole('region',{name:'统计',exact:true}),tabs=stats.getByRole('group',{name:'统计视图',exact:true});
 await tabs.getByRole('button',{name:'活动分析',exact:true}).click();
 const day=await p.evaluate(()=>{
  const d=new Date();d.setDate(d.getDate()-2);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 });
 await stats.locator('.heatmap button[data-day="'+day+'"]').click();
 const drill=stats.locator('[data-p3-drill]:visible');
 await drill.getByRole('region',{name:'完成记录',exact:true}).getByText('第 1 页 · 共 65 项',{exact:true}).waitFor();
 await drill.getByRole('region',{name:'专注记录',exact:true}).getByRole('button',{name:'下一页',exact:true}).waitFor();
 await p.waitForFunction(()=>!window.fixture.activityProbe.inflight);
 await p.evaluate(()=>{
  const {app,activityProbe}=window.fixture;activityProbe.checks=0;activityProbe.pages=0;
  for(let i=0;i<12;i++)app.refreshFromIndexes();
 });
 await p.waitForFunction(()=>window.fixture.activityProbe.checks>0&&!window.fixture.activityProbe.inflight);
 const calls=await p.evaluate(async()=>{
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return window.fixture.activityProbe;
 });
 assert.ok(calls.checks<=2,engine+' '+calls.checks);
 assert.equal(calls.pages,0);

 const mode=value=>p.evaluate(v=>{window.fixture.activityProbe.mode=v},value);
 const aggregate=stats.locator('[data-aggregate-overview]');
 const retry=stats.getByRole('button',{name:'重新读取',exact:true});
 const alert=stats.getByRole('alert').filter({hasText:/统计.*不一致/});
 const failed=async kind=>{
  await p.waitForFunction(k=>window.fixture.activityProbe.faults.at(-1)===k,kind);
  await alert.waitFor();
  assert.equal(await aggregate.count(),0);
  assert.equal(await stats.locator('.stats').evaluate(e=>e.parentElement.inert),true);
  assert.equal(await stats.getByText('333333',{exact:true}).count(),0);
 };
 await mode('old');
 await stats.getByRole('combobox',{name:'统计清单',exact:true}).click();
 await p.getByRole('option',{name:'收集箱',exact:true}).click();
 await failed('old');
 for(const kind of ['scope','zone']){
  await mode(kind);await retry.click();await failed(kind);
 }
 // Resolve the independent partition query between pointer down and up.
 // Its status line must not move the aggregate toolbar out of the hit area.
 await mode('delay-partitions');await retry.click();
 await aggregate.getByRole('heading',{name:'收集箱 · 清单统计概览',exact:true}).waitFor();
 await p.waitForFunction(()=>!!window.fixture.activityProbe.release);
 const open=aggregate.getByRole('button',{name:'读取完整统计',exact:true});
 await open.scrollIntoViewIfNeeded();
 const before=await open.boundingBox();
 await p.mouse.move(before.x+before.width/2,before.y+before.height/2);
 await mode('bad-day');await p.mouse.down();
 await p.evaluate(()=>window.fixture.activityProbe.release());
 await aggregate.locator('.efficiency-overview .insight-metrics').waitFor();
 const after=await open.boundingBox();
 await p.mouse.up();
 assert.ok(Math.abs(before.y-after.y)<1,engine+' '+JSON.stringify({before,after}));
 await failed('bad-day');
 await mode('bad-version');await retry.click();await failed('bad-version');
 await mode('normal');await retry.click();
 await p.waitForFunction(()=>document.querySelector('.stats')&&!document.querySelector('.stats').parentElement.inert&&!document.querySelector('[data-aggregate-overview]'));
 assert.equal(await alert.count(),0);
},{search:'?r58-p3=1'}));

test('时长预测收起或离开概览会取消读取，未变化时保留输入和结果',()=>localWorkspace(async p=>{
 await p.evaluate(async()=>{
  const app=window.fixture.app;
  for(const method of ['maintainStatisticsAggregate','maintainEvidence']){
   for(let n=0;n<300;n++){
    if(await app[method](32))break;
    if(n===299)throw Error(method+' not ready');
   }
  }
  const state=window.fixture.predictionProbe={calls:[],ready:true,checks:0,aborted:false};
  const read=app.durationEvidence,status=app.indexMaintenanceStatus;
  app.indexMaintenanceStatus=async()=>{
   const flags=await status();
   flags[10]=state.ready;state.checks++;
   return flags;
  };
  app.durationEvidence=async(...args)=>{
   state.calls.push(args[3]);
   if(state.pause){
    args[4].addEventListener('abort',()=>{state.aborted=true},{once:true});
    await new Promise(resolve=>{state.release=resolve});
   }
   return state.ready?read(...args):null;
  };
 });
 const side=p.locator('.sidebar');await revealMore(side);const group=side.getByRole('button',{name:'业务模块',exact:true});
 if(await group.getAttribute('aria-expanded')==='false')await group.click();
 await side.getByRole('button',{name:'统计',exact:true}).click();
 const stats=p.getByRole('region',{name:'统计',exact:true});
 const tabs=stats.getByRole('group',{name:'统计视图',exact:true});
 const panel=stats.locator('.v3-forecast-disclosure'),summary=panel.locator('summary');
 const metrics=panel.locator('.duration-forecast .insight-metrics');
 const input=panel.locator('.forecast-input input');
 const calls=()=>p.evaluate(()=>window.fixture.predictionProbe.calls);
 const change=async ready=>{
  await p.evaluate(value=>{
   const {app,predictionProbe}=window.fixture;
   predictionProbe.checks=0;predictionProbe.ready=value;
   app.refreshFromIndexes();
  },ready);
  await p.waitForFunction(()=>window.fixture.predictionProbe.checks>0);
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 };
 await tabs.waitFor();assert.deepEqual(await calls(),[]);
 await summary.click();await metrics.waitFor();
 await input.fill('47');await input.press('Enter');
 await p.waitForFunction(()=>window.fixture.predictionProbe.calls.includes(47));
 await metrics.waitFor();
 const node=await metrics.elementHandle();
 await summary.click();await summary.click();await metrics.waitFor();
 assert.equal(await metrics.evaluate((e,original)=>e===original,node),true);
 assert.deepEqual(await calls(),[30,47]);
 await p.evaluate(()=>{window.fixture.predictionProbe.pause=true});
 await change(false);await p.waitForFunction(()=>!!window.fixture.predictionProbe.release);
 await summary.click();
 await p.waitForFunction(()=>window.fixture.predictionProbe.aborted);
 await p.evaluate(()=>{
  const probe=window.fixture.predictionProbe;probe.pause=false;probe.release();
 });
 const pending=await calls();
 await change(true);await change(false);await change(true);
 assert.deepEqual(await calls(),pending);
 await summary.click();await metrics.waitFor();
 assert.equal(await input.inputValue(),'47');
 assert.deepEqual(await calls(),[...pending,47]);
 await tabs.getByRole('button',{name:'活动分析',exact:true}).click();
 await panel.waitFor({state:'hidden'});
 const inactive=await calls();
 await change(false);await change(true);
 assert.deepEqual(await calls(),inactive);
 await tabs.getByRole('button',{name:'任务概览',exact:true}).click();
 await metrics.waitFor();
 assert.equal(await input.inputValue(),'47');
 assert.deepEqual(await calls(),[...inactive,47]);
},{search:'?r58-p3=1'}));
