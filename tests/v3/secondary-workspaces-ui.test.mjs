import {openSidebarGroup,revealMore} from './fixtures/sidebar.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {localWorkspace} from './fixtures/local-workspace.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 secondary workspace creation, state feedback and archive recovery',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await browser.newPage({viewport,reducedMotion:'reduce',timezoneId:'Asia/Tokyo'});p.setDefaultTimeout(10000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const open=async(group,name)=>{if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();const side=p.locator('.sidebar');await openSidebarGroup(side,group);await side.getByRole('button',{name,exact:true}).click()};
 const geometry=async(label)=>{const g=await p.evaluate(()=>{const e=document.querySelector('.task-content');return {width:innerWidth,doc:document.documentElement.scrollWidth,client:e.clientWidth,scroll:e.scrollWidth}});assert.ok(g.doc<=g.width+1&&g.scroll<=g.client+1,JSON.stringify(g));console.log('V3_SECONDARY_LAYOUT',engine.name(),viewport.width,label);await p.screenshot({path:'/tmp/todo-v3-secondary-'+engine.name()+'-'+viewport.width+'-'+label+'.png'})};
 // Keep the existing exit animation measurable; simulate slow reads without
 // changing authoritative data. Both dialogs must abort on logical close.
 await p.emulateMedia({reducedMotion:'no-preference'});
 await p.addStyleTag({content:'.professional-form-dialog[data-state=closed]{animation-duration:450ms!important}'});
 assert.equal(await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),0);
 await open(viewport.width<860?'规划视图':'视图','每日规划');const daily=p.getByRole('region',{name:'每日规划',exact:true});
 const smartButton=daily.getByRole('button',{name:'智能时间安排',exact:true}),weekButton=daily.getByRole('button',{name:'工作周与多日重排',exact:true});
 const date=daily.getByRole('textbox',{name:'规划日期',exact:true}),dateButton=daily.getByRole('button',{name:'规划日历选择器',exact:true});
 await date.waitFor();const initialDay=await date.inputValue();
 await date.fill('2026-02-30');assert.equal(await date.getAttribute('aria-invalid'),'true');await date.press('Tab');assert.equal(await date.inputValue(),initialDay);
 await dateButton.click();
 const picker=p.locator('.date-popover[aria-label="规划日历选择器选择器"]');await picker.waitFor();
 const prior=new Date(initialDay+'T00:00:00Z');prior.setUTCDate(prior.getUTCDate()-1);const priorDay=prior.toISOString().slice(0,10);
 const direct=picker.getByRole('textbox',{name:'规划日历选择器直接输入',exact:true});await direct.fill(priorDay);await picker.getByRole('button',{name:'应用',exact:true}).click();
 await p.waitForFunction(day=>document.querySelector('.v3-planning-heading small')?.textContent===day+' 至 '+day,priorDay);
 assert.equal(await date.inputValue(),priorDay);await daily.getByRole('button',{name:'下一时间范围',exact:true}).click();assert.equal(await date.inputValue(),initialDay);
 await date.fill('1900-01-01');await p.waitForFunction(()=>document.querySelector('.v3-planning-heading small')?.textContent==='1900-01-01 至 1900-01-01');assert.equal(await daily.getByRole('button',{name:'上一时间范围',exact:true}).isDisabled(),true);
 await date.fill('9998-12-31');await p.waitForFunction(()=>document.querySelector('.v3-planning-heading small')?.textContent==='9998-12-31 至 9998-12-31');assert.equal(await daily.getByRole('button',{name:'下一时间范围',exact:true}).isDisabled(),true);
 await daily.getByRole('button',{name:'回到今天',exact:true}).click();assert.equal(await date.inputValue(),initialDay);
 const bounds=await daily.locator('.v3-planning-date-nav .date-control').evaluate(el=>({radius:parseFloat(getComputedStyle(el).borderRadius),token:parseFloat(getComputedStyle(el).getPropertyValue('--radius-control')),height:el.getBoundingClientRect().height,trigger:el.querySelector('button').getBoundingClientRect().height}));
 assert.equal(bounds.radius,bounds.token);assert.ok(bounds.height>=(viewport.width<860?46:32));if(viewport.width<860)assert.ok(bounds.trigger>=44);
 await geometry('planning-date');

 await smartButton.click();
 const smartPlan=p.getByRole('dialog',{name:'智能时间安排',exact:true}),week=p.getByRole('dialog',{name:'工作周与多日重排',exact:true});
 await smartPlan.getByRole('combobox',{name:'安排范围',exact:true}).click();await p.getByRole('option',{name:'3 日',exact:true}).click();
 await smartPlan.getByRole('region',{name:'智能安排容量',exact:true}).locator('.record-row').first().waitFor().catch(async e=>{console.log('SMART_PREVIEW_DIAGNOSTIC',await smartPlan.innerText());throw e});
 const verifyPreview=async locator=>{const before=await locator.evaluate(el=>{const h=el.querySelector('.dialog-head').getBoundingClientRect(),b=el.querySelector('.dialog-body'),f=el.querySelector('.dialog-actions').getBoundingClientRect(),r=el.getBoundingClientRect(),fields=el.querySelector('.planning-preview-fields');return {head:h.top,footer:f.top,bottom:f.bottom,dialogBottom:r.bottom,overflow:el.scrollHeight-el.clientHeight,bodyOverflow:b.scrollWidth-b.clientWidth,gap:parseFloat(getComputedStyle(fields).gap)}});assert.ok(before.overflow<=1&&before.bodyOverflow<=1&&before.bottom<=before.dialogBottom&&before.gap===12,JSON.stringify(before));await locator.locator('.dialog-body').evaluate(el=>el.scrollTop=el.scrollHeight);const after=await locator.evaluate(el=>({head:el.querySelector('.dialog-head').getBoundingClientRect().top,footer:el.querySelector('.dialog-actions').getBoundingClientRect().top}));assert.ok(Math.abs(before.head-after.head)<1&&Math.abs(before.footer-after.footer)<1,JSON.stringify(after));await locator.locator('.dialog-body').evaluate(el=>el.scrollTop=0)};
 await verifyPreview(smartPlan);
 const closing=p.locator('.professional-form-dialog[data-state=closed]');
 await smartPlan.getByRole('button',{name:'关闭',exact:true}).click();await closing.waitFor({state:'attached'});
 assert.equal(await closing.evaluate(el=>el.inert),true);
 assert.equal(await closing.locator('fieldset').evaluate(el=>el.disabled),true);
 assert.ok(await closing.locator('[aria-label="智能安排容量"] .record-row').count()>0);
 await closing.waitFor({state:'detached'});
 await p.evaluate(()=>{const a=window.fixture.app;window.planProbe={original:a.smartPlanning,requests:[]};a.smartPlanning=(...args)=>new Promise((resolve,reject)=>window.planProbe.requests.push({signal:args[3],finish:()=>reject(Error('obsolete preview'))}))});
 await smartButton.click();await p.waitForFunction(()=>window.planProbe.requests.length===1);
 await smartPlan.getByRole('button',{name:'关闭',exact:true}).click();await p.waitForFunction(()=>window.planProbe.requests[0].signal.aborted);
 await p.evaluate(()=>{window.planProbe.requests[0].finish();window.fixture.app.smartPlanning=window.planProbe.original});
 await closing.waitFor({state:'detached'});
 await smartButton.click();await smartPlan.getByRole('region',{name:'智能安排容量',exact:true}).locator('.record-row').first().waitFor().catch(async e=>{console.log('SMART_PREVIEW_DIAGNOSTIC',await smartPlan.innerText());throw e});
 assert.equal((await smartPlan.getByRole('combobox',{name:'安排范围',exact:true}).innerText()).trim(),'1 日');
 assert.equal(await smartPlan.getByText('obsolete preview',{exact:true}).count(),0);
 await smartPlan.getByRole('button',{name:'关闭',exact:true}).click();await closing.waitFor({state:'detached'});
 await weekButton.click();await week.getByRole('button',{name:'预览多日重排',exact:true}).waitFor();
 await week.locator('[aria-label="多日容量"] .record-row').first().waitFor();
 const compare=week.getByRole('region',{name:'计划与实际',exact:true});
 await compare.locator('.record-row').first().waitFor();
 assert.equal(await compare.locator('.record-row').count(),7);
 assert.match(await compare.innerText(),/不是历史计划快照/);
 assert.match(await compare.innerText(),/已记录专注/);
 await week.getByRole('button',{name:'重新读取容量',exact:true}).click();
 await compare.locator('.record-row').first().waitFor();
 await verifyPreview(week);
 const timeGeometry=await week.locator('.time-control').first().evaluate(el=>{const s=getComputedStyle(el),step=el.querySelector('.time-picker-trigger'),i=getComputedStyle(step);return {outer:parseFloat(s.borderTopLeftRadius),inset:parseFloat(s.paddingTop)+parseFloat(s.borderTopWidth),inner:parseFloat(i.borderTopLeftRadius)}});
 assert.ok(Math.abs(timeGeometry.inner-Math.max(0,timeGeometry.outer-timeGeometry.inset))<=.5,JSON.stringify(timeGeometry));

 const monday=week.getByRole('checkbox',{name:'周一',exact:true}),wasChecked=await monday.isChecked();await monday.click();
 p.once('dialog',d=>d.dismiss());await week.getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await monday.isChecked(),!wasChecked);
 p.once('dialog',d=>d.accept());await week.getByRole('button',{name:'关闭',exact:true}).click();await closing.waitFor({state:'attached'});
 assert.equal(await closing.evaluate(el=>el.inert),true);assert.equal(await closing.locator('fieldset').evaluate(el=>el.disabled),true);await closing.waitFor({state:'detached'});
 await weekButton.click();assert.equal(await week.getByRole('checkbox',{name:'周一',exact:true}).isChecked(),wasChecked);
 await week.getByRole('button',{name:'关闭',exact:true}).click();await closing.waitFor({state:'detached'});
 await p.emulateMedia({reducedMotion:'reduce'});
 console.log('V3_PLANNING_PREVIEW_EXIT_OK',engine.name(),viewport.width);
 // Single-day settings persist without any task transaction.
 const pendingBeforePrefs=await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount);
 await daily.getByRole('button',{name:'工作时段',exact:true}).click();
 const hours=p.getByRole('dialog',{name:'工作时段与模板',exact:true});
 await hours.getByRole('textbox',{name:'工作开始时间',exact:true}).fill('08:30');
 await hours.getByRole('textbox',{name:'工作结束时间',exact:true}).fill('17:30');
 // The error uses the reserved header slot instead of moving the controls.
 const hoursField=hours.locator('.field-stable').filter({has:p.locator('input[aria-label="工作结束时间"]')});
 const endTime=hours.getByRole('textbox',{name:'工作结束时间',exact:true});
 const fieldGeometry=el=>{const r=el.getBoundingClientRect(),input=el.querySelector('input').getBoundingClientRect();return {height:r.height,inputTop:input.top-r.top}};
 const endBefore=await hoursField.evaluate(fieldGeometry);
 await endTime.fill('07:30');
 assert.equal(await endTime.getAttribute('aria-invalid'),'true');
 const endDescription=await endTime.getAttribute('aria-describedby');
 assert.ok(endDescription);
 assert.equal(await hoursField.locator('.field-stable-message .field-feedback').getAttribute('id'),endDescription);
 assert.equal(await hours.getByRole('button',{name:'保存工作时段',exact:true}).isDisabled(),true);
 const endAfter=await hoursField.evaluate(fieldGeometry);
 assert.ok(Math.abs(endBefore.height-endAfter.height)<1&&Math.abs(endBefore.inputTop-endAfter.inputTop)<1);
 await endTime.fill('17:30');assert.equal(await endTime.getAttribute('aria-invalid'),null);

 await hours.getByRole('textbox',{name:'时段模板名称',exact:true}).fill('Fixture hours');
 await hours.getByRole('button',{name:'保存当前时段为模板',exact:true}).click();
 await hours.getByRole('button',{name:'应用 Fixture hours',exact:true}).waitFor();
 await hours.getByRole('button',{name:'保存工作时段',exact:true}).click();await hours.waitFor({state:'hidden'});
 await daily.getByRole('button',{name:'工作时段',exact:true}).click();
 assert.equal(await hours.getByRole('textbox',{name:'工作开始时间',exact:true}).inputValue(),'08:30');
 assert.equal(await hours.getByRole('textbox',{name:'工作结束时间',exact:true}).inputValue(),'17:30');
 // The shared time primitive must be inert during the retained exit.
 await p.emulateMedia({reducedMotion:'no-preference'});
 await p.addStyleTag({content:'.dialog.professional-form-dialog[data-state=closed]{animation-duration:450ms!important}'});
 await hours.getByRole('button',{name:'取消',exact:true}).click();
 const exitingHours=p.locator('.dialog.professional-form-dialog[data-state=closed]').filter({has:p.locator('input[aria-label="工作开始时间"]')});
 await exitingHours.waitFor({state:'attached'});
 assert.equal(await exitingHours.locator('input[aria-label="工作开始时间"]').isDisabled(),true);
 assert.equal(await exitingHours.locator('button[aria-label="工作开始时间选择器"]').isDisabled(),true);
 assert.equal(await exitingHours.locator('input[aria-label="工作开始时间"]').inputValue(),'08:30');
 await exitingHours.waitFor({state:'detached'});
 await p.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),pendingBeforePrefs);
 // Restore the original fixture's session display controls.
 await daily.getByRole('combobox',{name:'时间轴密度',exact:true}).click();await p.getByRole('option',{name:'标准',exact:true}).click();
 await daily.getByRole('button',{name:'显示全天',exact:true}).click();
 await daily.getByRole('button',{name:'仅工作时段',exact:true}).waitFor();
 await geometry('planner-preferences');

 await open('智能清单','管理智能清单');const smart=p.getByRole('region',{name:'智能清单',exact:true});
 await smart.getByRole('heading',{name:'暂无智能清单',exact:true}).waitFor();
 if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
 await p.locator('.sidebar').getByRole('button',{name:'新建智能清单',exact:true}).click();const create=p.getByRole('dialog',{name:'新建智能清单',exact:true});
 await create.getByLabel('智能清单名称').fill('Fixture smart');await create.getByLabel('智能关键词').fill('整理今天');
 p.once('dialog',d=>d.dismiss());await create.getByRole('button',{name:'关闭',exact:true}).click();assert.equal(await create.getByLabel('智能清单名称').inputValue(),'Fixture smart');
 await create.getByRole('button',{name:'保存智能清单',exact:true}).click();await create.waitFor({state:'hidden'});
 const card=smart.locator('.v3-smart-card').filter({hasText:'Fixture smart'});await card.waitFor();await geometry('smart');
 const smartGeometry=await card.evaluate(el=>{const icon=el.querySelector('.v3-smart-card-icon'),glyph=icon.querySelector('svg'),main=el.querySelector('.v3-smart-card-main'),actions=el.querySelector('.v3-card-actions'),r=icon.getBoundingClientRect(),g=glyph.getBoundingClientRect(),m=main.getBoundingClientRect(),a=actions.getBoundingClientRect(),c=el.getBoundingClientRect(),s=getComputedStyle(el);return {size:r.width,glyph:g.width,iconCenter:Math.abs(r.x+r.width/2-g.x-g.width/2),verticalCenter:Math.abs(r.y+r.height/2-g.y-g.height/2),mainGap:m.x-r.right,actionGap:a.x-m.right,padding:parseFloat(s.paddingLeft),left:r.x-c.x-parseFloat(s.borderLeftWidth),right:c.right-a.right-parseFloat(s.borderRightWidth),touch:[...actions.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height)}});
 assert.ok(Math.abs(smartGeometry.glyph/smartGeometry.size-.5)<.01&&smartGeometry.iconCenter<.5&&smartGeometry.verticalCenter<.5,JSON.stringify(smartGeometry));assert.ok(smartGeometry.mainGap>=8&&smartGeometry.actionGap>=8&&Math.abs(smartGeometry.left-smartGeometry.padding)<.5&&Math.abs(smartGeometry.right-smartGeometry.padding)<.5,JSON.stringify(smartGeometry));if(viewport.width<860)assert.ok(smartGeometry.touch.every(h=>h>=44));

 // Real long title and keyword, then restore through the existing edit flow.
 const longName='LongName'.repeat(25),longKeyword='LongWord'.repeat(25);
 await card.getByRole('button',{name:'编辑 Fixture smart',exact:true}).click();
 const longEdit=p.getByRole('dialog',{name:'编辑智能清单',exact:true});
 await longEdit.getByLabel('智能清单名称').fill(longName);await longEdit.getByLabel('智能关键词').fill(longKeyword);
 await longEdit.getByRole('button',{name:'保存智能清单',exact:true}).click();await longEdit.waitFor({state:'hidden'});
 const longCard=smart.locator('.v3-smart-card').filter({hasText:longName});await longCard.waitFor();
 await geometry('smart-long');assert.ok(await longCard.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('.v3-smart-card-main').scrollWidth<=el.querySelector('.v3-smart-card-main').clientWidth+1));
 await longCard.getByRole('button',{name:'编辑 '+longName,exact:true}).click();
 await longEdit.getByLabel('智能清单名称').fill('Fixture smart');await longEdit.getByLabel('智能关键词').fill('整理今天');
 await longEdit.getByRole('button',{name:'保存智能清单',exact:true}).click();await longEdit.waitFor({state:'hidden'});await card.waitFor();
 await card.getByRole('button',{name:'编辑 Fixture smart',exact:true}).click();const edit=p.getByRole('dialog',{name:'编辑智能清单',exact:true});await edit.getByLabel('智能清单名称').fill('Updated smart');await edit.getByRole('button',{name:'保存智能清单',exact:true}).click();await edit.waitFor({state:'hidden'});
 const updated=smart.locator('.v3-smart-card').filter({hasText:'Updated smart'});await updated.waitFor();
 // A failed read must preserve the previous card and disable its writes.
 await p.evaluate(async()=>{const app=window.fixture.app;window.smartOriginal=app.smartLists;app.smartLists=async()=>{throw Error('fixture smart read failure')};const list=(await app.listCatalog('list'))[0];await app.execute({type:'task.create',id:crypto.randomUUID(),listId:list.id,title:'Refresh secondary',notes:'',priority:0})});
 await smart.getByRole('alert').filter({hasText:'fixture smart read failure'}).waitFor();assert.equal(await updated.getByRole('button',{name:'编辑 Updated smart',exact:true}).isDisabled(),true);assert.equal(await updated.count(),1);
 await p.evaluate(()=>window.fixture.app.smartLists=window.smartOriginal);await smart.getByRole('button',{name:'重新读取',exact:true}).click();await p.waitForFunction(()=>!document.querySelector('.v3-smart-card button[aria-label^="编辑"]').disabled);
 await updated.getByRole('button',{name:'智能清单操作 Updated smart',exact:true}).click();await p.getByRole('menuitem',{name:'归档 Updated smart',exact:true}).click();await updated.getByText('已归档',{exact:true}).waitFor();
 await updated.getByRole('button',{name:'智能清单操作 Updated smart',exact:true}).click();await p.getByRole('menuitem',{name:'恢复 Updated smart',exact:true}).click();await updated.getByRole('button',{name:'Updated smart',exact:true}).click();await p.getByRole('heading',{name:'Updated smart',exact:true}).waitFor();await p.locator('.task-body').filter({hasText:'整理今天的任务'}).waitFor();
 await open('业务模块','习惯');const habit=p.getByRole('region',{name:'习惯',exact:true});await habit.locator('.habit-row').first().waitFor();
 const habitFilter=habit.getByRole('combobox',{name:'习惯状态筛选',exact:true});
 await habitFilter.click();await p.getByRole('option',{name:'已暂停',exact:true}).click();
 await habit.getByRole('heading',{name:'本页暂无匹配习惯',exact:true}).waitFor();assert.equal(await habit.locator('.habit-row').count(),0);
 await habitFilter.click();await p.getByRole('option',{name:'进行中',exact:true}).click();
 await habit.locator('.habit-row').first().waitFor();assert.equal(await habit.getByRole('heading',{name:'本页暂无匹配习惯',exact:true}).count(),0);await geometry('habit');
 // Original quick-add: a real binary habit, not a local-only UI card.
 const quickHabit=habit.getByRole('textbox',{name:'习惯名称',exact:true});
 await quickHabit.fill('Quick habit fixture');await quickHabit.press('Enter');
 await habit.locator('.habit-row').filter({hasText:'Quick habit fixture'}).waitFor();
 await waitForState(p,async()=>{const rows=await window.fixture.app.listCatalog('habit');return rows.some(h=>h.name==='Quick habit fixture'&&h.mode==='binary'&&h.target===1)});
 assert.equal(await quickHabit.inputValue(),'');
 // Hold the first month request: missing data is unknown, never an empty record.
 await p.evaluate(()=>{const app=window.fixture.app,original=app.habitMonth;let release;const gate=new Promise(resolve=>release=resolve);app.habitMonth=async(...args)=>{await gate;return original(...args)};window.fixture.releaseHabitMonth=()=>{app.habitMonth=original;release()}});
 const quickCard=habit.locator('.habit-row').filter({hasText:'Quick habit fixture'});
 await quickCard.getByRole('button',{name:'月度记录',exact:true}).click();
 const monthDialog=p.getByRole('dialog',{name:'Quick habit fixture · 月度记录',exact:true}),monthGrid=monthDialog.getByLabel('月度打卡日历',{exact:true});
 await monthGrid.locator('button[data-level="unknown"]').first().waitFor();
 assert.equal(await monthGrid.getAttribute('aria-busy'),'true');
 assert.equal(await monthGrid.locator('button:not(:disabled)').count(),0);
 const unknownBounds=await monthGrid.boundingBox();
 await p.evaluate(()=>window.fixture.releaseHabitMonth());
 await monthGrid.locator('button[data-level="empty"]').first().waitFor();
 const knownBounds=await monthGrid.boundingBox();
 assert.ok(unknownBounds&&knownBounds&&Math.abs(unknownBounds.height-knownBounds.height)<1);
 assert.equal(await monthGrid.getAttribute('aria-busy'),null);
 await monthDialog.getByRole('button',{name:'关闭记录',exact:true}).click();await monthDialog.waitFor({state:'hidden'});
 // Reject future recording dates in both the inline input and calendar picker.
 const habitDate=habit.getByRole('textbox',{name:'打卡日期',exact:true}),currentDay=await habitDate.inputValue();
 const future=new Date(currentDay+'T00:00:00Z');future.setUTCDate(future.getUTCDate()+1);const futureDay=future.toISOString().slice(0,10);
 await habitDate.fill(futureDay);assert.equal(await habitDate.inputValue(),currentDay);
 await habit.getByRole('button',{name:'打卡日历选择器',exact:true}).click();
 const habitPicker=p.locator('.date-popover[aria-label="打卡日历选择器选择器"]');
 await habitPicker.getByRole('textbox',{name:'打卡日历选择器直接输入',exact:true}).fill(futureDay);
 await habitPicker.getByRole('button',{name:'应用',exact:true}).click();
 await habitPicker.getByRole('alert').filter({hasText:'打卡日期不能晚于今天'}).waitFor();
 assert.equal(await habitDate.inputValue(),currentDay);await p.keyboard.press('Escape');await habitPicker.waitFor({state:'hidden'});
 // Persist a real rhythm and verify stale statistics stay visible on refresh and failure.
 await quickCard.getByText('习惯设置与历史',{exact:true}).click();
 await quickCard.getByRole('button',{name:'习惯周期',exact:true}).click();
 const rhythm=p.getByRole('dialog',{name:'Quick habit fixture · 习惯周期',exact:true});
 await rhythm.getByRole('button',{name:'保存周期',exact:true}).click();await rhythm.waitFor({state:'hidden'});
 await quickCard.getByRole('button',{name:'查看周期统计',exact:true}).click();
 const cycleStats=quickCard.getByText(/个计划日 · 连续达标/);await cycleStats.waitFor();
 const initialStats=await cycleStats.innerText();
 await p.evaluate(()=>{const app=window.fixture.app,original=app.habitStatistics;let release;const gate=new Promise(r=>release=r);window.habitProbe={entered:false,release,original};app.habitStatistics=async(...args)=>{window.habitProbe.entered=true;await gate;return original(...args)};});
 await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Habit stats refresh fixture'}));
 await p.waitForFunction(()=>window.habitProbe.entered);
 assert.equal(await cycleStats.innerText(),initialStats);await quickCard.getByText('正在更新周期统计…',{exact:true}).waitFor();
 await p.evaluate(()=>{window.fixture.app.habitStatistics=window.habitProbe.original;window.habitProbe.release()});
 await quickCard.getByText('正在更新周期统计…',{exact:true}).waitFor({state:'hidden'});
 await p.evaluate(()=>{const app=window.fixture.app,original=app.habitStatistics;let fail=true;app.habitStatistics=(...args)=>{if(fail){fail=false;return Promise.reject(Error('fixture habit statistics failure'))}return original(...args)};});
 await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'Habit stats retry fixture'}));
 await quickCard.getByRole('alert').filter({hasText:'fixture habit statistics failure'}).waitFor();
 assert.equal(await cycleStats.innerText(),initialStats);
 await quickCard.getByRole('button',{name:'重新读取周期统计',exact:true}).click();
 await quickCard.getByText(/fixture habit statistics failure/).waitFor({state:'hidden'});
 await quickCard.getByText('正在更新周期统计…',{exact:true}).waitFor({state:'hidden'});
 assert.equal(await cycleStats.innerText(),initialStats);
 // A correction can leave a manual entry larger than the daily total.
 const ledgerId=await p.evaluate(async day=>{const app=window.fixture.app,h=crypto.randomUUID(),c=crypto.randomUUID();await app.execute({type:'habit.create',id:h,name:'Ledger boundary fixture',mode:'quantity',target:20,unit:'分钟'});await app.execute({type:'habit.checkin',id:c,habitId:h,habitRevision:'1',day,amount:5});await app.execute({type:'habit.correct',id:c,baseRevision:'1',amount:2});return c},currentDay);
 const ledger=habit.locator('.habit-row').filter({hasText:'Ledger boundary fixture'});
 await ledger.getByText('2 / 20 分钟',{exact:true}).waitFor();
 await ledger.getByText(/当日逐笔记录/).click();
 const deleteManual=ledger.getByRole('button',{name:'删除单笔',exact:true}),editManual=ledger.getByRole('button',{name:'修改单笔',exact:true});
 assert.equal(await deleteManual.isDisabled(),true);
 await ledger.getByText('当前总量限制：此笔至少保留 3 分钟。',{exact:true}).waitFor();
 await editManual.click();
 const editLog=p.getByRole('dialog',{name:'Ledger boundary fixture · 修改单笔记录',exact:true}),editQty=editLog.getByRole('spinbutton',{name:'单笔新数量',exact:true}),saveLog=editLog.getByRole('button',{name:'保存单笔',exact:true});
 assert.equal(await saveLog.isDisabled(),true);
 await editQty.fill('2');assert.equal(await saveLog.isDisabled(),true);
 await editQty.fill('3');assert.equal(await saveLog.isEnabled(),true);
 await saveLog.click();await editLog.waitFor({state:'hidden'});
 await waitForState(p,async id=>(await window.fixture.app.find(id)).amount===0,ledgerId);
 const increment=ledger.getByRole('spinbutton',{name:'增加数量 Ledger boundary fixture',exact:true}),saveIncrement=ledger.getByRole('button',{name:'增加数量 Ledger boundary fixture',exact:true});
 await increment.fill('1000000001');assert.equal(await saveIncrement.isDisabled(),true);
 await increment.fill('1.5');assert.equal(await saveIncrement.isDisabled(),true);
 await increment.fill('2');assert.equal(await saveIncrement.isEnabled(),true);
 await saveIncrement.click();await waitForState(p,async id=>(await window.fixture.app.find(id)).amount===2,ledgerId);
 await ledger.getByText('更正当日总量',{exact:true}).click();
 const correction=ledger.getByRole('spinbutton',{name:'数量 Ledger boundary fixture',exact:true}),saveCorrection=ledger.getByRole('button',{name:'保存数量 Ledger boundary fixture',exact:true});
 await correction.fill('2.5');assert.equal(await saveCorrection.isDisabled(),true);
 await correction.fill('3');assert.equal(await saveCorrection.isEnabled(),true);
 await p.evaluate(async id=>{const app=window.fixture.app,r=await app.find(id);await app.execute({type:'habit.correct',id,baseRevision:r.revision,amount:1})},ledgerId);
 const reload=ledger.getByRole('button',{name:'载入数量 Ledger boundary fixture',exact:true});await reload.waitFor();
 assert.equal(await correction.inputValue(),'3');assert.equal(await saveCorrection.isDisabled(),true);
 p.once('dialog',d=>d.accept());await reload.click();assert.equal(await correction.inputValue(),'1');
 console.log('V3_HABIT_LEDGER_BOUNDARY_UI_OK',engine.name(),viewport.width);
 await open('业务模块','专注');const focus=p.getByRole('region',{name:'专注',exact:true});
 const sourceTask=focus.getByRole('button',{name:'查看关联任务 整理今天的任务',exact:true});
 await sourceTask.waitFor();await sourceTask.click();
 const sourceInspector=p.locator('.details');await sourceInspector.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
 assert.equal(await sourceInspector.getByRole('textbox',{name:'任务标题',exact:true}).inputValue(),'整理今天的任务');
 await sourceInspector.getByRole('button',{name:'关闭详情',exact:true}).click();await sourceInspector.waitFor({state:'hidden'});
 await focus.getByRole('heading',{name:/专注记录/}).waitFor();
 console.log('V3_FOCUS_SOURCE_NAVIGATION_OK',engine.name(),viewport.width);
 await focus.locator('.focus-card .shared-segment').getByText('番茄倒计时',{exact:true}).click();
 const cardFocus=focus.locator('.focus-card'),minutes=cardFocus.getByRole('spinbutton',{name:'专注目标分钟',exact:true}),startFocus=cardFocus.getByRole('button',{name:'开始专注',exact:true});
 await minutes.waitFor();assert.equal(await minutes.inputValue(),'25');
 const numberGeometry=await minutes.evaluate(input=>{const el=input.closest('.number-control'),s=getComputedStyle(el),step=el.querySelector('.number-step'),i=getComputedStyle(step);return {outer:parseFloat(s.borderTopLeftRadius),inset:parseFloat(s.paddingTop)+parseFloat(s.borderTopWidth),inner:parseFloat(i.borderTopLeftRadius)}});
 assert.ok(Math.abs(numberGeometry.inner-Math.max(0,numberGeometry.outer-numberGeometry.inset))<=.5,JSON.stringify(numberGeometry));

 assert.equal(await cardFocus.getByRole('button',{name:'25 分钟',exact:true}).getAttribute('aria-pressed'),'true');
 await cardFocus.getByRole('button',{name:'45 分钟',exact:true}).click();assert.equal(await minutes.inputValue(),'45');assert.equal(await cardFocus.getByRole('button',{name:'45 分钟',exact:true}).getAttribute('aria-pressed'),'true');
 await cardFocus.getByRole('button',{name:'专注目标分钟减少',exact:true}).click();assert.equal(await minutes.inputValue(),'44');
 await minutes.fill('');assert.equal(await startFocus.isDisabled(),true);await minutes.fill('1441');assert.equal(await startFocus.isDisabled(),true);
 await minutes.fill('35');assert.equal(await startFocus.isEnabled(),true);await geometry('focus');
 await startFocus.click();await cardFocus.getByRole('button',{name:'暂停专注',exact:true}).waitFor();
 const running=await p.evaluate(async day=>(await window.fixture.app.modulePage('focus',day)).running,initialDay);assert.equal(running.targetMinutes,35);
 await cardFocus.getByRole('button',{name:'暂停专注',exact:true}).click();await cardFocus.getByRole('button',{name:'恢复专注',exact:true}).waitFor();assert.equal(await cardFocus.getAttribute('data-running'),null);
 await cardFocus.getByRole('button',{name:'取消专注',exact:true}).click();await startFocus.waitFor();
 // Search a real pending task from the focus page, independently of the selected list.
 const binding=cardFocus.getByRole('combobox',{name:'绑定任务',exact:true});
 await binding.click();
 await p.getByRole('searchbox',{name:'搜索绑定任务',exact:true}).fill('制定本周计划');
 await p.getByRole('option',{name:'制定本周计划',exact:true}).click();
 await cardFocus.getByRole('button',{name:'开始任务专注',exact:true}).click();
 await cardFocus.getByRole('button',{name:'暂停专注',exact:true}).waitFor();
 assert.equal(await p.evaluate(async day=>{const app=window.fixture.app,r=(await app.modulePage('focus',day)).running;return (await app.find(r.taskId)).title},initialDay),'制定本周计划');
 await cardFocus.getByRole('button',{name:'取消专注',exact:true}).click();
 await cardFocus.getByRole('button',{name:'开始任务专注',exact:true}).waitFor();
 await binding.click();await p.getByRole('option',{name:'不绑定任务',exact:true}).click();
 await startFocus.waitFor();
 await focus.getByRole('button',{name:'周期设置',exact:true}).click();
 const cycleSettings=p.getByRole('dialog',{name:'专注周期设置',exact:true});
 await cycleSettings.waitFor();
 assert.equal(await cycleSettings.locator(':scope>.dialog-body').count(),1);
 assert.equal(await cycleSettings.locator(':scope>.dialog-actions').count(),1);
 assert.equal(await cycleSettings.evaluate(el=>getComputedStyle(el.querySelector('.dialog-body')).overflowY),'auto');

 await cycleSettings.getByRole('button',{name:'完成',exact:true}).click();await cycleSettings.waitFor({state:'hidden'});

 console.log('V3_SHARED_FOCUS_HABIT_CONTROLS_OK',engine.name(),viewport.width);
 await open('业务模块','重复规则');const series=p.getByRole('region',{name:'重复规则',exact:true});await series.getByRole('heading',{name:'暂无重复规则',exact:true}).waitFor();await series.getByRole('button',{name:'新建重复规则',exact:true}).click();
 const form=p.getByRole('dialog',{name:'新建重复规则',exact:true});await form.getByLabel('业务名称').fill('Fixture repeat');await form.getByRole('combobox',{name:'业务目标清单',exact:true}).click();await p.getByRole('option',{name:'工作项目',exact:true}).click();
 await form.getByRole('button',{name:'创建重复规则',exact:true}).click();await form.waitFor({state:'hidden'});
 const rule=series.getByRole('article').filter({hasText:'Fixture repeat'});await rule.waitFor();await geometry('series');await rule.getByRole('button',{name:'生成实例 Fixture repeat',exact:true}).click();
 await waitForState(p,async()=>{const app=window.fixture.app,list=(await app.listCatalog('list')).find(l=>l.name==='工作项目');return JSON.stringify(await app.listTasks(list.id)).includes('Fixture repeat')});
 const readSeries=()=>p.evaluate(async()=>{const a=window.fixture.app;const rule=(await a.listCatalog('series')).find(r=>r.title==='Fixture repeat');const rows=(await a.listTasks(rule.listId)).filter(t=>t.occurrence?.seriesId===rule.id);return {rule,rows}});
 const original=await readSeries();assert.equal(original.rows.length,1);
 const originalDay=original.rows[0].occurrence.day;
 const plus=days=>new Date(Date.parse(originalDay+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
 const dateInput=rule.getByLabel('实例日期 Fixture repeat');
 await dateInput.fill(plus(1));
 const skip=rule.getByRole('button',{name:'跳过本次 Fixture repeat',exact:true});
 p.once('dialog',d=>d.accept());await skip.click();
 await rule.getByText('该日期已排除；已生成实例保留',{exact:true}).waitFor();
 assert.equal(await rule.getByRole('button',{name:'生成实例 Fixture repeat',exact:true}).isDisabled(),true);
 assert.equal(await skip.isDisabled(),true);
 const skipped=await readSeries();assert.deepEqual(skipped.rows,original.rows);assert.ok(skipped.rule.options.excludedDays.includes(plus(1)));
 await dateInput.fill(plus(2));await rule.getByRole('button',{name:'生成实例 Fixture repeat',exact:true}).click();
 await waitForState(p,async day=>{const a=window.fixture.app,r=(await a.listCatalog('series')).find(r=>r.title==='Fixture repeat');return (await a.listTasks(r.listId)).some(t=>t.occurrence?.seriesId===r.id&&t.occurrence.day===day)},plus(2));
 const after=await readSeries();assert.equal(after.rows.length,2);assert.deepEqual(after.rows.find(t=>t.id===original.rows[0].id),original.rows[0]);
 const next=after.rows.find(t=>t.occurrence.day===plus(2));assert.equal(next.occurrence.ruleRevision,after.rule.revision);assert.equal(next.title,original.rule.title);
 await p.evaluate(async task=>{await window.fixture.app.execute({type:'task.patch',id:task.id,baseRevision:task.revision,patch:{title:'Only this instance',priority:0}})},original.rows[0]);
 await waitForState(p,async id=>(await window.fixture.app.find(id)).title==='Only this instance',original.rows[0].id);
 const edited=await readSeries();assert.deepEqual(edited.rule,after.rule);assert.deepEqual(edited.rows.find(t=>t.id===next.id),next);assert.deepEqual(edited.rows.find(t=>t.id===original.rows[0].id).occurrence,original.rows[0].occurrence);
 await geometry('series-skip');
 console.log('R703_SERIES_OK',engine.name(),viewport.width);
 await rule.getByRole('button',{name:'编辑规则 Fixture repeat',exact:true}).click();await rule.getByLabel('编辑规则标题').fill('Changed repeat');await rule.getByRole('button',{name:'保存重复规则',exact:true}).click();await series.getByRole('button',{name:'编辑规则 Changed repeat',exact:true}).waitFor();
 await open('业务模块','奖励');const reward=p.getByRole('region',{name:'奖励',exact:true});await reward.getByRole('button',{name:'新建奖励',exact:true}).click();const rewardForm=p.getByRole('dialog',{name:'新建奖励',exact:true});await rewardForm.getByLabel('业务名称').fill('Fixture reward');const rewardAmount=rewardForm.getByLabel('业务数量');
 const rewardField=rewardForm.locator('.field-stable').filter({has:p.getByLabel('业务数量')});
 const rewardBefore=await rewardField.evaluate(fieldGeometry);
 const beforeInvalidReward=await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount);
 await rewardAmount.fill('100000');
 assert.equal(await rewardAmount.getAttribute('aria-invalid'),'true');
 assert.equal(await rewardForm.getByRole('button',{name:'创建奖励',exact:true}).isDisabled(),true);
 assert.equal(await rewardField.locator('.field-stable-message .field-feedback').innerText(),'请输入 1 至 99999 的整数');
 const rewardAfter=await rewardField.evaluate(fieldGeometry);
 assert.ok(Math.abs(rewardBefore.height-rewardAfter.height)<1&&Math.abs(rewardBefore.inputTop-rewardAfter.inputTop)<1);
 assert.equal(await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),beforeInvalidReward);
 await rewardAmount.fill('10');assert.equal(await rewardAmount.getAttribute('aria-invalid'),null);
 await rewardForm.getByRole('button',{name:'创建奖励',exact:true}).click();await rewardForm.waitFor({state:'hidden'});await reward.getByRole('button',{name:'兑换 Fixture reward',exact:true}).waitFor();await geometry('reward');
 await open('历史记录','回收站');await p.getByRole('heading',{name:'回收站为空',exact:true}).waitFor();await geometry('trash');
 // Use a synthetic existing task, never production data, to exercise the
 // unchanged delete/restore contract and the new populated-state hint.
 await p.evaluate(async()=>{const app=window.fixture.app,list=(await app.listCatalog('list')).find(l=>l.name==='工作项目');const id=crypto.randomUUID();await app.execute({type:'task.create',id,listId:list.id,title:'Disposable trash fixture',notes:'',priority:0});const task=await app.find(id);await app.execute({type:'task.delete',id,baseRevision:task.revision})});
 const trashRow=p.locator('.task-row').filter({hasText:'Disposable trash fixture'});await trashRow.waitFor();await p.getByText('已删除的任务可以通过任务操作菜单恢复。当前为本页记录。',{exact:true}).waitFor();
 await trashRow.getByRole('button',{name:'任务操作 Disposable trash fixture',exact:true}).click();await p.getByRole('menuitem',{name:'恢复任务',exact:true}).click();await p.getByRole('heading',{name:'回收站为空',exact:true}).waitFor();
 await open('工作台工具','活动分析');const activity=p.getByRole('region',{name:'活动分析',exact:true});await activity.getByRole('heading',{name:'活动分析',exact:true}).waitFor();assert.equal(await activity.getByRole('button',{name:'检测本地连接',exact:true}).isDisabled(),true);await activity.getByRole('button',{name:'查看合成示例',exact:true}).click();await activity.getByRole('heading',{name:'软件排行',exact:true}).waitFor();await geometry('activity');
 console.log('V3_SECONDARY_WORKSPACES_OK',engine.name(),viewport.width);await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('展开流水后刷新当日总量，按住的更正入口保持位置且使用最新数量',async()=>{
 for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
  await localWorkspace(async(p,engine)=>{
   if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
   const side=p.locator('.sidebar');await revealMore(side);const group=side.getByRole('button',{name:'业务模块',exact:true});
   if(await group.getAttribute('aria-expanded')==='false')await group.click();
   await side.getByRole('button',{name:'习惯',exact:true}).click();
   const habits=p.getByRole('region',{name:'习惯',exact:true});
   const day=await habits.getByRole('textbox',{name:'打卡日期',exact:true}).inputValue();
   await p.evaluate(async day=>{
    const app=window.fixture.app,habitId=crypto.randomUUID(),id=crypto.randomUUID();
    await app.execute({type:'habit.create',id:habitId,name:'刷新中的记录',mode:'quantity',target:20,unit:'分钟'});
    await app.execute({type:'habit.checkin',id,habitId,habitRevision:'1',day,amount:5});
    const read=app.modulePage,state=window.ledgerRead={id};
    const gate=new Promise(resolve=>state.resume=resolve);
    app.modulePage=async(...args)=>{
     const page=await read(...args);
     if(args[0]==='habit'&&page.checkins.some(c=>c.id===id&&c.amount===7)){
      state.paused=true;
      await gate;
     }
     return page;
    };
   },day);
   const row=habits.locator('.habit-row').filter({hasText:'刷新中的记录'});
   const history=row.getByText(/当日逐笔记录/),entries=row.getByText('手动记录',{exact:true});
   await row.getByText('5 / 20 分钟',{exact:true}).waitFor();
   assert.equal(await entries.count(),0);
   await history.click();await entries.waitFor();
   await row.getByRole('spinbutton',{name:'增加数量 刷新中的记录',exact:true}).fill('2');
   await row.getByRole('button',{name:'增加数量 刷新中的记录',exact:true}).click();
   await p.waitForFunction(()=>window.ledgerRead.paused);
   const toggle=row.getByText('更正当日总量',{exact:true});
   await toggle.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
   const before=await toggle.boundingBox();
   await p.mouse.move(before.x+before.width/2,before.y+before.height/2);
   await p.mouse.down();
   await p.evaluate(()=>window.ledgerRead.resume());
   await row.getByText('当日逐笔记录 · 2 项',{exact:true}).waitFor();
   await entries.nth(1).waitFor();
   const after=await toggle.boundingBox();
   await p.mouse.up();
   assert.ok(Math.abs(after.y-before.y)<=1,JSON.stringify({engine,viewport,before,after}));
   const field=row.getByRole('spinbutton',{name:'数量 刷新中的记录',exact:true});
   await field.waitFor();
   assert.equal(await field.inputValue(),'7');
   await history.click();await entries.first().waitFor({state:'detached'});
   // A pending correction still belongs to its original revision.
   await field.fill('9');
   await p.evaluate(async()=>{
    const {id}=window.ledgerRead,app=window.fixture.app,current=await app.find(id);
    await app.execute({type:'habit.correct',id,baseRevision:current.revision,amount:6});
   });
   const reload=row.getByRole('button',{name:'载入数量 刷新中的记录',exact:true});
   await reload.waitFor();
   assert.equal(await field.inputValue(),'9');
   assert.equal(await field.isDisabled(),true);
   p.once('dialog',d=>d.accept());
   await reload.click();
   assert.equal(await field.inputValue(),'6');
   assert.equal(await field.isEnabled(),true);
  },{viewport});
 }
});
