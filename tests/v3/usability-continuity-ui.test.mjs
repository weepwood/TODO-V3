import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 visible settings, stable detail geometry and aligned icon labels',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await browser.newPage({viewport,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});p.setDefaultTimeout(12000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const settings=p.getByRole('button',{name:'设置',exact:true});await settings.waitFor();assert.equal(await settings.locator('span').textContent(),'设置');
 const align=async(selector,icon,label)=>{const g=await p.locator(selector).first().evaluate((el,{icon,label})=>{const a=el.querySelector(icon).getBoundingClientRect(),b=el.querySelector(label).getBoundingClientRect();return Math.abs(a.y+a.height/2-b.y-b.height/2)},{icon,label});assert.ok(g<=2,selector+': '+g)};
 assert.equal(await p.locator('.toolbar').getByRole('button',{name:'设置',exact:true}).count(),0);
 const rail=p.locator(viewport.width<860?'.rail':'.sidebar');assert.equal(await rail.getByRole('button',{name:'设置',exact:true}).count(),1);
 const pos=await settings.boundingBox(),nav=await rail.boundingBox();
 assert.ok(viewport.width>=860?nav.y+nav.height-(pos.y+pos.height)<=32:Math.abs(nav.x+nav.width-pos.x-pos.width)<=12,JSON.stringify({pos,nav}));
 assert.ok(pos.height>=44);
 if(viewport.width>=860){
  assert.equal(nav.width,252);
  assert.equal(await p.locator('.rail').count(),0);
  const more=rail.getByRole('button',{name:'更多',exact:true});
  await more.click();
  for(const name of ['规划视图','业务模块','工作台工具'])await rail.getByRole('button',{name,exact:true}).click();
  const rows=await rail.locator('#sidebar-section-more .nav-row[data-view-key]:visible').evaluateAll(nodes=>nodes.map(el=>{
   const i=el.querySelector('.sidebar-row-icon').getBoundingClientRect(),l=el.querySelector('.sidebar-row-label').getBoundingClientRect(),r=el.getBoundingClientRect();
   return {key:el.dataset.viewKey,ix:i.x-r.x,lx:l.x-r.x,delta:Math.abs(i.y+i.height/2-l.y-l.height/2),gap:l.x-i.right,height:r.height};
  }));
  assert.deepEqual(rows.map(r=>r.key),['planning:week','planning:timeline','module:series','module:reward','module:redemption','module:calendar','module:stats','organization','workflow','goals','report','activity','module:template']);
  for(const r of rows){assert.ok(r.delta<=1&&r.gap>=8,JSON.stringify(r));assert.ok(Math.abs(r.ix-rows[0].ix)<=.5&&Math.abs(r.lx-rows[0].lx)<=.5&&Math.abs(r.height-rows[0].height)<=.5,JSON.stringify(rows))}
  await p.screenshot({path:'/tmp/todo-v3-menu-alignment-'+engine.name()+'.png'});
  await p.keyboard.press('Escape');assert.equal(await more.getAttribute('aria-expanded'),'false');
 }else{
  const order=()=>rail.locator(':scope > button').evaluateAll(buttons=>buttons.map(b=>b.getAttribute('aria-label')));
  assert.deepEqual(await order(),['任务','日历','专注','习惯','更多','设置']);
  const switchProfile=async(profile,first)=>{
   await p.evaluate(value=>document.documentElement.dataset.visualProfile=value,profile);
   await p.waitForFunction(label=>document.querySelector('.rail > button')?.getAttribute('aria-label')===label,first);
  };
  await switchProfile('legacy','设置');await switchProfile('studio','任务');
  const active=await rail.getByRole('button',{name:'任务',exact:true}).boundingBox(),indicator=await rail.locator('.mobile-nav-indicator').boundingBox();
  assert.ok(Math.abs(active.x+active.width/2-indicator.x-indicator.width/2)<=2,JSON.stringify({active,indicator}));
 }
 const geometry=async()=>{const g=await p.evaluate(()=>({w:innerWidth,doc:document.documentElement.scrollWidth,toolbar:document.querySelector('.toolbar').clientWidth,scroll:document.querySelector('.toolbar').scrollWidth}));assert.ok(g.doc<=g.w+1&&g.scroll<=g.toolbar+1,JSON.stringify(g))};
 await geometry();
 await settings.click();const dialog=p.getByRole('dialog',{name:'设置与数据管理',exact:true});await dialog.getByRole('navigation',{name:'设置分类'}).waitFor();
 await dialog.getByRole('button',{name:'关闭',exact:true}).click();await dialog.waitFor({state:'hidden'});
 const side=p.locator('.sidebar');if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 await align('.nav-row:has(.sidebar-row-icon):has(.sidebar-row-label)','.sidebar-row-icon','.sidebar-row-label');
 await side.getByRole('button',{name:'工作项目',exact:true}).click();const first=p.locator('.task-body').filter({hasText:'检查 V3 索引性能'}),second=p.locator('.task-body').filter({hasText:'验证日历时间范围查询'});
 await p.getByRole('heading',{name:'工作项目',exact:true}).waitFor();
 if(viewport.width>=860){
  await first.waitFor();
  await first.click();const panel=p.locator('.details');await panel.waitFor();
  const prior=await panel.boundingBox(),oldId=await panel.locator('[data-detail-task-id]').getAttribute('data-detail-task-id');
  await p.evaluate(()=>{const app=window.fixture.app,original=app.taskDetail.bind(app);window.detailGate={original,requests:[]};app.taskDetail=(...args)=>new Promise((resolve,reject)=>window.detailGate.requests.push(()=>original(...args).then(resolve,reject)))});
  await second.click();await p.getByText('正在读取任务详情',{exact:true}).waitFor();
  assert.equal(await panel.locator('[data-detail-task-id]').getAttribute('data-detail-task-id'),oldId);
  assert.deepEqual(await panel.boundingBox(),prior);
  // Return to the committed task while a newer request is still waiting.
  await first.click();await p.waitForFunction(()=>window.detailGate.requests.length>=2);
  await p.evaluate(()=>{const gate=window.detailGate;gate.requests.splice(0).reverse().forEach(fn=>fn());window.fixture.app.taskDetail=gate.original});
  await p.getByText('正在读取任务详情',{exact:true}).waitFor({state:'hidden'});
  assert.equal(await panel.locator('[data-detail-task-id]').getAttribute('data-detail-task-id'),oldId);
  await second.click();await p.waitForFunction(id=>document.querySelector('.details [data-detail-task-id]')?.dataset.detailTaskId!==id,oldId);
  assert.deepEqual(await panel.boundingBox(),prior);
  await p.getByRole('button',{name:'关闭详情',exact:true}).click();await panel.waitFor({state:'hidden'});
 }
 await rail.getByRole('button',{name:'习惯',exact:true}).click();await p.getByRole('button',{name:'新建习惯',exact:true}).waitFor();await geometry();
 const habit=p.locator('.habit-row').first();await habit.waitFor();const before=await habit.boundingBox();
 await p.evaluate(()=>{const app=window.fixture.app,original=app.modulePage.bind(app);window.habitGate={original,requests:[]};app.modulePage=(...args)=>new Promise((resolve,reject)=>window.habitGate.requests.push(()=>original(...args).then(resolve,reject)))});
 const date=p.getByLabel('打卡日期',{exact:true});const value=await date.inputValue();const priorDay=new Date(value+'T00:00:00Z');priorDay.setUTCDate(priorDay.getUTCDate()-1);await date.fill(priorDay.toISOString().slice(0,10));
 await p.locator('.v3-refresh-status').filter({hasText:'正在更新'}).waitFor();
 assert.deepEqual(await habit.boundingBox(),before);
 await p.evaluate(()=>{const gate=window.habitGate;window.fixture.app.modulePage=gate.original;gate.requests.splice(0).forEach(fn=>fn())});
 await p.locator('.v3-refresh-status').filter({hasText:'正在更新'}).waitFor({state:'hidden'});
 await p.screenshot({path:'/tmp/todo-v3-usability-'+engine.name()+'-'+viewport.width+'.png'});
 console.log('V3_USABILITY_OK',engine.name(),viewport.width);
 await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
