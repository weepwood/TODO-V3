import test from 'node:test';
import assert from 'node:assert/strict';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const tap=(p,name)=>btn(p,name).tap();
const input=(p,name)=>p.getByLabel(name,{exact:true});
const open=async p=>{await tap(p,'查看「检查 V3 索引性能」');await tap(p,'管理提醒')};
const id='40000000-0000-4000-8000-000000000101';
const snapshot=p=>p.evaluate(id=>window.fixture.app.taskSchedule(id),id);
const toggle=(p,name)=>p.getByRole('switch',{name,exact:true});
const waitForMessage=(p,message)=>p.getByRole('status').filter({hasText:message}).waitFor();

test('手机固定提醒支持输入校验、返回保护、连点保存和回执丢失，编辑后保持停用',()=>localWorkspace(async p=>{
 await tap(p,'查看「检查 V3 索引性能」');
 const notes=input(p,'任务备注'),before=await notes.inputValue();
 await notes.fill('未保存');assert.ok(await btn(p,'管理提醒').isDisabled());await notes.fill(before);
 await tap(p,'管理提醒');await p.getByText('还没有提醒').waitFor();
 await tap(p,'添加提醒');await input(p,'提醒时间').fill('');
 assert.ok(await btn(p,'保存').isDisabled());
 await input(p,'提醒日期').fill('2028-02-29');await input(p,'提醒时间').fill('15:45');
 p.once('dialog',dialog=>dialog.dismiss());await tap(p,'取消');
 assert.equal(await input(p,'提醒时间').inputValue(),'15:45');
 await p.evaluate(()=>{
  const {app}=window.fixture,save=app.executeFromView;
  window.writes=[];app.executeFromView=async(...args)=>{
   window.writes.push(args[0]);await save(...args);throw Error('acknowledgement lost');
  };
 });
 await btn(p,'保存').evaluate(el=>{el.click();el.click()});
 await waitForMessage(p,'已添加提醒');
 assert.equal(await p.evaluate(()=>window.writes.length),1);
 const [row]=(await snapshot(p)).reminders;
 assert.deepEqual(row.when,{kind:'floating',dateTime:'2028-02-29T15:45'});
 const label='2028-02-29 15:45 提醒';
 await toggle(p,label).tap();await waitForMessage(p,'已停用提醒');
 assert.equal(await toggle(p,label).getAttribute('aria-checked'),'false');
 await tap(p,'编辑'+label);assert.ok(await btn(p,'保存').isDisabled());
 await input(p,'提醒时间').fill('18:00');await waitForMessage(p,'仍为停用');
 await tap(p,'保存');await waitForMessage(p,'已更新提醒');
 const [edited]=(await snapshot(p)).reminders;
 assert.equal(edited.id,row.id);assert.equal(edited.enabled,false);assert.equal(edited.when.dateTime,'2028-02-29T18:00');
 await toggle(p,'2028-02-29 18:00 提醒').tap();await waitForMessage(p,'已启用提醒');
 assert.equal((await snapshot(p)).reminders[0].enabled,true);
 await tap(p,'返回');await input(p,'任务备注').waitFor();
 assert.equal(await input(p,'任务备注').inputValue(),before);
},{...phone,viewport:{width:320,height:568}}));

test('手机相对提醒随任务改期，重读后保留选择，别处改过的提醒不被覆盖',()=>localWorkspace(async p=>{
 await open(p);await tap(p,'添加提醒');await tap(p,'跟随截止');
 await input(p,'提前分钟').fill('10081');assert.ok(await btn(p,'保存').isDisabled());
 await tap(p,'30 分钟');await waitForMessage(p,'请为任务设置截止时刻');
 await input(p,'提前分钟').fill('37');
 await p.evaluate(async id=>{
  const {app}=window.fixture,t=await app.find(id);
  await app.execute({type:'task.schedule',id,baseRevision:t.revision,start:t.start,
   deadline:{kind:'floating',dateTime:'2033-09-08T12:30'},durationMinutes:t.durationMinutes});
 },id);
 await tap(p,'保存');await p.getByRole('alert').filter({hasText:'已变化'}).waitFor();
 await tap(p,'重新读取');await waitForMessage(p,'2033-09-08 11:53');
 assert.equal(await input(p,'提前分钟').inputValue(),'37');
 await tap(p,'保存');await waitForMessage(p,'已添加提醒');
 const [row]=(await snapshot(p)).reminders;
 assert.deepEqual(row.when,{kind:'relative',anchor:'deadline',beforeMinutes:37});
 await tap(p,'编辑截止前 37 分钟提醒');await tap(p,'跟随开始');await tap(p,'准时');
 await p.evaluate(r=>window.fixture.app.execute({type:'reminder.edit',id:r.id,baseRevision:r.revision,when:r.when,enabled:false}),row);
 await tap(p,'保存');await tap(p,'重新读取');await p.getByRole('alert').filter({hasText:'已在其他地方修改'}).waitFor();
 assert.ok(await btn(p,'保存').isDisabled());
 p.once('dialog',dialog=>dialog.accept());await tap(p,'取消');
 await toggle(p,'截止前 37 分钟提醒').waitFor();
 assert.equal((await snapshot(p)).reminders[0].enabled,false);
},phone));

