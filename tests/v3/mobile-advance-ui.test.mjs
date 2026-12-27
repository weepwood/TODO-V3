import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile&phone-repeat',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const sheet=p=>p.getByRole('dialog',{name:'完成重复任务'});
const field=p=>sheet(p).getByLabel('完成日期',{exact:true});
const title='复习本周笔记';
const complete=(p,name=title)=>button(p,'完成「'+name+'」');
const confirm=p=>button(sheet(p),'确认完成');
const key=n=>'40000000-0000-4000-8000-'+String(2610+n).padStart(12,'0');
const dayAfter=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+86400000*n).toISOString().slice(0,10);

test('完成后重复可先预览再取消，改日后一次生成下个任务，丢失回执也不重复推进',()=>localWorkspace(async p=>{
 const today=await p.locator('.phone-current-day time').getAttribute('datetime');
 await complete(p).tap();await field(p).waitFor();
 assert.equal(await field(p).inputValue(),today);
 await sheet(p).getByText(dayAfter(today,3),{exact:true}).waitFor();
 await button(sheet(p),'取消').tap();await sheet(p).waitFor({state:'hidden'});
 assert.equal(await p.evaluate(id=>window.fixture.app.find(id).then(t=>t.status),key(0)),'pending');
 await complete(p).tap();await field(p).fill('');
 assert.ok(await confirm(p).isDisabled());
 await sheet(p).getByRole('alert').filter({hasText:'有效'}).waitFor();
 await field(p).fill(dayAfter(today,-1));await sheet(p).getByText(dayAfter(today,2),{exact:true}).waitFor();
 await p.evaluate(()=>{
  const {app}=window.fixture,save=app.executeFromView;
  window.advanced=[];
  app.executeFromView=async(...args)=>{
   window.advanced.push(args[0]);await save(...args);throw Error('missing acknowledgement');
  };
 });
 await confirm(p).evaluate(el=>{el.click();el.click()});
 await sheet(p).waitFor({state:'hidden'});
 await complete(p).waitFor({state:'hidden'});
 assert.equal(await button(p,'撤销完成').count(),0);
 const commands=await p.evaluate(()=>window.advanced);
 assert.equal(commands.length,1);assert.equal(commands[0].completedOn,dayAfter(today,-1));
 const rows=await p.evaluate(async id=>{
  const {app}=window.fixture,task=await app.find(id);
  return (await app.listTasks(task.listId)).filter(t=>t.occurrence?.seriesId===task.occurrence.seriesId);
 },key(0));
 assert.equal(rows.length,2);
 const next=rows.find(t=>t.id===commands[0].nextId);
 assert.equal(next.occurrence.previousId,key(0));assert.equal(next.occurrence.day,dayAfter(today,2));assert.equal(next.status,'pending');
 assert.equal(rows.find(t=>t.id===key(0)).status,'completed');
 await button(p,'清单').tap();await button(p,'已完成').tap();
 const history=button(p,'已完成重复任务「'+title+'」');
 await history.waitFor();assert.ok(await history.isDisabled());
 await button(p,'查看「'+title+'」').tap();await p.getByLabel('任务备注').waitFor();
},{...phone,viewport:{width:320,height:568}}));

test('重复规则到期或已归档时只完成当前任务，不创建后续任务',()=>localWorkspace(async p=>{
 for(const [index,name] of [[1,'整理月底账单'],[2,'结束阅读计划']]){
  await complete(p,name).tap();await sheet(p).getByText('本次完成后不再生成任务',{exact:true}).waitFor();
  if(index===2)await sheet(p).getByText('规则已归档',{exact:true}).waitFor();
  await confirm(p).tap();await sheet(p).waitFor({state:'hidden'});
  const result=await p.evaluate(async id=>{
   const {app}=window.fixture,task=await app.find(id),rows=await app.listTasks(task.listId);
   return [task.status,rows.filter(t=>t.occurrence?.previousId===task.id).length];
  },key(index));
  assert.deepEqual(result,['completed',0]);
 }
},phone));

test('完成前验证版本，重试保留选择，未确认的任务不能绕过原有写入限制',()=>localWorkspace(async p=>{
 const today=await p.locator('.phone-current-day time').getAttribute('datetime');
 await complete(p).tap();await field(p).fill(dayAfter(today,-1));
 await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'另一处修改'}));
 await confirm(p).tap();
 await sheet(p).getByRole('alert').filter({hasText:'已变化'}).waitFor();
 assert.ok(await confirm(p).isDisabled());
 await button(sheet(p),'重新读取').tap();await field(p).waitFor();
 assert.equal(await field(p).inputValue(),dayAfter(today,-1));
 await confirm(p).tap();await sheet(p).waitFor({state:'hidden'});
 const pending='整理月底账单';
 await p.evaluate(async id=>{
  const {app}=window.fixture,task=await app.find(id);
  await app.execute({type:'task.edit',id,baseRevision:task.revision,patch:{notes:'等待确认'}});
 },key(1));
 await complete(p,pending).tap();await confirm(p).tap();
 await sheet(p).getByRole('alert').filter({hasText:'待确认'}).waitFor();
 assert.ok(await confirm(p).isDisabled());
 assert.equal(await p.evaluate(id=>window.fixture.app.find(id).then(t=>t.status),key(1)),'pending');
 await button(sheet(p),'取消').tap();
},phone));

test('跨过日界线时不静默更改完成日期，缺少后续任务不能误报成功',()=>localWorkspace(async p=>{
 const today=await p.locator('.phone-current-day time').getAttribute('datetime');
 await complete(p).tap();await field(p).waitFor();
 await p.clock.setFixedTime(new Date(dayAfter(today,1)+'T10:00:00+08:00'));
 await confirm(p).tap();
 await sheet(p).getByRole('alert').filter({hasText:'完成日期已变化'}).waitFor();
 assert.equal(await field(p).inputValue(),today);
 await button(sheet(p),'重新读取').tap();
 await sheet(p).getByRole('alert').waitFor({state:'hidden'});
 await field(p).waitFor();
 assert.equal(await field(p).inputValue(),dayAfter(today,1));
 await p.evaluate(()=>{
  const {app}=window.fixture,save=app.executeFromView,find=app.find;
  app.executeFromView=async(...args)=>{
   await save(...args);
   app.find=async id=>id===args[0].nextId?null:find(id);
   throw Error('missing acknowledgement');
  };
 });
 await confirm(p).tap();
 await sheet(p).getByRole('alert').filter({hasText:'尚未确认完成结果'}).waitFor();
 assert.ok(await confirm(p).isDisabled());
 await button(sheet(p),'重新读取').tap();
 await sheet(p).getByRole('alert').filter({hasText:'任务已变化'}).waitFor();
 assert.ok(await confirm(p).isDisabled());
},phone));
