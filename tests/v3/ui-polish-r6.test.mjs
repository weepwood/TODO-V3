import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
import fs from 'node:fs';
test('R6 disclosure targets, compact dates and board status actions',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));

 const output=process.env.R62_OUTPUT,results=[];
 try{for(const engine of [chromium,webkit]){
 const b=await engine.launch();try{for(const width of [390,1440]){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},hasTouch:width===390,isMobile:width===390,timezoneId:'Asia/Tokyo',deviceScaleFactor:1,reducedMotion:'reduce'});
 p.setDefaultTimeout(12000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const side=p.locator('.sidebar'),settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
 const nav=async(name,section)=>{if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();if(section){const s=side.getByRole('button',{name:section,exact:true});if(await s.getAttribute('aria-expanded')==='false')await s.click();}await side.getByRole('button',{name,exact:true}).click();await p.waitForTimeout(350)};
 const click=(x,y)=>width===390?p.touchscreen.tap(x,y):p.mouse.click(x,y);
 for(const theme of ['light','dark']){
 if(theme==='dark'){await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await settings.getByRole('button',{name:'深色',exact:true}).click();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
 const shot=async view=>{if(output)await p.screenshot({path:output+'/'+engine.name()+'-'+width+'-'+theme+'-'+view+'.png',animations:'disabled'})};
 const measures=[];
 const probe=async(label)=>{
  const summary=p.locator('summary').filter({hasText:label}).first();await summary.waitFor();await summary.scrollIntoViewIfNeeded();
  const before=await summary.evaluate(e=>e.parentElement.open);
  const g=await summary.evaluate(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,x:r.x+r.width/2,y:r.bottom-2,hit:[r.top+2,r.bottom-2].every(y=>{const n=document.elementFromPoint(r.x+r.width/2,y);return n===e||e.contains(n)})}});
  assert.ok(g.w>= (width===390?44:32)&&g.h>= (width===390?44:32)&&g.hit,JSON.stringify({label,g}));
  await click(g.x,g.y);await p.waitForFunction(([label,before])=>[...document.querySelectorAll('summary')].find(s=>s.textContent.includes(label))?.parentElement.open!==before,[label,before]);await summary.scrollIntoViewIfNeeded();
  await summary.focus();await p.keyboard.press('Enter');await p.waitForFunction(([label,before])=>[...document.querySelectorAll('summary')].find(s=>s.textContent.includes(label))?.parentElement.open===before,[label,before]);measures.push({label,w:g.w,h:g.h,hit:g.hit});
 };
 await nav('今天');await p.locator('.task-body').first().waitFor();await probe('下一步行动');await shot('today');
 const dates=await p.locator('.task-row[data-row-id]').evaluateAll(els=>Object.fromEntries(els.map(e=>[e.querySelector('.task-title-text')?.textContent,e.querySelector('.task-date')?.textContent]).filter(([k,v])=>k&&v)));
 await nav('工作项目');await shot('list');
 await nav('统计','业务模块');await p.locator('.stats').waitFor();await probe('统计口径');await probe('时长预测与回测');await shot('stats');
 await nav('任务回顾','工作台工具');await p.locator('.task-review-dialog').waitFor();
 // These independent sections change the disclosure's vertical position.
 // Take the edge-hit measurement after their initial results have rendered.
 const review=p.locator('[data-p4-review=true]');
 await review.locator('.review-metrics .metric-value').first().waitFor();
 for(const kind of ['action','completed','outstanding','overdue']){
  await review.locator('[data-p4-page="'+kind+'"]').getByText('第 1 页',{exact:true}).waitFor();
 }
 await probe('当前计划及专注明细');await shot('review');
 await nav('目标管理','工作台工具');await probe('项目关联目标');await shot('goals');
 await nav('看板','规划视图');const board=p.getByRole('region',{name:'看板',exact:true});await board.locator('.board-grid').waitFor();
 const card=board.locator('[data-lane-key=todo] [data-board-task]').filter({hasText:'整理今天的任务'}).first();await card.waitFor();
 const status=card.getByRole('combobox',{name:'状态 整理今天的任务',exact:true});assert.match(await status.innerText(),/移动状态/);assert.equal(await status.getAttribute('data-value'),'todo');
 const boardDates=await board.locator('[data-board-task]').evaluateAll(els=>Object.fromEntries(els.map(e=>[e.querySelector('strong')?.textContent,e.querySelector('.board-card-meta>span')?.textContent]).filter(([k,v])=>k&&v)));
 const shared=Object.keys(dates).filter(k=>boardDates[k]&&dates[k]&&!dates[k].endsWith('完成'));
 assert.ok(shared.length>0);for(const k of shared)assert.equal(boardDates[k],dates[k],k);
 await shot('board');
 const id=await card.getAttribute('data-board-task');
 const initial=await p.evaluate(id=>window.fixture.app.find(id),id);
 assert.equal(initial.status,'pending');
 assert.equal(Object.hasOwn(initial,'stage'),false);
 await status.click();await p.getByRole('option',{name:'进行中',exact:true}).click();
 const moved=board.locator('[data-lane-key=doing] [data-board-task]').filter({hasText:'整理今天的任务'}).first();await moved.waitFor({state:'attached'});
 assert.equal(await moved.getAttribute('data-board-task'),id);
 await waitForState(p,async({id,revision})=>{
  const row=await window.fixture.app.find(id);
  return row?.id===id&&row.revision===revision&&row.status==='pending'&&row.stage==='doing';
 },{id,revision:String(BigInt(initial.revision)+1n)},{timeout:12000});
 if(width===390){const lane=board.locator('.board-status-toolbar');console.log('MOBILE_LANE_CONTROLS',await lane.innerText());}
 const moveBack=moved.getByRole('combobox',{name:'状态 整理今天的任务',exact:true});
 if(!(await moveBack.isVisible())){const lane=board.locator('button').filter({hasText:'进行中'}).first();await lane.click();}
 await moveBack.click();await p.getByRole('option',{name:'待处理',exact:true}).click();
 // The todo command removes the optional stage field. A missing task, an
 // earlier revision or a custom status must never satisfy this assertion.
 await waitForState(p,async({id,revision})=>{
  const row=await window.fixture.app.find(id);
  return row?.id===id&&row.revision===revision&&row.status==='pending'&&
   !Object.hasOwn(row,'stage')&&!Object.hasOwn(row,'customStage');
 },{id,revision:String(BigInt(initial.revision)+2n)},{timeout:12000});
 await card.waitFor({state:'attached'});
 assert.equal(await card.getAttribute('data-board-task'),id);
 assert.equal(await status.getAttribute('data-value'),'todo');
 await board.getByRole('combobox',{name:'看板分组'}).click();await p.getByRole('option',{name:'优先级',exact:true}).click();await board.locator('[data-lane-key^="priority:"]').first().waitFor({state:'attached'});
 assert.equal(await board.getByRole('combobox',{name:'状态 整理今天的任务',exact:true}).count(),0);
 await shot('priority');
 await board.getByRole('combobox',{name:'看板分组'}).click();await p.getByRole('option',{name:'任务状态',exact:true}).click();await card.waitFor();
 await card.locator('.board-card-content').click();await p.locator('.details').waitFor();await p.getByRole('button',{name:'关闭详情',exact:true}).click();await p.locator('.details').waitFor({state:'hidden'});
 results.push({engine:engine.name(),width,theme,measures,sharedDates:shared.length,boardMove:true,detail:true});console.log('R62_PASS',JSON.stringify(results.at(-1)));
 if(output)fs.writeFileSync(output+'/measurements.json',JSON.stringify(results,null,2)+'\n');
 }
 }finally{await p.close()}
 }}finally{await b.close()}}
 assert.equal(results.length,8);
 }finally{await new Promise(resolve=>server.close(resolve))}
});
