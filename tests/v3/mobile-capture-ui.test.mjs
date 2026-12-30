import assert from 'node:assert/strict';
import test from 'node:test';
import {manyLists} from './fixtures/many-lists.mjs';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>p.getByLabel(name,{exact:true});
const settled=p=>p.locator('.phone-app main[aria-busy="false"]').waitFor();
const hideDialog=p=>p.locator('dialog[open]').waitFor({state:'hidden'});
const listButton=p=>button(p,'选择所在清单');
const openPicker=async p=>{
 await listButton(p).tap();await field(p,'搜索清单').waitFor();
};

test('手机键盘快速添加后进入详情，关闭后回到原添加按钮',()=>localWorkspace(async p=>{
 const add=button(p,'添加任务');
 await settled(p);await add.focus();await add.press('Enter');
 await p.waitForFunction(()=>document.activeElement?.ariaLabel==='任务名称');
 const input=field(p,'任务名称'),title='键盘快速添加测试';
 await input.fill(title);
 await input.press('Enter');
 const detail=p.getByRole('dialog',{name:'任务详情'});
 await field(detail,'任务标题').waitFor();await settled(p);
 assert.equal(await field(detail,'任务标题').inputValue(),title);
 await p.waitForFunction(()=>document.activeElement===document.querySelector('.phone-detail [data-initial-focus]'));
 await p.keyboard.press('Escape');await hideDialog(p);
 await p.waitForFunction(()=>document.activeElement===document.querySelector('.phone-add'));
 assert.equal(await button(p,'查看「'+title+'」').count(),1);
},phone));

test('手机录入选择百份以外的清单，返回不丢名称、手动日期和优先级',()=>localWorkspace(async p=>{
 const dest=await manyLists(p);await settled(p);
 await button(p,'添加任务').tap();
 const name='安排下一次产品设计讨论，整理一份供团队预览的移动端原型';
 const input=field(p,'任务名称');
 await input.fill(name);
 await field(p,'计划日期').selectOption('tomorrow');await field(p,'优先级').selectOption('2');
 const check=async()=>{
  assert.equal(await input.inputValue(),name);
  assert.equal(await field(p,'计划日期').inputValue(),'tomorrow');
  assert.equal(await field(p,'优先级').inputValue(),'2');
  assert.ok(await input.evaluate(el=>el.clientHeight>=el.scrollHeight-1));
  assert.ok(await p.locator('.phone-compose').evaluate(el=>el.scrollWidth<=el.clientWidth));
 };
 await check();await openPicker(p);
 await field(p,'搜索清单').fill('个人学习');
 await p.goBack();await check();
 assert.equal((await listButton(p).textContent()).trim(),'收集箱');
 await openPicker(p);await field(p,'搜索清单').fill('ａｂＣ');await button(p,dest.name).tap();
 await check();
 assert.equal((await listButton(p).textContent()).trim(),dest.name);
 await button(p,'确认添加').tap();await field(p,'任务标题').waitFor();
 await button(p,'移动任务').getByText(dest.name).waitFor();
 const saved=await p.evaluate(id=>window.fixture.app.listTasks(id),dest.id);
 assert.equal(saved.length,1);assert.equal(saved[0].title,name);assert.equal(saved[0].priority,2);
 assert.equal(saved[0].start.kind,'date');
 await button(p,'返回').tap();await hideDialog(p);
 await button(p,'清单').tap();await button(p,'下一页清单').tap();
 await button(p,dest.name).waitFor();await settled(p);
 await button(p,'添加任务').tap();await openPicker(p);
 await button(p,'工作项目').tap();await listButton(p).getByText('工作项目').waitFor();
 await button(p,'取消').tap();await hideDialog(p);
},{...phone,viewport:{width:320,height:568}}));

