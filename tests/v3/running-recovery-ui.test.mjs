import {revealMore} from './fixtures/sidebar.mjs';
import {localWorkspace} from './fixtures/local-workspace.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R3 running queue interruption and editing remaining confirmed plan',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'r3-recovery-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
   try{
    await p.goto('http://127.0.0.1:'+server.address().port+'/?r3-recovery=ended');
    await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=p.locator('.sidebar');await revealMore(side);const section=side.getByRole('button',{name:'业务模块',exact:true});
    if(await section.getAttribute('aria-expanded')==='false')await section.click();
    await side.getByRole('button',{name:'专注',exact:true}).click();
    const queue=p.getByRole('region',{name:'今日专注队列',exact:true});await queue.locator('summary').click();
    const picker=queue.getByRole('combobox',{name:'选择队列任务',exact:true});
    await queue.getByRole('textbox',{name:'搜索队列候选任务',exact:true}).fill('散步与运动');await queue.getByRole('button',{name:'搜索任务',exact:true}).click();
    await queue.getByText('显示 1/1 项候选',{exact:false}).waitFor();
    await picker.click();await p.getByRole('option',{name:'散步与运动',exact:true}).click();
    await queue.getByRole('button',{name:'加入队列',exact:true}).click();
    const row=queue.locator('.record-row').filter({hasText:'散步与运动'}),remove=row.getByRole('button',{name:'移出队列 散步与运动',exact:true});
    await remove.waitFor();await p.waitForFunction(()=>!document.querySelector('.focus-queue-section button[aria-label="移出队列 散步与运动"]')?.disabled);
    // Delay one genuine IndexedDB query after a concurrent unrelated write.
    await p.evaluate(()=>{const app=window.fixture.app,original=app.focusQueueModel;let release;const gate=new Promise(r=>release=r);window.queueRefresh={entered:false,release};app.focusQueueModel=async(...args)=>{window.queueRefresh.entered=true;await gate;return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Queue refresh fixture'}));
    await p.waitForFunction(()=>window.queueRefresh.entered);
    assert.equal(await row.isVisible(),true);assert.equal(await remove.isDisabled(),true);
    await p.evaluate(()=>window.queueRefresh.release());
    await p.waitForFunction(()=>document.querySelector('.focus-queue-section button[aria-label="移出队列 散步与运动"]')?.disabled===false);
    // A failed refresh must retain the row and offer a retry.
    await p.evaluate(()=>{const app=window.fixture.app,original=app.focusQueueModel;let fail=true;app.focusQueueModel=(...args)=>{if(fail){fail=false;return Promise.reject(Error('fixture queue read failure'))}return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Queue retry fixture'}));
    await queue.getByText(/fixture queue read failure/).waitFor();assert.equal(await row.isVisible(),true);assert.equal(await remove.isDisabled(),true);
    await queue.getByRole('button',{name:'重新读取队列',exact:true}).click();
    await p.waitForFunction(()=>document.querySelector('.focus-queue-section button[aria-label="移出队列 散步与运动"]')?.disabled===false);
    await queue.locator('summary').click();
    const history=p.locator('.queue-history');await history.locator('summary').first().click();
    const historyDay=history.locator('.focus-history-day').first(),phaseDetails=historyDay.locator('details').first();
    const replanButton=history.getByRole('button',{name:'重新规划未完成专注',exact:true});
    await historyDay.locator(':scope > summary').click();
    await phaseDetails.locator('summary').click();
    await p.waitForFunction(()=>document.querySelector('.queue-history button.primary, .queue-history .focus-history-day button')?.disabled===false);
    await p.evaluate(()=>{const app=window.fixture.app,original=app.focusSessionHistory;let release;const gate=new Promise(r=>release=r);window.historyRefresh={entered:false,release};app.focusSessionHistory=async(...args)=>{window.historyRefresh.entered=true;await gate;return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'History refresh fixture'}));
    await p.waitForFunction(()=>window.historyRefresh.entered);
    assert.equal(await historyDay.getAttribute('open'),'');assert.equal(await phaseDetails.getAttribute('open'),'');
    assert.equal(await replanButton.isDisabled(),true);
    await p.evaluate(()=>window.historyRefresh.release());
    await p.waitForFunction(()=>document.querySelector('.queue-history .focus-history-day button')?.disabled===false);
    assert.equal(await historyDay.getAttribute('open'),'');assert.equal(await phaseDetails.getAttribute('open'),'');
    await p.evaluate(()=>{const app=window.fixture.app,original=app.focusSessionHistory;let fail=true;app.focusSessionHistory=(...args)=>{if(fail){fail=false;return Promise.reject(Error('fixture history read failure'))}return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'History retry fixture'}));
    await history.getByText(/fixture history read failure/).waitFor();
    assert.equal(await historyDay.getAttribute('open'),'');assert.equal(await phaseDetails.getAttribute('open'),'');
    assert.equal(await replanButton.isDisabled(),true);
    await history.getByRole('button',{name:'重新读取',exact:true}).click();
    await p.waitForFunction(()=>document.querySelector('.queue-history .focus-history-day button')?.disabled===false);
    assert.equal(await historyDay.getAttribute('open'),'');assert.equal(await phaseDetails.getAttribute('open'),'');
    await replanButton.click();
    const dialog=p.getByRole('dialog',{name:'重新规划未完成专注',exact:true});
    const first=dialog.getByRole('checkbox',{name:'纳入 准备项目发布清单',exact:true}),second=dialog.getByRole('checkbox',{name:'纳入 散步与运动',exact:true});
    await first.waitFor();await second.waitFor();
    await dialog.getByRole('button',{name:'上移 散步与运动',exact:true}).click();
    assert.match(await dialog.locator('.record-row').first().innerText(),/散步与运动/);
    await first.uncheck();await dialog.getByText(/新计划：1 项任务/).waitFor();
    await p.evaluate(()=>{const app=window.fixture.app,original=app.focusRecoveryModel;let release;const gate=new Promise(r=>release=r);window.replanRefresh={entered:false,release};app.focusRecoveryModel=async(...args)=>{window.replanRefresh.entered=true;await gate;return original(...args)};});
    await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Replan refresh fixture'}));
    await p.waitForFunction(()=>window.replanRefresh.entered);
    assert.equal(await first.isVisible(),true);assert.equal(await first.isChecked(),false);assert.equal(await first.isDisabled(),true);
    assert.equal(await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).isDisabled(),true);
    await p.evaluate(()=>window.replanRefresh.release());
    await p.waitForFunction(()=>document.querySelector('input[aria-label="纳入 准备项目发布清单"]')?.disabled===false);
    assert.equal(await first.isChecked(),false);assert.equal(await second.isChecked(),true);
    assert.match(await dialog.locator('.record-row').first().innerText(),/散步与运动/);
    await second.uncheck();assert.equal(await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).isEnabled(),false);
    await second.check();await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).click();
    await waitForState(p,async()=>{const r=(await window.fixture.app.modulePage('focus',new Date().toLocaleDateString('en-CA'))).running;return r?.taskId==='40000000-0000-4000-8000-000000000108'},undefined,{timeout:12000});
    const old=await p.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000480'));assert.equal(old.status,'finished');
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_RECOVERY_EDIT_OK',engine.name(),viewport.width);
   }finally{await p.close()}
   const r=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});r.setDefaultTimeout(12000);
   try{
    await r.goto('http://127.0.0.1:'+server.address().port+'/?r3-recovery=running');
    await r.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await r.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await r.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=r.locator('.sidebar');await revealMore(side);const section=side.getByRole('button',{name:'业务模块',exact:true});
    if(await section.getAttribute('aria-expanded')==='false')await section.click();
    await side.getByRole('button',{name:'专注',exact:true}).click();
    r.once('dialog',d=>d.accept());await r.getByRole('button',{name:'保存并调整剩余队列',exact:true}).click();
    const dialog=r.getByRole('dialog',{name:'重新规划未完成专注',exact:true});
    await dialog.getByText(/原会话尚未同步确认/).waitFor();
    assert.equal(await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).isEnabled(),false);
    const old=await r.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000480'));assert.equal(old.status,'finished');
    await r.evaluate(()=>window.fixture.close());console.log('V3_RUNNING_RECOVERY_GUARD_OK',engine.name(),viewport.width);
   }finally{await r.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('专注队列同步两个标签页，冲突时保留新内容并阻止旧队列启动',()=>localWorkspace(async(a,engine)=>{
 const find=(node,role,name)=>node.getByRole(role,{name,exact:true});
 const button=(node,name)=>find(node,'button',name);
 const names=['散步与运动','购买日常用品'];
 async function show(page){
  const side=page.locator('.sidebar');
  await revealMore(side);
  const group=button(side,'业务模块');
  if(await group.getAttribute('aria-expanded')==='false')await group.click();
  await button(side,'专注').click();
  const q=find(page,'region','今日专注队列');
  await q.locator('summary').click();
  await q.getByText(/显示 [1-9]\d*\/\d+ 项候选/).waitFor();
  return q;
 }
 async function pick(page,q,name){
  await find(q,'textbox','搜索队列候选任务').fill(name);
  await button(q,'搜索任务').click();
  await q.getByText('显示 1/1 项候选',{exact:false}).waitFor();
  await find(q,'combobox','选择队列任务').click();
  await find(page,'option',name).click();
 }
 const opened=a.waitForEvent('popup');
 await a.evaluate(()=>{window.open(location.href)});
 const b=await opened;
 b.setDefaultTimeout(12000);
 const errors=[];
 b.on('pageerror',e=>errors.push(e));
 try{
  await b.locator('.task-body').first().waitFor();
  const qa=await show(a),qb=await show(b);
  // B's unsaved selection should survive A adding an unrelated task.
  await pick(b,qb,names[1]);
  const picker=find(qb,'combobox','选择队列任务');
  const choice=await picker.getAttribute('data-value');
  assert.ok(choice);
  await pick(a,qa,names[0]);
  await button(qa,'加入队列').click();
  await button(qb,'移出队列 '+names[0]).waitFor();
  assert.equal(await picker.getAttribute('data-value'),choice);
  await button(qb,'加入队列').click();
  await a.bringToFront();
  await button(qa,'移出队列 '+names[1]).waitFor();
  const key=await a.evaluate(()=>Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-focus-queue-v1')));
  assert.ok(key);
  const read=()=>a.evaluate(k=>localStorage.getItem(k),key);
  const saved=await read();
  assert.deepEqual(JSON.parse(saved).items.map(i=>i.id.slice(-3)),['108','109']);

  // Hold a real writer lease. A competing removal cannot replace the queue.
  await b.evaluate(k=>new Promise(entered=>{
   window.holdQueue=navigator.locks.request(k,()=>new Promise(release=>{
    window.releaseQueue=release;entered();
   }));
  }),key);
  try{
   await button(qa,'移出队列 '+names[0]).click();
   await qa.getByRole('alert').filter({hasText:'本次操作未执行'}).waitFor();
   assert.equal(await read(),saved);
  }finally{await b.evaluate(()=>{window.releaseQueue();return window.holdQueue})}
  await button(qa,'重新读取队列').click();
  await qa.getByRole('alert').waitFor({state:'hidden'});

  // A same-document write sends no storage event to A. Simulate a late
  // notification and verify that even an enabled stale Start cannot commit.
  await a.waitForFunction(()=>[...document.querySelectorAll('.focus-queue-section button')].some(b=>b.textContent==='启动下一任务'&&!b.disabled));
  const changed=await a.evaluate(k=>{
   const q=JSON.parse(localStorage.getItem(k));
   q.items.shift();
   localStorage.setItem(k,JSON.stringify(q));
   return JSON.stringify(q);
  },key);
  await button(qa,'启动下一任务').click();
  await qa.getByRole('alert').filter({hasText:'本次操作未执行'}).waitFor();
  assert.equal(await read(),changed);
  assert.equal(await a.evaluate(async()=>(await window.fixture.app.contentImage()).pendingCount),0);
  await button(qa,'重新读取队列').click();
  await button(qa,'移出队列 '+names[0]).waitFor({state:'detached'});
  await button(qa,'移出队列 '+names[1]).waitFor();
  await qa.getByRole('alert').waitFor({state:'hidden'});
  assert.deepEqual(errors,[],engine);
 }finally{
  await b.evaluate(()=>window.fixture.close());
  await b.close();
 }
}));

test('长下拉列表滚动不回弹，滚轮、键盘和指针仍能操作专注候选',()=>localWorkspace(async(page,engine)=>{
 const find=(node,role,name)=>node.getByRole(role,{name,exact:true});
 const side=page.locator('.sidebar');await revealMore(side);const group=find(side,'button','业务模块');
 if(await group.getAttribute('aria-expanded')==='false')await group.click();
 await find(side,'button','专注').click();
 const queue=find(page,'region','今日专注队列');
 await queue.locator('summary').click();
 await queue.getByText(/显示 [1-9]\d*\/\d+ 项候选/).waitFor();
 const select=find(queue,'combobox','选择队列任务');
 const viewport=page.locator('.smart-select-viewport');
 async function open(){
  await select.click();
  await viewport.waitFor();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('role')==='option');
 }
 async function keyboard(key,last){
  await page.keyboard.press(key);
  await page.waitForFunction(last=>{
   const options=document.querySelectorAll('.smart-select-viewport [role=option]:not([aria-disabled=true])');
   return options[last?options.length-1:0]===document.activeElement;
  },last);
 }
 await open();
 assert(await viewport.evaluate(el=>el.scrollHeight>el.clientHeight));
 // Wait through the mounting of the scroll arrows, then inspect the destination.
 await viewport.evaluate(el=>{el.scrollTop=el.scrollHeight});
 await page.waitForFunction(()=>document.activeElement?.getAttribute('role')==='listbox');
 await page.locator('.smart-select-scroll ~ .smart-select-viewport').waitFor();
 assert(await viewport.evaluate(el=>el.scrollTop>0&&el.scrollTop+el.clientHeight>=el.scrollHeight-1));
 await keyboard('Home',false);
 await keyboard('End',true);
 const last=await page.locator('[role=option]:focus').getAttribute('data-option-value');
 await page.keyboard.press('Enter');
 await viewport.waitFor({state:'detached'});
 assert.equal(await select.getAttribute('data-value'),last);

 await open();
 const box=await viewport.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 // One -300 wheel tick reaches the top in Chromium but only partway in
 // WebKit (101 -> 89, then 8 -> 0 on the next tick). Repeat the same tick
 // a bounded number of times, as a user would, keeping the top assertion.
 for(let tick=0;tick<10;tick++){
  await page.mouse.wheel(0,-300);
  await page.waitForTimeout(200);
  if(await viewport.evaluate(el=>el.scrollTop)===0)break;
 }
 await page.waitForFunction(()=>document.querySelector('.smart-select-viewport')?.scrollTop===0);
 await page.keyboard.press('Escape');
 await viewport.waitFor({state:'detached'});
 assert.equal(await select.getAttribute('data-value'),last);
 await page.waitForFunction(()=>document.activeElement?.getAttribute('role')==='combobox');
 await open();
 await keyboard('Home',false);
 await page.keyboard.press('Enter');
 await viewport.waitFor({state:'detached'});

 await open();
 const chosen=find(page,'option','散步与运动');
 assert(await chosen.evaluate(el=>el.getBoundingClientRect().bottom>el.closest('.smart-select-viewport').getBoundingClientRect().bottom));
 const expected=await chosen.getAttribute('data-option-value');
 await chosen.click();
 await viewport.waitFor({state:'detached'});
 assert.equal(await select.getAttribute('data-value'),expected);
 console.log('V3_SELECT_SCROLL_OK',engine);
}));
