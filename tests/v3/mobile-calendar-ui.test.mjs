import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>p.getByLabel(name,{exact:true});
const agenda=p=>p.getByRole('region',{name:'当日日程'});
const loaded=p=>p.locator('.phone-agenda[aria-busy=false]').waitFor();
const closed=p=>p.locator('dialog[open]').waitFor({state:'hidden'});
const day=(p,key)=>p.locator('[data-date="'+key+'"]');
const plus=(key,n)=>new Date(Date.parse(key+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const selected=p=>p.locator('.phone-month [aria-pressed=true]').getAttribute('data-date');

test('手机月历按日查看任务、截止和事件，横竖屏保留选中日期，返回与桌面入口独立',()=>localWorkspace(async(p,engine)=>{
 await button(p,'打开今日日历').tap();
 await loaded(p);
 const today=await p.locator('[aria-current=date]').getAttribute('data-date');
 assert.equal(await selected(p),today);
 assert.equal(await p.locator('.phone-month button').count(),42);
 const tomorrow=plus(today,1);
 await day(p,tomorrow).tap();await loaded(p);
 await agenda(p).getByText('本周项目回顾').waitFor();
 await agenda(p).getByText('整理统计模块测试结果').waitFor();
 for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
  await p.setViewportSize({width,height});
  const small=await p.locator('.phone-month button').evaluateAll(nodes=>nodes.filter(n=>{
   const b=n.getBoundingClientRect();
   return b.width<44||b.height<44||b.left<0||b.right>innerWidth+.2;
  }).map(n=>n.ariaLabel));
  assert.deepEqual(small,[],engine+' '+width);
  assert.equal(await selected(p),tomorrow);
  assert.equal(await p.locator('.task-body,.v3-workspace').count(),0);
 }
 await p.setViewportSize(phone.viewport);
 await agenda(p).getByText('整理统计模块测试结果').tap();
 assert.equal(await field(p,'任务标题').inputValue(),'整理统计模块测试结果');
 await button(p,'返回').tap();await closed(p);
 assert.equal(await selected(p),tomorrow);
 await day(p,plus(today,2)).tap();await loaded(p);
 assert.equal(await agenda(p).getByText('本周项目回顾').count(),0);
 await agenda(p).getByText('截止 · 检查 V3 索引性能').tap();
 assert.equal(await field(p,'任务标题').inputValue(),'检查 V3 索引性能');
 await button(p,'返回').tap();await closed(p);
 await button(p,'下个月').tap();await loaded(p);
 assert.notEqual((await selected(p)).slice(0,7),plus(today,2).slice(0,7));
 await button(p,'回到今天').tap();await loaded(p);
 assert.equal(await selected(p),today);
 await button(p,'按周').tap();await loaded(p);
 assert.equal(await p.locator('.phone-month button').count(),7);
 await button(p,'下周').tap();await loaded(p);
 assert.equal(await selected(p),plus(today,7));
 await button(p,'上周').tap();await loaded(p);
 assert.equal(await selected(p),today);
 await button(p,'按月').tap();await loaded(p);
 assert.equal(await p.locator('.phone-month button').count(),42);
 await button(p,'近期').tap();await button(p,'查看「准备项目发布清单」').waitFor();
 await button(p,'返回').tap();await loaded(p);assert.equal(await selected(p),today);
},phone));

test('手机按选中日期快速添加，文字中的相对日期仍以实际今天为准',()=>localWorkspace(async p=>{
 await button(p,'日历').tap();await loaded(p);
 const today=await selected(p);
 await button(p,'下个月').tap();await loaded(p);
 const chosen=await selected(p);
 await button(p,'添加任务').tap();
 const title=field(p,'任务名称'),plan=field(p,'计划日期');
 assert.equal(await plan.inputValue(),'selected');
 await title.fill('明天下午三点整理资料');
 await p.getByText(new RegExp(plus(today,1)+' · 15:00')).waitFor();
 await button(p,'保留原文').tap();assert.equal(await plan.inputValue(),'selected');
 await title.fill('09:30 确认月度排期');
 await p.getByText(new RegExp(chosen+' · 09:30')).waitFor();
 await button(p,'确认添加').tap();await field(p,'任务标题').waitFor();
 await button(p,'调整计划开始').tap();
 assert.equal(await field(p,'计划日期').inputValue(),chosen);
 assert.equal(await field(p,'计划时间').inputValue(),'09:30');
 await button(p,'返回').tap();await closed(p);await loaded(p);
 assert.equal(await selected(p),chosen);
 const row=agenda(p).getByRole('button',{name:/09:30.*确认月度排期/});
 await row.tap();await button(p,'调整计划开始').tap();
 await field(p,'计划日期').fill(plus(chosen,1));
 await button(p,'保存').tap();await closed(p);await loaded(p);
 await row.waitFor({state:'hidden'});
 await day(p,plus(chosen,1)).tap();await loaded(p);
 await row.waitFor();
 assert.equal(await row.count(),1);
},phone));

test('快速切月取消旧请求，重试保留已读日程并按同一游标续读',()=>localWorkspace(async p=>{
 await p.evaluate(()=>{
  const {app}=window.fixture,first=app.boardWindow;
  let n=0;
  app.boardWindow=async(...args)=>{
   if(++n===1){
    window.oldMonth=args[2];
    await new Promise(resolve=>{window.releaseMonth=resolve});
    throw Error('late failure');
   }
   return first(...args);
  };
 });
 await button(p,'日历').tap();await p.waitForFunction(()=>!!window.oldMonth);
 await button(p,'下个月').tap();await loaded(p);
 assert.equal(await p.evaluate(()=>{window.releaseMonth();return window.oldMonth.aborted}),true);
 await p.evaluate(()=>{
  const {app}=window.fixture,first=app.boardWindow;
  window.monthTokens=[];
  app.boardWindow=async(...args)=>{
   const page=await first(...args);
   const token={viewVersion:page.viewVersion,query:args[0],tasksDone:false,eventsDone:true,taskAfter:page.tasks[0].id,eventAfter:null};
   window.rest={...page,tasks:page.tasks.slice(1),events:[],next:null};
   return {...page,tasks:[page.tasks[0]],next:token};
  };
  app.planningPage=async(query,token)=>{
   window.monthTokens.push(JSON.stringify(token));
   if(window.monthTokens.length===1)throw Error('retry');
   return window.rest;
  };
 });
 await button(p,'回到今天').tap();await loaded(p);
 const firstRow=agenda(p).getByText('整理今天的任务');
 await firstRow.waitFor();
 assert.equal(await p.locator('.phone-agenda h2 span').count(),0);
 await button(p,'仅显示部分日程，加载更多').tap();
 await p.getByRole('alert').getByText(/日程读取失败/).waitFor();await firstRow.waitFor();
 await button(p,'重新读取').tap();
 await agenda(p).getByText('检查 V3 索引性能').waitFor();await loaded(p);
 assert.deepEqual(await p.evaluate(()=>[window.monthTokens.length,new Set(window.monthTokens).size]),[2,1]);
 assert.equal(await firstRow.count(),1);
 assert.equal(await p.getByRole('alert').count(),0);
 assert.equal(await p.locator('.phone-agenda h2 span').count(),1);
},phone));
