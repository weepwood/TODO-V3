import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,search:'?ui=mobile',viewport:{width:390,height:844},timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const go=async p=>{await button(p,'更多').tap();await button(p,'专注').tap()};
const status=p=>p.evaluate(async()=>{
 const {app}=window.fixture;
 return app.focusStatus(await app.catalogVersion());
});
const setTime=async(p,stamp)=>{
 await p.clock.setFixedTime(new Date(stamp));
 await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
};

test('手机任务专注保留任务绑定，离开和返回后扣除暂停，保存后不完成任务',()=>localWorkspace(async p=>{
 const start=Date.now(),task='检查 V3 索引性能';
 await setTime(p,start);
 await button(p,'查看「'+task+'」').tap();
 await p.getByLabel('任务标题',{exact:true}).waitFor();
 const link=button(p,'前往专注');
 assert.equal(await link.count(),1);
 await p.getByLabel('任务标题',{exact:true}).fill('未保存的内容');
 assert.equal(await link.isDisabled(),true);
 await p.getByLabel('任务标题',{exact:true}).fill(task);await link.tap();
 const focus=p.getByRole('region',{name:'专注计时'});
 await focus.getByText(task,{exact:true}).waitFor();
 await button(p,'15 分钟').tap();assert.equal(await focus.getByRole('timer').textContent(),'15:00');
 await button(p,'开始任务专注').tap();await button(p,'暂停专注').waitFor();
 const {timer,task:bound}=await status(p);
 assert.equal(timer.taskId,bound.id);assert.equal(bound.title,task);assert.equal(timer.targetMinutes,15);
 assert.equal(await button(p,'结束并保存').isDisabled(),true);
 await setTime(p,start+45000);
 await button(p,'暂停专注').tap();await button(p,'继续专注').waitFor();
 await setTime(p,start+135000);
 assert.equal(await focus.getByRole('timer').textContent(),'14:15');
 await button(p,'返回').tap();
 await p.getByRole('dialog',{name:'任务详情'}).waitFor();
 await button(p,'返回').tap();
 await button(p,'返回专注计时').tap();await button(p,'继续专注').tap();
 await button(p,'暂停专注').waitFor();await setTime(p,start+151000);
 await focus.getByText('13:59',{exact:true}).waitFor();
 await button(p,'结束并保存').tap();
 await p.getByText('专注已保存到本机').waitFor();
 await button(p,'开始专注').waitFor();
 const record=await p.evaluate(async({timer,bound})=>{
  const {app}=window.fixture,row=await app.find(timer.id),task=await app.find(bound.id);
  return [row.status,row.taskId,row.clock.pausedMs,Date.parse(row.endedAt)-Date.parse(row.startedAt)-row.clock.pausedMs,task.status];
 },{timer,bound});
 assert.deepEqual(record,['finished',bound.id,90000,61000,'pending']);
 assert.equal((await status(p)).timer,null);
 await button(p,'返回').tap();await button(p,'查看「'+task+'」').waitFor();
 assert.equal(await button(p,'返回专注计时').count(),0);
},phone));

test('手机专注支持正计时、自定义时长、拒绝重复提交与取消确认',()=>localWorkspace(async p=>{
 await go(p);
 const input=p.getByLabel('自定义分钟数',{exact:true});
 await input.fill('1441');await p.getByText(/1 到 1440/).waitFor();
 assert.equal(await button(p,'开始专注').isDisabled(),true);
 await input.fill('90');assert.equal(await p.getByRole('timer').textContent(),'01:30:00');
 await button(p,'正计时').tap();assert.equal(await p.getByRole('timer').textContent(),'00:00');
 await p.evaluate(()=>{
  const {app}=window.fixture,execute=app.executeFromView;
  window.starts=0;
  app.executeFromView=async(...args)=>{
   if(args[0].type==='focus.start'){
    window.starts++;
    await new Promise(resolve=>{window.allowStart=resolve});
   }
   return execute(...args);
  };
 });
 await button(p,'开始专注').evaluate(el=>{el.click();el.click()});
 await p.waitForFunction(()=>!!window.allowStart);
 await button(p,'返回').tap();assert.equal(await p.getByRole('heading',{name:'专注',exact:true}).count(),1);
 assert.equal(await p.evaluate(()=>{window.allowStart();return window.starts}),1);
 await button(p,'取消专注').waitFor();
 const {timer}=await status(p);
 assert.equal(timer.targetMinutes,undefined);assert.equal(timer.taskId,null);
 p.once('dialog',d=>d.dismiss());await button(p,'取消专注').tap();
 assert.equal((await status(p)).timer.id,timer.id);
 p.once('dialog',d=>d.accept());await button(p,'取消专注').tap();await p.getByText('已取消专注').waitFor();
 assert.equal(await p.evaluate(async id=>(await window.fixture.app.find(id)).status,timer.id),'cancelled');
},phone));

test('手机读取专注失败可恢复，已提交但回执中断时按实际状态核对',()=>localWorkspace(async p=>{
 await button(p,'更多').tap();
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.focusStatus,write=app.executeFromView;
  let once=true;
  app.focusStatus=async(...args)=>{
   if(once){once=false;throw Error('temporary read error')}
   return read(...args);
  };
  app.executeFromView=async(...args)=>{
   const result=await write(...args);
   if(args[0].type==='focus.start')throw Error('lost receipt');
   return result;
  };
 });
 await button(p,'专注').tap();await p.getByText(/计时状态读取失败/).waitFor();
 await button(p,'重新读取').tap();await button(p,'开始专注').tap();
 await p.getByText(/核对最新的计时状态/).waitFor();
 await button(p,'暂停专注').tap();await button(p,'继续专注').waitFor();
 assert.ok((await status(p)).timer.clock.pausedAt);
 assert.equal(await button(p,'开始专注').count(),0);
},phone));
