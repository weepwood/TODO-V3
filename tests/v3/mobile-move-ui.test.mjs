import assert from 'node:assert/strict';
import test from 'node:test';
import {manyLists} from './fixtures/many-lists.mjs';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const button=(p,name)=>p.getByRole('button',{name,exact:true});
const field=(p,name)=>p.getByLabel(name,{exact:true});
const opened=(p,title)=>button(p,'查看「'+title+'」');
const settled=p=>p.locator('.phone-app main[aria-busy="false"]').waitFor();
const hideDialog=p=>p.locator('dialog[open]').waitFor({state:'hidden'});
const title='检查 V3 索引性能';

async function prepare(p){
 const info=await p.evaluate(async title=>{
  const {app}=window.fixture,lists=await app.listCatalog('list');
  const origin=lists.find(row=>row.name==='工作项目'),target=lists.find(row=>row.name==='个人学习');
  const rows=await app.listTasks(origin.id);
  const task=rows.find(row=>row.title===title),others=rows.filter(r=>r.status==='pending'&&r.id!==task.id);
  const section=crypto.randomUUID(),tag=(await app.listCatalog('tag'))[0];
  await app.execute({type:'section.create',id:section,listId:target.id,name:'待读'});
  await app.execute({type:'task.organize',id:task.id,baseRevision:task.revision,listId:origin.id,sectionId:null,
   parentId:others[0].id,tagIds:[tag.id],dependsOn:[others[1].id],sortKey:task.sortKey});
  const detail=await app.taskDetail(task.id);
  return {before:detail.task,checks:detail.checklist,listId:target.id,section};
 },title);
 await settled(p);
 return info;
}

test('手机移动清单和分组共用任务组织写入，保留标签、检查项、父任务和依赖',()=>localWorkspace(async p=>{
 const {before,checks,listId,section}=await prepare(p);
 assert.ok(before.tagIds.length&&before.dependsOn.length&&before.parentId&&checks.length===3);
 await opened(p,title).tap();
 const move=button(p,'移动任务'),notes=field(p,'任务备注');
 await notes.fill('未保存内容');assert.ok(await move.isDisabled());
 await notes.fill(before.notes);const check=field(p,'新检查项');
 await check.fill('待添加');assert.ok(await move.isDisabled());await check.fill('');
 await move.tap();await button(p,'个人学习').waitFor();
 assert.ok(await button(p,'移动').isDisabled());
 const search=field(p,'搜索清单');await search.fill('找不到的清单');await p.getByText('没有匹配的清单').waitFor();
 await search.fill('  学习  ');await button(p,'个人学习').tap();
 await field(p,'目标分组').selectOption(section);
 const preview=p.locator('.phone-move-preview');
 await preview.getByText('工作项目 / 未分组').waitFor();
 await preview.getByText('个人学习 / 待读').waitFor();
 p.once('dialog',d=>d.dismiss());
 await button(p,'取消').tap();assert.equal(await field(p,'目标分组').inputValue(),section);
 await button(p,'移动').tap();
 await move.getByText('个人学习 / 待读').waitFor();
 const detail=await p.evaluate(id=>window.fixture.app.taskDetail(id),before.id);
 assert.equal(detail.task.listId,listId);assert.equal(detail.task.sectionId,section);
 for(const key of ['title','notes','tagIds','dependsOn','parentId','sortKey','priority','deadline','durationMinutes','start']){
  assert.deepEqual(detail.task[key],before[key],key);
 }
 assert.deepEqual(detail.checklist,checks);
 await move.tap();await field(p,'目标分组').selectOption('');await button(p,'移动').tap();
 await move.getByText('个人学习',{exact:true}).waitFor();
 assert.equal(await p.evaluate(id=>window.fixture.app.find(id).then(t=>t.sectionId),before.id),null);
 await button(p,'返回').tap();await hideDialog(p);
 await button(p,'清单').tap();await button(p,'个人学习').tap();await opened(p,title).waitFor();
},{...phone,viewport:{width:320,height:568}}));

test('手机移动任务遇到另一处保存保留目标，重读核对后双击和丢失回执只产生一次移动',()=>localWorkspace(async p=>{
 const {before,section}=await prepare(p);
 await opened(p,title).tap();await button(p,'移动任务').tap();
 await button(p,'个人学习').tap();await field(p,'目标分组').selectOption(section);
 await p.evaluate(task=>window.fixture.app.execute({type:'task.edit',id:task.id,baseRevision:task.revision,
  patch:{notes:'新的任务内容'}}),before);
 await button(p,'移动').tap();
 await p.getByRole('alert').filter({hasText:'请重新读取'}).waitFor();
 assert.equal(await field(p,'目标分组').inputValue(),section);
 assert.ok(await button(p,'移动').isDisabled());
 await button(p,'重新读取').tap();
 await button(p,'个人学习').waitFor();
 assert.equal(await field(p,'目标分组').inputValue(),section);
 await p.evaluate(()=>{
  const {app}=window.fixture,execute=app.executeFromView;
  window.moves=0;
  app.executeFromView=async(...args)=>{
   window.moves++;await execute(...args);throw Error('simulated missing acknowledgement');
  };
 });
 await button(p,'移动').evaluate(el=>{el.click();el.click()});
 await button(p,'移动任务').getByText('个人学习 / 待读').waitFor();
 assert.equal(await field(p,'任务备注').inputValue(),'新的任务内容');
 assert.equal(await p.evaluate(()=>window.moves),1);
},phone));

test('手机退出移动页取消未完成的目录读取，返回详情不再加载下一页',()=>localWorkspace(async p=>{
 await opened(p,title).tap();
 await p.evaluate(()=>{
  const {app}=window.fixture,read=app.listCatalog;
  window.catalogReads=[];
  app.listCatalog=async(...args)=>{
   window.catalogReads.push(args[0]);
   if(args[0]==='list'){
    window.moving=args[3];await new Promise(resolve=>{window.finishReading=resolve});
   }
   return read(...args);
  };
 });
 await button(p,'移动任务').tap();await p.waitForFunction(()=>window.moving);
 await p.goBack();await button(p,'移动任务').waitFor();
 assert.ok(await p.evaluate(()=>{window.finishReading();return window.moving.aborted}));
 await button(p,'返回').tap();await hideDialog(p);
 assert.deepEqual(await p.evaluate(()=>window.catalogReads),['list']);
},phone));

test('手机移动任务能检索第 101 个以后的清单，预览回到可视区域',()=>localWorkspace(async p=>{
 const target=await manyLists(p);await settled(p);
 await opened(p,title).tap();await button(p,'移动任务').tap();
 const region=p.getByRole('region',{name:'目标清单'});
 await button(region,'加载更多清单').tap();await button(region,'加载更多清单').tap();
 await button(region,target.name).tap();
 const dest=p.locator('.phone-move-preview strong');await dest.waitFor();
 assert.ok(await dest.evaluate(node=>node.getBoundingClientRect().top>=0));
 await field(p,'搜索清单').fill(' ａｂＣ ');
 assert.equal(await region.getByRole('button').count(),1);
 assert.equal(await button(region,target.name).getAttribute('aria-pressed'),'true');
 await button(p,'移动').tap();await button(p,'移动任务').getByText(target.name).waitFor();
 const saved=await p.evaluate(id=>window.fixture.app.listTasks(id),target.id);
 assert.deepEqual(saved.map(task=>task.title),[title]);
},{...phone,viewport:{width:320,height:568}}));
