import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>p.getByLabel(name,{exact:true});
const title='检查 V3 索引性能';
const detail=p=>button(p,'查看「'+title+'」').tap();
const edit=p=>button(p,'编辑标签');
const editor=p=>p.getByRole('dialog',{name:'编辑标签'});
const selected=async(p,name)=>assert.equal(await button(p,name).getAttribute('aria-pressed'),'true');

async function snapshot(p){
 return p.evaluate(async title=>{
  const {app}=window.fixture;
  const list=(await app.listCatalog('list')).find(l=>l.name==='工作项目');
  const row=(await app.listTasks(list.id)).find(t=>t.title===title);
  const detail=await app.taskDetail(row.id);
  return {task:detail.task,checklist:detail.checklist,tags:detail.assignedTags.map(t=>t.name).sort()};
 },title);
}

test('任务详情可以多选和移除标签，取消时保留编辑保护，重开后与搜索一致',()=>localWorkspace(async p=>{
 const before=await snapshot(p);
 await detail(p);
 const notes=field(p,'任务备注');
 await notes.fill('尚未保存');assert.ok(await edit(p).isDisabled());await notes.fill(before.task.notes);
 await field(p,'新检查项').fill('待添加');assert.ok(await edit(p).isDisabled());await field(p,'新检查项').fill('');
 await edit(p).tap();
 const d=editor(p);await button(d,'开发').waitFor();
 assert.ok(await button(d,'保存').isDisabled());
 await button(d,'重要').tap();await button(d,'开发').tap();
 await button(d,'只看已选').tap();await selected(d,'开发');await selected(d,'重要');
 assert.equal(await button(d,'学习').count(),0);
 p.once('dialog',dialog=>dialog.dismiss());await button(d,'取消').tap();
 await selected(d,'重要');await button(d,'保存').tap();
 await edit(p).getByText(/重要.*开发/).waitFor();
 const after=await snapshot(p);
 assert.deepEqual(after.tags,['开发','重要'].sort());assert.deepEqual(after.checklist,before.checklist);
 for(const key of ['listId','sectionId','parentId','dependsOn','sortKey','title','notes','start','deadline','priority','durationMinutes']){
  assert.deepEqual(after.task[key],before.task[key],key);
 }
 await edit(p).tap();await button(d,'重要').tap();await button(d,'保存').tap();await edit(p).getByText('开发',{exact:true}).waitFor();
 await button(p.getByRole('dialog',{name:'任务详情'}),'返回').tap();await button(p,'搜索待办').tap();
 await button(p,'筛选清单和标签').tap();const filters=p.getByRole('dialog',{name:'筛选任务'});
 await button(filters,'标签').tap();await button(filters,'开发').tap();await button(filters,'应用').tap();
 await detail(p);await edit(p).getByText('开发',{exact:true}).waitFor();
 await edit(p).tap();await button(d,'开发').tap();await button(d,'保存').tap();
 await edit(p).getByText('添加标签',{exact:true}).waitFor();await button(p.getByRole('dialog',{name:'任务详情'}),'返回').tap();
 await p.getByText('没有匹配的任务',{exact:true}).waitFor();
 assert.deepEqual((await snapshot(p)).tags,[]);
},{...phone,viewport:{width:320,height:568}}));

test('手机标签冲突重读保留两边选择，双击和丢失回执只保存一次',()=>localWorkspace(async p=>{
 const before=await snapshot(p);
 await detail(p);await edit(p).tap();
 const d=editor(p);await button(d,'开发').tap();
 await p.evaluate(async t=>{
  const {app}=window.fixture;
  const tag=(await app.listCatalog('tag')).find(item=>item.name==='学习');
  await app.execute({type:'task.organize',id:t.id,baseRevision:t.revision,listId:t.listId,sectionId:t.sectionId,
   parentId:t.parentId,tagIds:[tag.id],dependsOn:t.dependsOn,sortKey:t.sortKey});
 },before.task);
 await button(d,'保存').tap();await d.getByRole('alert').filter({hasText:'已变化'}).waitFor();
 assert.ok(await button(d,'保存').isDisabled());
 await button(d,'重新读取').tap();await button(d,'学习').waitFor();
 await selected(d,'开发');await selected(d,'学习');
 await p.evaluate(()=>{
  const {app}=window.fixture,write=app.executeFromView;
  window.tagWrites=0;
  app.executeFromView=async(...args)=>{window.tagWrites++;await write(...args);throw Error('acknowledgement lost')};
 });
 await button(d,'保存').evaluate(el=>{el.click();el.click()});
 await edit(p).getByText(/开发.*学习/).waitFor();
 assert.deepEqual((await snapshot(p)).tags,['开发','学习'].sort());
 assert.equal(await p.evaluate(()=>window.tagWrites),1);
},phone));

test('手机标签跨页查找，目录加载中退出会取消，已完成任务不能修改标签',()=>localWorkspace(async p=>{
 await p.evaluate(async()=>{
  const {app}=window.fixture;
  for(let i=0;i<100;i+=50)await app.executeTransaction(Array.from({length:50},(_,j)=>({type:'tag.create',
   id:'d0000000-0000-4000-8000-'+String(i+j).padStart(12,'0'),name:'专题 '+(i+j+1)})),await app.catalogVersion());
  const id='f0000000-0000-4000-8000-000000000002';
  await app.execute({type:'tag.create',id,name:'归档 ABC'});
  if((await app.listCatalog('tag',500)).findIndex(t=>t.id===id)<100)throw Error('missing paged tag');
 });
 await detail(p);
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.listCatalog;
  window.reads=[];
  app.listCatalog=async(...args)=>{
   window.reads.push(args[0]);window.readSignal=args[3];
   await new Promise(resolve=>{window.releaseTags=()=>{app.listCatalog=read;resolve()}});
   return read(...args);
  };
 });
 const d=editor(p);await edit(p).tap();
 await p.waitForFunction(()=>window.readSignal);await button(d,'取消').tap();await edit(p).waitFor();
 assert.equal(await p.evaluate(()=>{window.releaseTags();return window.readSignal.aborted}),true);
 await edit(p).tap();await field(d,'搜索标签').fill('  ａｂｃ  ');await button(d,'归档 ABC').tap();
 await button(d,'保存').tap();await edit(p).getByText('归档 ABC',{exact:true}).waitFor();
 assert.deepEqual(await p.evaluate(()=>window.reads),['tag']);
 await button(p.getByRole('dialog',{name:'任务详情'}),'返回').tap();await button(p,'清单').tap();await button(p,'已完成').tap();
 await button(p,'查看「阅读工程设计文档」').tap();
 await p.getByText(/标签\s+重要/).waitFor();assert.equal(await edit(p).count(),0);
},phone));