test('手机录入清单读取失败可重试，返回编辑器保留原文，只在真正离开草稿时询问',()=>localWorkspace(async p=>{
 const dest=await manyLists(p);await settled(p);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.listCatalog;
  window.pagesRead=[];
  app.listCatalog=async(...args)=>{
   window.pagesRead.push(args[0]);
   if(window.pagesRead.length===2)throw Error('simulated page two failure');
   return read(...args);
  };
 });
 await button(p,'添加任务').tap();
 const input=field(p,'任务名称'),title='明天三点讨论方案 !3';
 await input.fill(title);await button(p,'保留原文').tap();
 await listButton(p).tap();
 await p.getByRole('alert').filter({hasText:'读取清单失败'}).waitFor();
 assert.equal(await button(p,'工作项目').count(),0);
 await button(p,'重新读取').tap();await field(p,'搜索清单').fill('ABC');
 await button(p,dest.name).waitFor();
 assert.deepEqual(await p.evaluate(()=>window.pagesRead),['list','list','list','list']);
 const prompt=p.waitForEvent('dialog');
 await p.evaluate(()=>history.go(-2));
 const ask=await prompt;assert.match(ask.message(),/放弃/);await ask.dismiss();
 await button(p,dest.name).waitFor();
 await button(p,'返回').tap();await input.waitFor();
 assert.equal(await input.inputValue(),title);
 await button(p,'恢复识别').waitFor();
 p.once('dialog',d=>d.accept());await button(p,'取消').tap();await hideDialog(p);
},phone));

test('手机快速添加遇到另一个窗口先写入时允许重新核对，未提交的请求不锁住输入',()=>localWorkspace(async p=>{
 await button(p,'添加任务').tap();const name=field(p,'任务名称');
 await name.fill('初稿');
 await p.evaluate(()=>{
  const {app}=window.fixture,write=app.capture;
  let first=true;
  app.capture=async(...args)=>{
   if(first){
    first=false;await app.execute({type:'list.create',id:crypto.randomUUID(),name:'新清单'});
   }
   return write(...args);
  };
 });
 await button(p,'确认添加').tap();
 await p.getByRole('alert').filter({hasText:'核对清单'}).waitFor();
 assert.equal(await name.inputValue(),'初稿');assert.ok(await name.isEnabled());
 await name.fill('确认后的标题');await settled(p);await button(p,'确认添加').tap();
 await field(p,'任务标题').waitFor();
 assert.equal(await field(p,'任务标题').inputValue(),'确认后的标题');
 const names=await p.evaluate(async()=>(await window.fixture.app.taskWorkspace(null)).page.rows.map(r=>r.title));
 assert.equal(names.filter(t=>t==='确认后的标题').length,1);
 assert.equal(names.includes('初稿'),false);
},phone));

test('手机录入丢失回执后重试遇到终态冲突，保留原文并提示查看冲突记录',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const {app}=window.fixture,write=app.capture;
  const attempts=[],checks=[];
  window.captureTrace={attempts,checks};
  app.capture=async(...args)=>{
   attempts.push(args[1]);
   const operation=await write(...args);
   if(attempts.length===1)throw Error('lost acknowledgement');
   return operation;
  };
  app.captureStatus=async id=>{
   checks.push(id);
   return {phase:'conflict',receipt:null};
  };
 });
 await button(p,'添加任务').tap();
 const name=field(p,'任务名称'),raw='明天下午三点核对草稿 !3';
 await name.fill(raw);await button(p,'确认添加').tap();
 await p.getByText(/还没有确认添加结果/).waitFor();
 await button(p,'重试添加').tap();
 const conflict=p.getByRole('alert').filter({hasText:'冲突记录'});
 await conflict.or(field(p,'任务标题')).first().waitFor();
 assert.ok(await conflict.isVisible(),'冲突不能按保存成功打开任务详情');
 assert.equal(await name.inputValue(),raw);
 assert.equal(await field(p,'任务标题').count(),0);
 assert.ok(await button(p,'添加冲突').isDisabled());
 const {attempts,checks}=await p.evaluate(()=>window.captureTrace);
 assert.deepEqual(attempts,[attempts[0],attempts[0]]);
 assert.deepEqual(checks,[attempts[0]]);
 const prompt=p.waitForEvent('dialog'),cancel=button(p,'取消').tap();
 const ask=await prompt;assert.match(ask.message(),/放弃/);await ask.dismiss();await cancel;
 assert.equal(await name.inputValue(),raw);
},phone));

