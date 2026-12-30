import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 settings categories, goal editing and compact workflow cards',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'preferences-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(10000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/?settings');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true}),nav=settings.getByRole('navigation',{name:'设置分类'});await settings.waitFor();await nav.waitFor();
 const category=async(name,id)=>{await nav.getByRole('button',{name,exact:true}).click();await settings.locator('#settings-'+id).waitFor();assert.equal(await settings.locator('.settings-section:visible').count(),1);assert.equal(await nav.getByRole('button',{name,exact:true}).getAttribute('aria-current'),'location')};
 assert.equal(await settings.locator('.settings-section:visible').count(),1);
 assert.equal(await nav.getByRole('button',{name:'外观与布局',exact:true}).getAttribute('aria-current'),'location');
 await settings.getByRole('button',{name:'深色',exact:true}).click();assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
 for(const [name,id] of [['账号与同步','account'],['组件展厅','components'],['快捷键','shortcuts'],['专注设置','focus'],['本地数据','data'],['提醒与平台','notifications'],['任务默认属性','tasks']]){
  await category(name,id);
  const card=settings.locator('#settings-'+id+' .settings-section-body > :first-child');
  const measurements=await card.evaluate(el=>{
   const s=getComputedStyle(el),pane=el.closest('.settings-sections');
   return [s.borderRadius,s.borderTopWidth,s.boxShadow,pane.scrollWidth<=pane.clientWidth+1];
  });
  assert.deepEqual(measurements,['16px','1px','none',true],id);
 }
 const select=settings.getByRole('combobox',{name:'默认优先级',exact:true});await select.click();await p.getByRole('option',{name:'高优先级',exact:true}).click();
 await category('外观与布局','appearance');assert.equal(await settings.getByRole('button',{name:'深色',exact:true}).getAttribute('aria-pressed'),'true');
 await settings.getByRole('button',{name:'浅色',exact:true}).click();
 await category('任务默认属性','tasks');assert.match(await select.textContent(),/高优先级/);
 const geometry=async(label,selector)=>{const g=await p.evaluate(sel=>{const e=document.querySelector(sel);return {width:innerWidth,doc:document.documentElement.scrollWidth,client:e.clientWidth,scroll:e.scrollWidth}},selector);assert.ok(g.doc<=g.width+1&&g.scroll<=g.client+1,JSON.stringify(g));console.log('V3_PREFERENCES_LAYOUT',engine.name(),viewport.width,label,JSON.stringify(g))};
 await geometry('settings','.settings-sections');
 await category('外观与布局','appearance');await p.screenshot({path:'/tmp/todo-v3-preferences-'+engine.name()+'-'+viewport.width+'.png'});
 await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
 const openTool=async(name)=>{if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();const side=p.locator('.sidebar');await revealMore(side);const tools=side.getByRole('button',{name:'工作台工具',exact:true});if(await tools.getAttribute('aria-expanded')==='false')await tools.click();await side.getByRole('button',{name,exact:true}).click()};
 await openTool('目标管理');const goals=p.getByRole('region',{name:'目标管理',exact:true});const assertUniqueGoals=async()=>{await goals.locator('.goal-panel-standalone').waitFor();assert.equal(await goals.locator('.goal-panel-standalone').count(),1);assert.equal(await goals.locator('details').filter({has:p.getByText('项目关联目标',{exact:true})}).count(),1);assert.equal(await goals.getByRole('button',{name:'设置月度目标与年度目标',exact:true}).count(),1)};
 await assertUniqueGoals();await geometry('goals','.task-content');
 await goals.getByRole('button',{name:'设置月度目标与年度目标',exact:true}).click();const numeric=goals.getByLabel('月度完成目标',{exact:true});
 await numeric.fill('42');assert.equal(await numeric.inputValue(),'42');
 await numeric.press('Enter');assert.equal(await numeric.inputValue(),'42');
 const focusTarget=goals.getByLabel('月度专注目标',{exact:true});await focusTarget.fill('125');await focusTarget.press('Escape');assert.equal(await focusTarget.inputValue(),'0');
 const yearly=goals.getByLabel('年度完成目标',{exact:true});await yearly.fill('365'); // Save directly while the input still owns focus.
 await goals.getByRole('button',{name:'保存目标',exact:true}).click();
 const progress=goals.getByRole('progressbar',{name:'完成任务目标进度',exact:true});await progress.waitFor();assert.equal(await progress.getAttribute('max'),'42');
 assert.equal(await goals.getByRole('progressbar',{name:'年度完成任务目标进度',exact:true}).getAttribute('max'),'365');
 const stored=await p.evaluate(()=>{const key=Object.keys(localStorage).find(k=>k.endsWith(':todo-review-goal-history-v1'));return JSON.parse(localStorage.getItem(key)).at(-1).goals});
 assert.deepEqual(stored,{completed:42,focusMinutes:0,yearCompleted:365,yearFocusMinutes:0});
 // The existing general/period export reads the current account's saved values.
 const expected=await p.evaluate(()=>{
  const key=Object.keys(localStorage).find(k=>k.endsWith(':todo-review-goal-history-v1'));
  const target={completed:8,focusMinutes:90},periodGoals={'2024-02':target};
  const periodSnapshots={'2024-02':{target,end:'2024-02-29',capturedAt:'2024-03-01T00:00:00.000Z',actual:{completed:7,focusMinutes:60}}};
  localStorage.setItem(key.replace('todo-review-goal-history-v1','todo-period-goals-v1'),JSON.stringify(periodGoals));
  localStorage.setItem(key.replace('todo-review-goal-history-v1','todo-period-snapshots-v1'),JSON.stringify(periodSnapshots));
  return {periodGoals,periodSnapshots,versions:JSON.parse(localStorage.getItem(key))};
 });
 const [download]=await Promise.all([p.waitForEvent('download'),goals.getByRole('button',{name:'导出目标',exact:true}).click()]);
 assert.equal(download.suggestedFilename(),'todo-goals.json');
 assert.deepEqual(JSON.parse(await readFile(await download.path(),'utf8')),expected);
 await openTool('自动化工作台');const workflow=p.getByRole('region',{name:'任务工作流自动化',exact:true});
 await workflow.getByRole('button',{name:'添加规则',exact:true}).click();await workflow.getByLabel('规则名称 1',{exact:true}).fill('Fixture rule');
 const pick=async(label,name)=>{
  await workflow.getByRole('combobox',{name:label,exact:true}).click();
  await p.getByRole('option',{name,exact:true}).click();
 };
 await pick('触发条件 1','待处理');
 await pick('第二条件 1','没有日期');
 await pick('规则操作 1','设为进行中');
 await workflow.getByRole('button',{name:'执行预览',exact:true}).click();
 await workflow.getByRole('heading',{name:'执行预览 · 1 项',exact:true}).waitFor();
 assert.ok(await workflow.getByRole('button',{name:'执行规则',exact:true}).isDisabled());
 await workflow.getByRole('button',{name:'规则编排',exact:true}).click();
 await workflow.getByRole('button',{name:'保存规则',exact:true}).click();await workflow.getByText('规则已保存',{exact:true}).waitFor();await geometry('workflow','.task-content');
 await workflow.getByRole('button',{name:'折叠规则 1',exact:true}).click();assert.equal(await workflow.getByLabel('规则名称 1',{exact:true}).isVisible(),false);
 await workflow.getByRole('button',{name:'展开规则 1',exact:true}).click();await workflow.getByLabel('规则名称 1',{exact:true}).fill('Unsaved fixture draft');
 p.once('dialog',d=>d.dismiss());await openTool('目标管理');assert.equal(await workflow.getByLabel('规则名称 1',{exact:true}).inputValue(),'Unsaved fixture draft');
 p.once('dialog',d=>d.accept());
 // The drawer stays open after a denied navigation; do not toggle it again.
 const side=p.locator('.sidebar');if(viewport.width<860&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();
 await side.getByRole('button',{name:'目标管理',exact:true}).click();await progress.waitFor();await assertUniqueGoals();await openTool('自动化工作台');
 await workflow.getByRole('button',{name:'展开规则 1',exact:true}).waitFor();assert.equal(await workflow.getByLabel('规则名称 1',{exact:true}).isVisible(),false);
 assert.match(await workflow.locator('.workflow-condition-flow').textContent(),/待处理.*且.*没有日期.*进行中/);
 await workflow.getByRole('button',{name:'展开规则 1',exact:true}).click();assert.equal(await workflow.getByLabel('规则名称 1',{exact:true}).inputValue(),'Fixture rule');
 await workflow.getByRole('button',{name:'执行预览',exact:true}).click();await workflow.getByRole('heading',{name:/执行预览/}).waitFor();
 await workflow.getByRole('heading',{name:'执行预览 · 1 项',exact:true}).waitFor();
 await workflow.getByText('整理阅读资料',{exact:true}).waitFor();
 await workflow.getByText('状态 → 进行中',{exact:true}).waitFor();
 p.once('dialog',d=>d.accept());
 await workflow.getByRole('button',{name:'执行规则',exact:true}).click();
 await workflow.getByRole('button',{name:'执行记录',exact:true}).click();
 await workflow.getByText('手动执行 · 1 项',{exact:true}).waitFor();
 await workflow.getByText(/ · 待同步确认/).waitFor();
 assert.ok(await workflow.getByRole('button',{name:'撤销',exact:true}).isDisabled());
 await workflow.getByText('查看变更',{exact:true}).click();
 assert.match(await workflow.locator('.workflow-change').textContent(),/整理阅读资料.*任务状态.*待处理.*进行中/);
 const log=await p.evaluate(async()=> (await window.fixture.app.workflowWorkspace()).logs[0]);
 assert.equal(log.state,'pending');assert.equal(log.canUndo,false);
 assert.deepEqual(log.changes[0].before,{stage:'todo'});assert.deepEqual(log.changes[0].after,{stage:'doing'});
 await geometry('workflow-log','.task-content');
 console.log('V3_PREFERENCES_GOALS_WORKFLOW_OK',engine.name(),viewport.width);
 await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
