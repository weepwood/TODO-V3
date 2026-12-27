import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,search:'?ui=mobile',viewport:{width:390,height:844},timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const go=async p=>{await button(p,'更多').tap();await button(p,'习惯').tap()};
const read=p=>button(p,'记录 每日阅读');
const sheet=p=>p.getByRole('dialog',{name:'记录数量'});
const amount=p=>sheet(p).getByLabel('本次增加',{exact:true});
const history=(p,day)=>p.evaluate(async day=>{
 const {app}=window.fixture;
 const page=await app.modulePage('habit',day);
 return page.rows.map(h=>[h.name,page.checkins.find(r=>r.habitId===h.id)?.amount]).sort();
},day);

test('手机按日打卡和取消，增加数量与更正总量分别入账，补记不改变今天',()=>localWorkspace(async p=>{
 await p.evaluate(()=>window.fixture.app.execute({type:'habit.create',id:crypto.randomUUID(),name:'晨间散步',mode:'binary',target:1,unit:''}));
 await go(p);
 const binary=button(p,'打卡 晨间散步'),cancel=button(p,'取消打卡 晨间散步');
 await binary.tap();await cancel.waitFor();await p.getByText('已达标 1 / 2',{exact:true}).waitFor();
 const days=await p.locator('.phone-habit-dates button').evaluateAll(list=>list.map(e=>e.getAttribute('aria-label')));
 assert.equal(days.length,7);
 const day=days.at(-1),yesterday=days.at(-2);
 assert.equal(await button(p,'后七天').isDisabled(),true);
 assert.deepEqual(await history(p,day),[['晨间散步',1],['每日阅读',15]]);
 await read(p).tap();
 await amount(p).fill('1.5');assert.equal(await button(sheet(p),'保存').isDisabled(),true);
 await amount(p).fill('999999986');assert.equal(await button(sheet(p),'保存').isDisabled(),true);
 await button(sheet(p),'补足 15 分钟').tap();assert.equal(await amount(p).inputValue(),'15');
 await sheet(p).getByText('保存后共 30 分钟').waitFor();
 await button(sheet(p),'保存').tap();await p.getByText('已达标 2 / 2',{exact:true}).waitFor();
 await cancel.tap();await binary.waitFor();
 await button(p,yesterday).tap();
 await read(p).tap();await button(sheet(p),'更正总量').tap();
 const total=sheet(p).getByLabel('当日总量',{exact:true});
 assert.equal(await total.inputValue(),'30');await total.fill('0');
 await button(sheet(p),'保存').tap();
 await read(p).getByText('0 / 30 分钟',{exact:true}).waitFor();
 await button(p,'前七天').tap();
 await read(p).getByText('0 / 30 分钟',{exact:true}).waitFor();
 await read(p).tap();await amount(p).fill('10');await button(sheet(p),'保存').tap();
 await read(p).getByText('10 / 30 分钟',{exact:true}).waitFor();
 const backfill=await p.locator('.phone-habit-dates [aria-pressed=true]').getAttribute('aria-label');
 assert.ok(backfill<days[0]);
 await button(p,'今天').tap();await read(p).getByText('30 / 30 分钟',{exact:true}).waitFor();
 assert.deepEqual(await history(p,day),[['晨间散步',0],['每日阅读',30]]);
 assert.deepEqual(await history(p,yesterday),[['晨间散步',undefined],['每日阅读',0]]);
 assert.deepEqual(await history(p,backfill),[['晨间散步',undefined],['每日阅读',10]]);
 await p.goBack();await button(p,'习惯').waitFor();
},phone));

