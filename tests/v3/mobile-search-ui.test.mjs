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

test('手机空搜索结果可以一次清除条件，减少动态效果时按钮即时响应',()=>localWorkspace(async p=>{
 await p.emulateMedia({reducedMotion:'reduce'});
 await enter(p);await button(p,'已完成').tap();
 await priority(p).selectOption('3');
 await field(p,'搜索已完成任务').fill('合成检索无命中');
 await button(p,'搜索').tap();await settled(p);
 const clear=button(p,'清除筛选');
 await clear.waitFor();
 assert.deepEqual(await clear.evaluate(el=>{
  const style=getComputedStyle(el),icon=getComputedStyle(el.parentElement.querySelector('svg'));
  return [style.transitionDuration,style.animationName,el.getBoundingClientRect().height>=44,icon.width,icon.paddingTop];
 }),['0s','none',true,'36px','16px']);
 await clear.tap();await opened(p,'整理今天的任务').waitFor();
 assert.equal(await field(p,'搜索待办').inputValue(),'');
 assert.equal(await priority(p).inputValue(),'');
 assert.equal(await button(p,'待办').getAttribute('aria-pressed'),'true');
 assert.equal(await clear.count(),0);
},phone));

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

async function filters(p){
 await button(p,'筛选清单和标签').tap();
 const panel=p.getByRole('dialog',{name:'筛选任务'});
 await panel.waitFor();
 return panel;
}

test('手机搜索按清单和标签取交集，允许撤销单一条件和取消改动',()=>localWorkspace(async p=>{
 await enter(p);
 const title='整理统计模块测试结果';
 const d=await filters(p);
 await button(d,'工作项目').tap();await button(d,'标签').tap();await button(d,'重要').tap();
 await button(d,'应用').tap();await hideDialog(p);await opened(p,title).waitFor();
 const list=button(p,'清除清单筛选 工作项目'),tag=button(p,'清除标签筛选 重要');
 await list.waitFor();await tag.waitFor();
 assert.equal(await p.locator('.phone-task').count(),1);
 await filters(p);
 assert.equal(await button(d,'工作项目').getAttribute('aria-pressed'),'true');
 await button(d,'全部清单').tap();await button(d,'标签').tap();await button(d,'全部标签').tap();
 await button(d,'取消').tap();await hideDialog(p);await list.waitFor();await tag.waitFor();
 await priority(p).selectOption('3');await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await priority(p).selectOption('1');await opened(p,title).waitFor();
 await priority(p).selectOption('');await settled(p);
 await list.tap();await opened(p,'整理今天的任务').waitFor();
 assert.equal(await p.locator('.phone-task').count(),4);
 await button(p,'已完成').tap();await opened(p,'阅读工程设计文档').waitFor();
 assert.equal(await p.locator('.phone-task').count(),1);
 await field(p,'搜索已完成任务').fill('回归');await button(p,'搜索').tap();
 await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await tag.tap();await opened(p,'完成数据层回归测试').waitFor();
 assert.equal(await p.getByRole('group',{name:'已选条件'}).count(),0);
 assert.equal(await field(p,'搜索已完成任务').inputValue(),'回归');
 assert.ok(!await p.evaluate(()=>/工作项目|重要|回归/.test(JSON.stringify(history.state)+decodeURIComponent(location.href))));
},{...phone,viewport:{width:320,height:568}}));

test('手机筛选目录失败不暴露半份选项，重新读取后可正常选择',()=>localWorkspace(async p=>{
 await enter(p);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.listCatalog;let broken=true;
  app.listCatalog=async(...args)=>{
   if(broken&&args[0]==='tag'){broken=false;throw Error('tag-unavailable')}
   return read(...args);
  };
 });
 const d=await filters(p);
 await d.getByRole('alert').filter({hasText:'读取筛选条件失败'}).waitFor();
 assert.equal(await button(d,'工作项目').count(),0);
 assert.ok(await button(d,'应用').isDisabled());
 await button(d,'重新读取').tap();
 await button(d,'工作项目').tap();await button(d,'应用').tap();await hideDialog(p);
 await button(p,'清除清单筛选 工作项目').waitFor();await settled(p);
 assert.equal(await p.locator('.phone-task').count(),4);
},phone));

