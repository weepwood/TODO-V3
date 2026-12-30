import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const opened=(p,title)=>button(p,'查看「'+title+'」');
const settled=p=>p.locator('.phone-app main[aria-busy="false"]').waitFor();

test('今天概览只读一页，续页只报下界，空页、错版、失败与离开后的旧请求不发布数字',()=>localWorkspace(async p=>{
 const summary=p.locator('.phone-summary');
 await summary.waitFor();
 await button(p,'清单').tap();await settled(p);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.taskPage;
  window.overviews=[];
  app.taskPage=async(query,limit,cursor,signal)=>{
   const page=await read(query,limit,cursor,signal);
   const i=window.overviews.push([query.view,limit,cursor]);
   if(i===1)return {...page,rows:page.rows.filter(t=>t.title==='制定本周计划'),next:{}};
   if(i===2)return {...page,rows:[],next:{}};
   if(i===3)return {...page,viewVersion:'999999'};
   if(i===4)throw Error('unavailable');
   if(i===5){
    window.overviewSignal=signal;
    await new Promise(resolve=>{window.finishOverview=resolve});
    return {...page,rows:[],next:null};
   }
   return page;
  };
 });
 for(let i=1;i<=5;i++){
  await button(p,'今天').tap();
  await opened(p,'检查 V3 索引性能').waitFor();await settled(p);
  await p.waitForFunction(n=>window.overviews.length===n,i);
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  if(i===1){
   await summary.waitFor();
   assert.deepEqual(await summary.locator('dd').allTextContents(),['≥1','≥20 分钟','≥1']);
  }else assert.equal(await summary.count(),0);
  assert.equal(await p.locator('.phone-task').count(),6);
  assert.equal(await p.getByRole('alert').count(),0);
  await button(p,'清单').tap();await settled(p);
  assert.equal(await summary.count(),0);
 }
 await p.waitForFunction(()=>window.overviewSignal.aborted);
 await button(p,'今天').tap();await summary.waitFor();
 await p.evaluate(()=>window.finishOverview());
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.deepEqual(await summary.locator('dd').allTextContents(),['6','230 分钟','1']);
 assert.deepEqual(await p.evaluate(()=>window.overviews),Array(6).fill(['all',200,null]));
},phone));

test('手机非任务页面刷新跳过今日任务、标签与检查清单，录入和切回今日仍可用',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const {app}=window.fixture,workspace=app.taskWorkspace,feed=app.taskFeed,context=app.workspaceContext;
  window.reads=[];
  app.taskWorkspace=async(...args)=>{window.reads.push('desktop');return workspace(...args)};
  app.taskFeed=async(...args)=>{window.reads.push('tasks');return feed(...args)};
  app.workspaceContext=async(...args)=>{window.reads.push(args[0]);return context(...args)};
 });
 const tap=name=>button(p,name).tap();
 await tap('更多');await settled(p);
 await tap('习惯');await button(p,'记录 每日阅读').waitFor();
 await tap('记录 每日阅读');await tap('补足 15 分钟');await tap('保存');
 await p.getByText('已达标 1 / 1',{exact:true}).waitFor();
 await tap('返回');await tap('专注');await button(p,'开始专注').waitFor();
 await tap('返回');await tap('设置');await button(p,'默认专注时长').waitFor();await settled(p);
 await tap('返回');await tap('日历');await p.locator('.phone-agenda[aria-busy=false]').waitFor();
 await tap('添加任务');
 assert.equal(await p.getByLabel('所在清单').locator('option:checked').textContent(),'收集箱');
 await tap('取消');await p.locator('dialog[open]').waitFor({state:'hidden'});
 await tap('清单');await button(p,'工作项目').waitFor();await settled(p);
 const reads=await p.evaluate(()=>window.reads);
 assert.ok(reads.includes('catalog')&&reads.includes('summary'));
 assert.ok(reads.every(x=>x==='catalog'||x==='summary'),reads.join(','));
 await tap('今天');await opened(p,'检查 V3 索引性能').waitFor();
 assert.equal(await p.evaluate(()=>window.reads.at(-1)),'tasks');
},phone));

test('手机只读工作区状态时可以重试，切走取消延迟请求且跳过迟到的失败',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const {app}=window.fixture,context=app.workspaceContext;
  let first=true;
  app.workspaceContext=async(...args)=>{
   if(args[0]==='summary'&&!window.summarySignal){
    window.summarySignal=args[2];
    await new Promise(resolve=>{window.finishSummary=resolve});
    throw Error('delayed failure');
   }
   if(first){first=false;throw Error('catalog is temporarily unavailable')}
   return context(...args);
  };
 });
 await button(p,'清单').tap();await p.getByText(/读取工作区失败/).waitFor();
 assert.ok(await button(p,'添加任务').isDisabled());
 await button(p,'重试').tap();await button(p,'个人学习').waitFor();
 await button(p,'更多').tap();await button(p,'习惯').tap();
 await p.waitForFunction(()=>!!window.summarySignal);
 await button(p,'返回').tap();await button(p,'习惯').waitFor();
 await p.waitForFunction(()=>window.summarySignal.aborted);
 await p.evaluate(()=>window.finishSummary());
 await settled(p);
 assert.equal(await p.getByRole('alert').count(),0);
 await button(p,'习惯').tap();await button(p,'记录 每日阅读').waitFor();
},phone));