test('手机习惯保留冲突输入，连按保存和回执丢失只记一次，返回保护草稿',()=>localWorkspace(async p=>{
 await go(p);await read(p).tap();
 await amount(p).fill('7');
 p.once('dialog',d=>d.dismiss());await button(sheet(p),'取消').tap();
 assert.equal(await amount(p).inputValue(),'7');
 await p.evaluate(async()=>{
  const {app}=window.fixture,day=document.querySelector('.phone-habit-dates [aria-current]').getAttribute('aria-label');
  const {checkins:[row]}=await app.modulePage('habit',day);
  await app.execute({type:'habit.increment',id:row.id,baseRevision:row.revision,delta:3});
 });
 const save=button(sheet(p),'保存');
 await save.tap();await sheet(p).getByText(/记录已更新，当前为 18 分钟/).waitFor();
 assert.equal(await amount(p).inputValue(),'7');
 await p.evaluate(()=>{
  const {app}=window.fixture,write=app.executeFromView,find=app.find;
  window.writes=0;window.reads=0;
  app.executeFromView=async(...args)=>{
   window.writes++;
   await new Promise(resolve=>{window.release=resolve});
   await write(...args);throw Error('lost');
  };
  app.find=async(...args)=>{if(!window.reads++)throw Error('later');return find(...args)};
 });
 await save.evaluate(b=>{b.click();b.click()});await p.waitForFunction(()=>!!window.release);
 assert.equal(await save.isDisabled(),true);
 await p.evaluate(()=>window.release());
 await sheet(p).getByText(/重新核对不会再写入/).waitFor();
 assert.equal(await amount(p).isDisabled(),true);
 await button(sheet(p),'重新核对').tap();
 await sheet(p).waitFor({state:'hidden'});await read(p).getByText('25 / 30 分钟',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>[window.writes,window.reads]),[1,2]);
},phone));

test('手机习惯切换周取消旧查询，读取失败可恢复，满额流水不能再追加',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.habitPage;
  let calls=0;
  app.habitPage=async(...args)=>{
   if(++calls===1){
    window.firstSignal=args[3];
    await new Promise(resolve=>{window.release=resolve});throw Error('late response');
   }
   if(calls===2)throw Error('try again');
   return read(...args);
  };
 });
 await go(p);await p.waitForFunction(()=>!!window.release);
 await button(p,'前七天').tap();await p.getByText(/习惯读取失败/).waitFor();
 assert.equal(await p.evaluate(()=>window.firstSignal.aborted),true);
 await button(p,'重试').tap();await read(p).getByText('0 / 30 分钟',{exact:true}).waitFor();
 await p.evaluate(()=>window.release());
 await button(p,'今天').tap();await read(p).getByText('15 / 30 分钟',{exact:true}).waitFor();
 const day=await p.evaluate(async()=>{
  const date=document.querySelector('.phone-habit-dates [aria-current]').getAttribute('aria-label');
  return (await window.fixture.app.modulePage('habit',date)).running.habitBinding.day;
 });
 await button(p,day).tap();
 const full=button(p,'记录 R5 Capacity fixture');
 await full.getByText('当日记录已达上限').waitFor();
 assert.equal(await full.isDisabled(),true);
 assert.equal(await p.getByText(/习惯读取失败/).count(),0);
},{...phone,search:'?ui=mobile&r5-habit=full',viewport:{width:320,height:568}}));

test('手机多页习惯按原位置翻页，最后一页打卡仍显示本页进度',()=>localWorkspace(async p=>{
 await p.evaluate(async()=>{
  const {app}=window.fixture;
  for(let i=1;i<=51;i++)await app.execute({type:'habit.create',id:crypto.randomUUID(),name:'练习 '+i,mode:'binary',target:1,unit:''});
 });
 await go(p);
 await button(p,'下一页习惯').tap();await button(p,'上一页习惯').waitFor();
 await p.getByText('本页已达标 0 / 2',{exact:true}).waitFor();
 const action=p.getByRole('button',{name:/^打卡 练习/}).first();
 const label=await action.getAttribute('aria-label');
 await action.tap();await button(p,'取消'+label).waitFor();
 await p.getByText('本页已达标 1 / 2',{exact:true}).waitFor();
 await button(p,'上一页习惯').tap();await button(p,'下一页习惯').waitFor();
 assert.equal(await p.locator('.phone-habit-item').count(),50);
},phone));