test('手机搜索能选到第二页清单和标签，长名称不挤掉清除按钮，新任务沿用所选清单',()=>localWorkspace(async p=>{
 const {manyLists}=await import('./fixtures/many-lists.mjs');
 const dest=await manyLists(p);
 const target='检查 V3 索引性能';
 const name=await p.evaluate(async({dest,target})=>{
  const {app}=window.fixture;
  for(let i=0;i<100;i+=50){
   await app.executeTransaction(Array.from({length:50},(_,j)=>({type:'tag.create',
    id:'d0000000-0000-4000-8000-'+String(i+j).padStart(12,'0'),name:'主题 '+(i+j+1)})),await app.catalogVersion());
  }
  const id='f0000000-0000-4000-8000-000000000002',name='系统架构 ABC '+('专题研读'.repeat(15));
  await app.execute({type:'tag.create',id,name});
  if((await app.listCatalog('tag',500)).findIndex(t=>t.id===id)<100)throw Error('missing paged tag');
  const origin=(await app.listCatalog('list',500)).find(l=>l.name==='工作项目');
  const t=(await app.listTasks(origin.id)).find(task=>task.title===target);
  await app.execute({type:'task.organize',id:t.id,baseRevision:t.revision,listId:dest.id,sectionId:null,
   parentId:t.parentId,tagIds:[id],dependsOn:t.dependsOn,sortKey:t.sortKey});
  return name;
 },{dest,target});
 await settled(p);await enter(p);
 const d=await filters(p);await field(d,'搜索清单').fill('ＡＢＣ');await button(d,dest.name).tap();
 await button(d,'标签').tap();await button(d,'加载更多标签').tap();await field(d,'搜索标签').fill('abc');
 await button(d,name).tap();await button(d,'应用').tap();await hideDialog(p);
 await button(p,'清除标签筛选 '+name).waitFor();await opened(p,target).waitFor();
 assert.equal(await p.locator('.phone-task').count(),1);
 assert.ok(await p.locator('.phone-filter-chips button').evaluateAll(items=>items.length===2&&items.every(el=>{
  const box=el.getBoundingClientRect();
  return box.left>=0&&box.right<=innerWidth&&box.width>=44&&box.height>=44&&el.scrollWidth<=el.clientWidth+1;
 })));
 await button(p,'添加任务').tap();await button(p,'选择所在清单').getByText(dest.name,{exact:true}).waitFor();
 await button(p,'取消').tap();await hideDialog(p);
 await opened(p,target).waitFor();
},{...phone,viewport:{width:320,height:568}}));

test('筛选条件随清单和标签更名更新，即使当前搜索没有结果',()=>localWorkspace(async p=>{
 await enter(p);
 const d=await filters(p);
 await button(d,'个人学习').tap();await button(d,'标签').tap();await button(d,'开发').tap();await button(d,'应用').tap();
 await hideDialog(p);await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await p.evaluate(async()=>{
  const {app}=window.fixture;
  for(const [kind,label,name] of [['list','个人学习','进阶学习'],['tag','开发','测试']]){
   const row=(await app.listCatalog(kind)).find(item=>item.name===label);
   await app.execute({type:'catalog.rename',id:row.id,baseRevision:row.revision,name});
  }
 });
 await button(p,'清除清单筛选 进阶学习').waitFor();await button(p,'清除标签筛选 测试').waitFor();
 await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 await button(p,'添加任务').tap();
 assert.equal(await field(p,'所在清单').locator('option:checked').innerText(),'进阶学习');
 await button(p,'取消').tap();
},phone));