test('手机固定提醒不擅自解释夏令时跳过或重复的时刻',()=>localWorkspace(async p=>{
 await open(p);await tap(p,'添加提醒');
 for(const [date,time] of [['2028-03-12','02:30'],['2028-11-05','01:30']]){
  await input(p,'提醒日期').fill(date);await input(p,'提醒时间').fill(time);
  await p.getByRole('alert').filter({hasText:'对应两个时间'}).waitFor();assert.ok(await btn(p,'保存').isDisabled());
 }
 await input(p,'提醒时间').fill('03:01');assert.ok(await btn(p,'保存').isEnabled());
 p.once('dialog',dialog=>dialog.accept());await p.goBack();
 await p.getByText('还没有提醒').waitFor();assert.equal((await snapshot(p)).reminders.length,0);
},{...phone,timezoneId:'America/New_York'}));

test('第一次重新核对也失败后可查询已存规则，不能再次提交同一条提醒',()=>localWorkspace(async p=>{
 await open(p);await tap(p,'添加提醒');await tap(p,'跟随开始');
 await p.evaluate(()=>{
  const {app}=window.fixture,save=app.executeFromView,find=app.find;
  window.attempts=0;
  app.executeFromView=async(...args)=>{
   window.attempts++;await save(...args);let failures=2;
   app.find=async id=>{
    if(id===args[0].id&&failures-->0)throw Error('read temporarily unavailable');
    return find(id);
   };
   throw Error('lost');
  };
 });
 await tap(p,'保存');await p.getByRole('alert').filter({hasText:'无法确认'}).waitFor();
 await tap(p,'重新读取');await p.getByRole('alert').filter({hasText:'仍然无法核对'}).waitFor();
 assert.ok(await btn(p,'保存').isDisabled());
 await tap(p,'重新读取');await waitForMessage(p,'已添加提醒');
 assert.equal((await snapshot(p)).reminders.length,1);
 assert.equal(await p.evaluate(()=>window.attempts),1);
},phone));

test('分页提醒在其他页面写入后从第一页重新核对，绝对时间只切换启用状态',()=>localWorkspace(async p=>{
 await p.evaluate(async id=>{
  const {app}=window.fixture;
  for(let n=1;n<=51;n++)await app.execute({type:'reminder.create',
   id:'40000000-0000-4000-8000-'+String(9200+n).padStart(12,'0'),taskId:id,
   when:n===51?{kind:'instant',timestamp:'2033-03-01T14:30:00.000Z'}:{kind:'relative',anchor:'start',beforeMinutes:n}});
 },id);
 await open(p);await btn(p,'下一页提醒').waitFor();assert.equal(await p.getByRole('switch').count(),50);
 await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'版本改变'}));
 await tap(p,'下一页提醒');await waitForMessage(p,'已返回第一页');await btn(p,'下一页提醒').waitFor();
 await tap(p,'下一页提醒');await p.getByText('第 2 页').waitFor();
 assert.equal(await p.getByRole('switch').count(),1);
 assert.equal(await p.getByRole('button',{name:/编辑2033/}).count(),0);
 await p.getByRole('switch').tap();await waitForMessage(p,'已停用提醒');
 const row=await p.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000009251'));
 assert.deepEqual(row.when,{kind:'instant',timestamp:'2033-03-01T14:30:00.000Z'});assert.equal(row.enabled,false);
 await tap(p,'上一页提醒');await toggle(p,'开始前 1 分钟提醒').waitFor();
},{...phone,viewport:{width:320,height:568}}));

test('提醒页读取错误时可重试，编辑中的规则被挤出本页也保留草稿',()=>localWorkspace(async p=>{
 await tap(p,'查看「检查 V3 索引性能」');await btn(p,'管理提醒').waitFor();
 await p.evaluate(async id=>{
  const {app}=window.fixture,read=app.taskSchedule;
  await app.execute({type:'reminder.create',id:crypto.randomUUID(),taskId:id,when:{kind:'relative',anchor:'start',beforeMinutes:10}});
  let first=true;
  app.taskSchedule=async(...args)=>{if(first){first=false;throw Error('temporarily unavailable')}return read(...args)};
 },id);
 await tap(p,'管理提醒');await p.getByRole('alert').filter({hasText:'读取失败'}).waitFor();
 await tap(p,'重新读取');await tap(p,'编辑开始前 10 分钟提醒');
 await input(p,'提前分钟').fill('23');
 await p.evaluate(async()=>{
  const {app}=window.fixture,read=app.taskSchedule;
  await app.execute({type:'list.create',id:crypto.randomUUID(),name:'工作区已改变'});
  app.taskSchedule=async(...args)=>({...await read(...args),reminders:[]});
 });
 await tap(p,'保存');await tap(p,'重新读取');
 await p.getByRole('alert').filter({hasText:'移出本页'}).waitFor();
 assert.equal(await input(p,'提前分钟').inputValue(),'23');
 assert.ok(await btn(p,'保存').isDisabled());
 p.once('dialog',dialog=>dialog.accept());await tap(p,'取消');await btn(p,'添加提醒').waitFor();
},phone));