test('手机录入支持自选闰日，单独的时刻可以改期，清空日期不能意外保存',()=>localWorkspace(async p=>{
 const dest=await manyLists(p);await settled(p);
 await button(p,'添加任务').tap();
 const input=field(p,'任务名称'),plan=field(p,'计划日期'),custom=field(p,'指定日期');
 await input.fill('09:30 复核月报');
 assert.equal(await plan.isEnabled(),true);assert.equal(await plan.inputValue(),'today');
 await plan.selectOption('custom');await custom.fill('2028-02-29');
 await p.getByText(/复核月报 · 2028-02-29 · 09:30/).waitFor();
 await custom.fill('');
 assert.ok(await button(p,'确认添加').isDisabled());
 await p.getByRole('alert').filter({hasText:'指定有效日期'}).waitFor();
 await p.getByText('请选择日期后核对识别结果').waitFor();
 await input.press('Enter');assert.equal(await input.inputValue(),'09:30 复核月报');
 await custom.fill('2028-02-29');
 await openPicker(p);await field(p,'搜索清单').fill('abc');await button(p,dest.name).tap();
 await input.waitFor();assert.equal(await custom.inputValue(),'2028-02-29');
 await input.fill('明天下午三点复核月报');
 assert.ok(await plan.isDisabled());assert.equal(await plan.inputValue(),'parsed');assert.equal(await custom.count(),0);
 await button(p,'保留原文').tap();assert.equal(await custom.inputValue(),'2028-02-29');
 await input.fill('09:30 复核月报');
 await button(p,'确认添加').tap();await field(p,'任务标题').waitFor();
 await button(p,'调整计划开始').tap();
 assert.equal(await field(p,'计划日期').inputValue(),'2028-02-29');
 assert.equal(await field(p,'计划时间').inputValue(),'09:30');
 const rows=await p.evaluate(id=>window.fixture.app.listTasks(id),dest.id);
 assert.deepEqual(rows.map(r=>r.title),['复核月报']);
},{...phone,viewport:{width:320,height:568}}));

test('手机从筛选结果录入时沿用清单、标签和优先级，标签可在提交前取消',()=>localWorkspace(async p=>{
 await button(p,'搜索待办').tap();await field(p,'搜索待办').waitFor();
 await field(p,'按优先级筛选').selectOption('3');await settled(p);
 await button(p,'筛选清单和标签').tap();
 const panel=p.getByRole('dialog',{name:'筛选任务'});
 await button(panel,'工作项目').tap();await button(panel,'标签').tap();await button(panel,'开发').tap();
 await button(panel,'应用').tap();await hideDialog(p);await p.getByText('没有匹配的任务').waitFor();
 for(const tagged of [true,false]){
  await button(p,'添加任务').tap();
  const form=p.getByRole('dialog',{name:'添加任务'});
  const toggle=button(form,'同时添加标签 开发');
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.equal(await field(form,'所在清单').locator('option:checked').textContent(),'工作项目');
  assert.equal(await field(form,'优先级').inputValue(),'3');
  if(!tagged)await toggle.tap();
  const name=tagged?'联调归档':'安排演练';
  await field(form,'任务名称').fill(name);
  await field(form,'计划日期').selectOption('custom');await field(form,'指定日期').fill('2027-03-12');
  await button(form,'确认添加').tap();
  const detail=p.getByRole('dialog',{name:'任务详情'});
  await field(detail,'任务标题').waitFor();
  assert.equal(await field(detail,'任务标题').inputValue(),name);
  assert.equal(await field(detail,'优先级').inputValue(),'3');
  await button(detail,'编辑标签').getByText(tagged?'开发':'添加标签',{exact:true}).waitFor();
  await button(detail,'返回').tap();await hideDialog(p);await settled(p);
  await button(p,'查看「联调归档」').waitFor();
  assert.equal(await p.locator('.phone-task').count(),1);
  assert.equal(await button(p,'查看「安排演练」').count(),0);
 }
},phone));
