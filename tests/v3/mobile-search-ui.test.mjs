import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>p.getByLabel(name,{exact:true});
const opened=(p,title)=>button(p,'查看「'+title+'」');
const settled=p=>p.locator('.phone-app main[aria-busy="false"]').waitFor();
const hideDialog=p=>p.locator('dialog[open]').waitFor({state:'hidden'});
const priority=p=>field(p,'按优先级筛选');
const enter=async p=>{await button(p,'搜索待办').tap();await field(p,'搜索待办').waitFor();await settled(p)};

test('手机搜索切换待办与已完成，支持无优先级，关键词和过滤状态只留在本次导航',()=>localWorkspace(async p=>{
 await enter(p);
 const keyword='工程设计',done='阅读工程设计文档';
 await field(p,'搜索待办').fill(keyword);
 await button(p,'搜索').tap();await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await button(p,'已完成').tap();await opened(p,done).waitFor();
 assert.equal(await button(p,'已完成').getAttribute('aria-pressed'),'true');
 assert.equal(await field(p,'搜索已完成任务').inputValue(),keyword);
 await priority(p).selectOption('3');await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await priority(p).selectOption('1');await opened(p,done).tap();
 await p.getByText(/个人学习 · 已完成/).waitFor();
 assert.equal(await button(p,'移动任务').count(),0);
 await button(p.getByRole('dialog',{name:'任务详情'}),'返回').tap();await hideDialog(p);
 await opened(p,done).waitFor();
 assert.equal(await priority(p).inputValue(),'1');
 await button(p,'返回').tap();await button(p,'搜索待办').waitFor();
 await p.goForward();await opened(p,done).waitFor();
 assert.equal(await field(p,'搜索已完成任务').inputValue(),keyword);
 assert.equal(await priority(p).inputValue(),'1');
 assert.ok(!decodeURIComponent(p.url()).includes(keyword));
 assert.ok(!await p.evaluate(word=>JSON.stringify(history.state).includes(word),keyword));
 await button(p,'清空搜索').tap();await priority(p).selectOption('0');
 await opened(p,'整理工作台').waitFor();
 assert.equal(await p.locator('.phone-task').count(),1);
 await p.getByRole('status').filter({hasText:'找到 1 项'}).waitFor();
 await button(p,'返回').tap();await enter(p);
 assert.equal(await field(p,'搜索待办').inputValue(),'');
 assert.equal(await priority(p).inputValue(),'');
 assert.equal(await button(p,'待办').getAttribute('aria-pressed'),'true');
 await priority(p).selectOption('3');await opened(p,'检查 V3 索引性能').waitFor();
 assert.equal(await p.locator('.phone-task').count(),2);
},{...phone,viewport:{width:320,height:568}}));

test('中文选词期间不提前查询，过长输入不显示旧结果，清空后立即恢复',()=>localWorkspace(async p=>{
 await enter(p);
 const input=field(p,'搜索待办');
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.taskFeed;window.terms=[];
  app.taskFeed=(...args)=>{window.terms.push(args[0].text);return read(...args)};
 });
 await input.dispatchEvent('compositionstart');await input.fill('网络');
 await input.press('Enter');
 await p.evaluate(()=>new Promise(resolve=>setTimeout(resolve,250)));
 assert.deepEqual(await p.evaluate(()=>window.terms),[]);
 await input.fill('网络编程');await input.dispatchEvent('compositionend');
 await opened(p,'阅读网络编程笔记').waitFor();
 assert.deepEqual(await p.evaluate(()=>window.terms),['网络编程']);
 await input.fill('长'.repeat(201));await p.getByRole('alert').filter({hasText:'200'}).waitFor();
 assert.equal(await p.locator('.phone-task').count(),0);
 assert.equal(await button(p,'搜索').isDisabled(),true);
 await button(p,'清空搜索').tap();await opened(p,'检查 V3 索引性能').waitFor();
 assert.equal(await input.inputValue(),'');assert.ok(await input.evaluate(e=>document.activeElement===e));
 assert.deepEqual(await p.evaluate(()=>window.terms),['网络编程','']);
},phone));

test('手机搜索长列表条件在顶端可用，筛选后不复用前一次翻页位置',()=>localWorkspace(async p=>{
 await enter(p);
 await field(p,'搜索待办').fill('分页任务');await button(p,'搜索').tap();
 await opened(p,'分页任务 001').waitFor();
 await button(p,'加载更多任务').tap();await opened(p,'分页任务 100').waitFor();
 await p.locator('.phone-scroll').evaluate(el=>el.scrollTo({top:el.scrollHeight}));
 await p.waitForFunction(()=>document.querySelector('.phone-scroll').scrollTop>200);
 const search=field(p,'搜索待办');
 assert.ok(await search.evaluate(e=>e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().bottom<innerHeight));
 await priority(p).selectOption('3');
 await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await priority(p).selectOption('');await opened(p,'分页任务 001').waitFor();
 assert.equal(await p.locator('.phone-task').count(),50);
 assert.equal(await p.locator('.phone-scroll').evaluate(el=>el.scrollTop),0);
},{...phone,search:'?ui=mobile&multipage'}));
