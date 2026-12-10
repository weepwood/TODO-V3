import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
import fs from 'node:fs';
test('R6 review progressive disclosure and actionable goal empty state',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));


 const output=process.env.R63_OUTPUT,results=[];
 try{for(const engine of [chromium,webkit]){
 const b=await engine.launch();try{for(const width of [390,1440]){
 for(const theme of ['light','dark']){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},hasTouch:width===390,isMobile:width===390,timezoneId:'Asia/Tokyo',deviceScaleFactor:1,reducedMotion:'reduce'});
 p.setDefaultTimeout(15000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 await p.evaluate(async()=>{const app=window.fixture.app;for(const method of ['maintainStatisticsAggregate','maintainPartitions','maintainEvidence','maintainReviewReport']){let done=false;for(let i=0;i<300;i++)if(await app[method](32)){done=true;break}if(!done)throw Error(method+' not ready')}});
 const side=p.locator('.sidebar'),settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
 const nav=async(name,section)=>{if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();if(section){const s=side.getByRole('button',{name:section,exact:true});if(await s.getAttribute('aria-expanded')==='false')await s.click();}await side.getByRole('button',{name,exact:true}).click();await p.waitForTimeout(350)};
 if(theme==='dark'){await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await settings.getByRole('button',{name:'深色',exact:true}).click();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
 const shot=async view=>{if(output)await p.screenshot({path:output+'/'+engine.name()+'-'+width+'-'+theme+'-'+view+'.png',animations:'disabled'})};
 await nav('任务回顾','工作台工具');const review=p.getByRole('region',{name:'任务回顾',exact:true}),bounded=review.locator('[data-p4-review]');
 await bounded.locator('.review-metrics .metric-value').first().waitFor();
 const rules=bounded.getByText('数据口径与读取限制',{exact:true}),action=bounded.locator('[data-p4-page=action]');await action.getByText('第 1 页',{exact:true}).waitFor();
 assert.equal(await bounded.locator('.review-metrics .metric-value').count(),6);
 const explanation=bounded.getByText(/当前状态的分区回顾；计划并非历史快照/);
 assert.equal(await explanation.isVisible(),false);
 assert.equal(await action.getByText(/每页读取最多50项候选/).isVisible(),false);
 await rules.click();await explanation.waitFor();await rules.click();await explanation.waitFor({state:'hidden'});
 await action.getByText('安排规则',{exact:true}).click();await action.getByText(/每页读取最多50项候选/).waitFor();await action.getByText('安排规则',{exact:true}).click();
 const geometry=await bounded.evaluate(e=>({metrics:e.querySelector('.review-metrics').getBoundingClientRect().top,action:e.querySelector('[data-p4-page=action]').getBoundingClientRect().top,conflict:[...e.querySelectorAll('summary')].find(n=>n.textContent.startsWith('当前待办冲突')).getBoundingClientRect().top,doc:document.documentElement.scrollWidth}));
 assert.ok(geometry.metrics<geometry.action&&geometry.action<geometry.conflict);assert.equal(geometry.doc,width);
 await shot('review-healthy');
 await p.evaluate(()=>{const app=window.fixture.app;window.fixture.r63={summary:app.reviewReportSummary};app.reviewReportSummary=async(...a)=>({...await window.fixture.r63.summary(...a),conflicts:{status:'budget'},deviation:{status:'not-ready'},longTrend:{status:'full-path-required'}})});
 await bounded.getByRole('button',{name:'重新读取回顾摘要',exact:true}).click();
 for(const t of [/冲突区间超过安全读取预算/,/估时偏差尚未就绪/,/月度与年度进展需要完整报告/])await bounded.getByText(t).waitFor();
 assert.equal(await bounded.locator('.review-metrics .metric-value').count(),5);
 assert.equal(await bounded.locator('.review-metrics').getByText('当前待办冲突',{exact:true}).count(),0);
 assert.equal(await explanation.isVisible(),false);
 await bounded.locator('.review-metrics').scrollIntoViewIfNeeded();await shot('review-degraded');
 await p.evaluate(()=>{const app=window.fixture.app;app.reviewReportSummary=async()=>{throw Error('R63 synthetic read error')}});
 await bounded.getByRole('button',{name:'重新读取回顾摘要',exact:true}).click();await bounded.getByRole('alert').filter({hasText:'R63 synthetic read error'}).waitFor();assert.equal(await bounded.locator('.review-metrics .metric-value').count(),0);
 await p.evaluate(()=>{window.fixture.app.reviewReportSummary=window.fixture.r63.summary});
 await bounded.getByRole('button',{name:'重新读取回顾摘要',exact:true}).click();await bounded.locator('.review-metrics .metric-value').first().waitFor();assert.equal(await bounded.locator('.review-metrics .metric-value').count(),6);
 await nav('目标管理','工作台工具');
 const goals=p.getByRole('region',{name:'目标管理',exact:true}),panel=goals.locator('.goal-panel-standalone');await panel.waitFor();
 const empty=panel.locator('.goal-empty-state');await empty.waitFor();
 assert.equal(await panel.getByText('尚未设置适用目标',{exact:true}).count(),1);
 assert.equal(await panel.getByText('当日无已知目标版本',{exact:true}).count(),0);
 assert.equal(await panel.locator('.goal-progress-value strong').count(),4);
 assert.equal(await panel.getByRole('progressbar').count(),0);
 const cta=panel.getByRole('button',{name:'设置月度目标与年度目标',exact:true});
 const goalGeo=await panel.evaluate(e=>({intro:e.querySelector('.goal-empty-state').getBoundingClientRect().top,metrics:e.querySelector('.insight-goals').getBoundingClientRect().top,actuals:[...e.querySelectorAll('.goal-progress-value strong')].map(n=>n.textContent),doc:document.documentElement.scrollWidth}));assert.ok(goalGeo.intro<goalGeo.metrics);assert.equal(goalGeo.doc,width);
 await shot('goals-empty');await cta.click();const numeric=panel.getByLabel('月度完成目标',{exact:true});await numeric.fill('42');await panel.getByLabel('年度完成目标',{exact:true}).fill('365');await panel.getByRole('button',{name:'保存目标',exact:true}).click();
 const progress=panel.getByRole('progressbar',{name:'完成任务目标进度',exact:true});await progress.waitFor();assert.equal(await progress.getAttribute('max'),'42');assert.equal(await panel.getByRole('progressbar',{name:'年度完成任务目标进度',exact:true}).getAttribute('max'),'365');assert.equal(await empty.count(),0);
 assert.deepEqual(await panel.locator('.goal-progress-value strong').allTextContents(),goalGeo.actuals);
 await shot('goals-configured');results.push({engine:engine.name(),width,theme,geometry,goalGeo,healthy:6,degraded:5,error:0,recovered:6,goals:[42,365]});console.log('R63_PASS',JSON.stringify(results.at(-1)));if(output)fs.writeFileSync(output+'/measurements.json',JSON.stringify(results,null,2)+'\n');
 }finally{await p.close()}
 }
 }}finally{await b.close()}}
 assert.equal(results.length,8);
 }finally{await new Promise(resolve=>server.close(resolve))}
});