test('手机空工作区创建两种习惯，表单校验、输入法和丢失回执不会重复提交',()=>localWorkspace(async p=>{
 await go(p);await button(p,'创建第一个习惯').tap();
 const create=p.getByRole('dialog',{name:'新建习惯'}),name=create.getByLabel('习惯名称',{exact:true});
 await name.fill('  ');assert.equal(await button(create,'创建').isDisabled(),true);
 await name.fill('阅读'.repeat(101));assert.equal(await button(create,'创建').isDisabled(),true);
 await name.fill('晚间散步');
 await name.evaluate(input=>input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));
 await button(create,'创建').tap();assert.equal(await create.isVisible(),true);
 await name.evaluate(input=>input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
 await button(create,'创建').tap();await button(p,'打卡 晚间散步').tap();
 await button(p,'取消打卡 晚间散步').waitFor();
 await button(p,'新建习惯').tap();await button(create,'计量').tap();
 await name.fill('阅读');await create.getByLabel('单位',{exact:true}).fill('页');
 const target=create.getByLabel('每日目标',{exact:true});
 for(const value of ['0','1.5','-1','1000000001']){
  await target.fill(value);assert.equal(await button(create,'创建').isDisabled(),true);
 }
 await target.fill('25');
 await p.evaluate(()=>{
  const {app}=window.fixture,write=app.executeFromView,find=app.find;
  window.creations=0;window.checks=0;
  app.executeFromView=async(...args)=>{window.creations++;await write(...args);throw Error('lost')};
  app.find=async(...args)=>{if(!window.checks++)throw Error('read later');return find(...args)};
 });
 await button(create,'创建').tap();await button(create,'重新核对').waitFor();
 assert.equal(await name.isDisabled(),true);
 await button(create,'重新核对').tap();await create.waitFor({state:'hidden'});
 await button(p,'记录 阅读').waitFor();
 assert.deepEqual(await p.evaluate(()=>[window.creations,window.checks]),[1,2]);
 assert.equal(await p.locator('.phone-habit-item').first().getAttribute('aria-label'),'记录 阅读');
 assert.equal(await p.locator('.phone-habit-item').count(),2);
 await button(p,'记录 阅读').tap();await button(sheet(p),'补足 25 页').waitFor();
 await button(sheet(p),'取消').tap();
 await p.goBack();await button(p,'习惯').waitFor();
},{...phone,search:'?ui=mobile&empty-phone',viewport:{width:320,height:568}}));

test('手机习惯只从次日改目标，保留原目标和今天的记录，暂停后可恢复',()=>localWorkspace(async p=>{
 await go(p);
 const manage=p.getByRole('dialog',{name:'管理习惯'});
 const open=async()=>button(p,'管理 每日阅读').tap();
 await open();await button(manage,'目标').tap();
 const date=await p.locator('.phone-habit-dates [aria-current]').getAttribute('aria-label');
 const tomorrow=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 await manage.getByText(new RegExp(tomorrow)).waitFor();
 const input=manage.getByLabel('每日目标',{exact:true});await input.fill('45');
 await button(manage,'保存').tap();await manage.waitFor({state:'hidden'});
 await read(p).getByText('15 / 30 分钟',{exact:true}).waitFor();
 const [habit]=await p.evaluate(async day=>(await window.fixture.app.modulePage('habit',day)).rows,date);
 assert.deepEqual(habit.targetVersions,[{from:tomorrow,target:45}]);assert.equal(habit.target,30);
 await open();await button(manage,'状态').tap();await button(manage,'已暂停').tap();
 await button(manage,'保存').tap();await read(p).getByText(/已暂停/).waitFor();
 await read(p).tap();assert.equal(await button(sheet(p),'增加数量').isDisabled(),true);
 await button(sheet(p),'取消').tap();
 await open();await button(manage,'状态').tap();await button(manage,'进行中').tap();
 await button(manage,'保存').tap();await manage.waitFor({state:'hidden'});
 await open();await manage.getByLabel('习惯名称',{exact:true}).fill('午后阅读');
 await button(manage,'保存').tap();await button(p,'记录 午后阅读').waitFor();
 assert.deepEqual(await history(p,date),[['午后阅读',15]]);
},phone));

test('手机管理习惯时另一处已改名，阻止旧输入覆盖',()=>localWorkspace(async p=>{
 await go(p);await button(p,'管理 每日阅读').tap();
 const manage=p.getByRole('dialog',{name:'管理习惯'});
 const input=manage.getByLabel('习惯名称',{exact:true});
 await input.fill('我的阅读');
 await p.evaluate(async()=>{
  const {app}=window.fixture,day=document.querySelector('.phone-habit-dates [aria-current]').getAttribute('aria-label');
  const {rows:[habit]}=await app.modulePage('habit',day);
  await app.execute({type:'habit.edit',id:habit.id,baseRevision:habit.revision,target:habit.target,name:'最新名称',archived:false});
 });
 await button(manage,'保存').tap();await manage.getByText(/习惯在别处已修改/).waitFor();
 assert.equal(await input.inputValue(),'我的阅读');
 p.once('dialog',d=>d.accept());await button(manage,'取消').tap();
 await button(p,'记录 最新名称').waitFor();
},phone));
