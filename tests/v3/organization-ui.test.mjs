import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';
import {waitForState} from './fixtures/wait-for-state.mjs';

const button=(root,name)=>root.getByRole('button',{name,exact:true});
const combo=(root,name)=>root.getByRole('combobox',{name,exact:true});
const reload=async page=>{
 await page.reload();
 await page.waitForFunction(()=>window.fixture||window.fixtureError);
 assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
 await page.locator('.task-body').first().waitFor();
};
const choose=async(page,root,label,name)=>{
 await combo(root,label).click();
 await page.getByRole('option',{name,exact:true}).click();
};
const listAction=async(page,name)=>{
 const side=page.locator('.sidebar');
 await button(side,'工作项目').hover();
 await button(side,'清单操作 工作项目').click();
 await page.getByRole('menuitem',{name,exact:true}).click();
};
const readList=(page,id)=>page.evaluate(async id=>{
 const {app}=window.fixture;
 return {list:await app.find(id),tasks:await app.listTasks(id),pending:(await app.syncState()).pendingCount};
},id);

test('移动清单重试第二页、跨页选择、重开和移出文件夹均保留原任务',()=>localWorkspace(async page=>{
 const {listId,target}=await page.evaluate(async()=>{
  const {app}=window.fixture;
  const list=(await app.listCatalog('list')).find(r=>r.name==='工作项目');
  for(let start=0;start<100;start+=50){
   const rows=Array.from({length:50},(_,i)=>({type:'folder.create',id:'c0000000-0000-4000-8000-'+String(start+i).padStart(12,'0'),name:'目录 '+(start+i)}));
   await app.executeTransaction(rows,await app.catalogVersion());
  }
  const target='f0000000-0000-4000-8000-000000000101';
  await app.execute({type:'folder.create',id:target,name:'第二页文件夹'});
  const read=app.listCatalog;
  let fail=true;
  app.listCatalog=async(...args)=>{
   if(fail&&args[0]==='folder'&&args[2]){fail=false;throw Error('文件夹分页读取失败')}
   return read(...args);
  };
  return {listId:list.id,target};
 });
 const initial=await readList(page,listId);
 await button(page,'下页文件夹').waitFor();
 assert.equal(await button(page,'第二页文件夹').count(),0);
 await listAction(page,'移动到文件夹');
 const dialog=page.getByRole('dialog',{name:'移动清单',exact:true});
 await dialog.getByRole('alert').filter({hasText:'文件夹分页读取失败'}).waitFor();
 assert.ok(await button(dialog,'保存分类').isDisabled());
 assert.equal(await combo(dialog,'所属文件夹').count(),0);
 await button(dialog,'重新读取文件夹').click();
 await choose(page,dialog,'所属文件夹','第二页文件夹');
 await button(dialog,'保存分类').click();await dialog.waitFor({state:'hidden'});
 const nested=page.locator('#folder-content-'+target);
 await button(nested,'工作项目').waitFor();
 await reload(page);await button(nested,'工作项目').waitFor();
 assert.deepEqual(await readList(page,listId),{...initial,list:{...initial.list,folderId:target,revision:'2'},pending:initial.pending+1});
 await listAction(page,'移动到文件夹');
 await combo(dialog,'所属文件夹').waitFor();
 assert.equal(await combo(dialog,'所属文件夹').getAttribute('data-value'),target);
 assert.ok(await button(dialog,'保存分类').isDisabled());
 await choose(page,dialog,'所属文件夹','无');
 await button(dialog,'保存分类').click();await dialog.waitFor({state:'hidden'});
 await button(page.locator('.sidebar'),'工作项目').waitFor();
 assert.deepEqual(await readList(page,listId),{...initial,list:{...initial.list,revision:'3'},pending:initial.pending+2});
}));

test('本机归档和恢复只调整清单导航，跨重载保留全部任务且不提交命令',()=>localWorkspace(async page=>{
 const id=await page.evaluate(async()=>(await window.fixture.app.listCatalog('list')).find(l=>l.name==='工作项目').id);
 const before=await readList(page,id);
 assert.ok(before.tasks.length>0);
 await listAction(page,'本机归档清单');
 const archived=button(page.locator('#archive-content'),'工作项目');
 await archived.waitFor();
 await waitForState(page,id=>{
  const key=Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-sidebar-v1'));
  return key&&JSON.parse(localStorage.getItem(key)).archived.includes(id);
 },id);
 await reload(page);await archived.waitFor();
 assert.deepEqual(await readList(page,id),before);
 await listAction(page,'恢复清单导航');
 await archived.waitFor({state:'hidden'});
 await button(page.locator('.sidebar'),'工作项目').waitFor();
 await waitForState(page,id=>{
  const key=Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-sidebar-v1'));
  return key&&!JSON.parse(localStorage.getItem(key)).archived.includes(id);
 },id);
 await reload(page);
 await button(page.locator('.sidebar'),'工作项目').waitFor();
 assert.equal(await archived.count(),0);
 assert.deepEqual(await readList(page,id),before);
}));

test('清单六项默认属性可重开，分组失效后单独解除并按清单重置',()=>localWorkspace(async page=>{
 const settings=page.getByRole('dialog',{name:'设置与数据管理',exact:true});
 const openDefaults=async()=>{
  await button(settings.getByRole('navigation',{name:'设置分类'}),'任务默认属性').click();
  await combo(settings,'默认分组').waitFor();
 };
 const saved=()=>page.evaluate(()=>{
  const key=Object.keys(localStorage).find(k=>k.endsWith(':todo-v3-task-defaults-v1'));
  return JSON.parse(localStorage.getItem(key));
 });
 const {listId,sectionId}=await page.evaluate(async()=>{
  const {app}=window.fixture;
  const list=(await app.listCatalog('list')).find(l=>l.name==='工作项目');
  const sectionId=crypto.randomUUID();
  await app.execute({type:'section.create',id:sectionId,listId:list.id,name:'默认阅读组'});
  return {listId:list.id,sectionId};
 });
 await reload(page);await openDefaults();
 await choose(page,settings,'默认优先级','低优先级');
 const untouched=await saved();
 await choose(page,settings,'配置清单','工作项目');
 for(const [name,value] of [['默认预计分钟','85'],['默认积分','-9']]){
  const field=settings.getByLabel(name,{exact:true});
  await field.fill(value);await field.press('Enter');
 }
 await choose(page,settings,'默认优先级','中优先级');
 await choose(page,settings,'默认计划日期','明天');
 await settings.getByLabel('默认提醒时间',{exact:true}).fill('13:45');
 await choose(page,settings,'默认分组','默认阅读组');
 const expected={duration:85,points:-9,priority:2,date:'tomorrow',reminderTime:'13:45'};
 assert.deepEqual(await saved(),{...untouched,[listId]:{...expected,sectionId}});
 await page.evaluate(id=>window.fixture.app.execute({type:'section.delete',id,baseRevision:'1'}),sectionId);
 const before=await readList(page,listId);
 await reload(page);
 const desktop=page.viewportSize().width>860;
 const input=page.getByRole('textbox',{name:'新任务名称',exact:true});
 if(desktop){
  await button(settings,'关闭').click();await settings.waitFor({state:'hidden'});
  await button(page.locator('.sidebar'),'工作项目').click();
  await page.locator('.task-body').filter({hasText:'检查 V3 索引性能'}).waitFor();
  await input.fill('修复后录入');await input.press('Enter');
  await page.getByRole('alert').filter({hasText:'默认分组已失效'}).waitFor();
  assert.equal(await input.inputValue(),'修复后录入');assert.ok(await input.isEditable());
  assert.deepEqual(await readList(page,listId),before);
  await button(page.locator('.sidebar'),'设置').click();
 }
 await openDefaults();
 await choose(page,settings,'配置清单','工作项目');
 const warning=settings.getByRole('alert').filter({hasText:'默认分组已失效'});
 await warning.waitFor();
 assert.equal(await combo(settings,'默认分组').getAttribute('data-value'),'');
 assert.equal(await settings.getByLabel('默认提醒时间',{exact:true}).inputValue(),'13:45');
 await choose(page,settings,'默认分组','未分组');
 await warning.waitFor({state:'hidden'});
 assert.deepEqual(await saved(),{...untouched,[listId]:expected});
 await button(settings,'恢复此清单默认属性').click();
 assert.deepEqual(await saved(),untouched);
 assert.deepEqual(await readList(page,listId),before);
 if(desktop){
  await button(settings,'关闭').click();await settings.waitFor({state:'hidden'});
  assert.equal(await input.inputValue(),'修复后录入');
  await input.press('Enter');
  await page.locator('.task-body').filter({hasText:'修复后录入'}).waitFor();
  const after=await readList(page,listId);
  assert.equal(after.pending,before.pending+1);
  assert.equal(after.tasks.filter(t=>t.title==='修复后录入'&&t.sectionId===null).length,1);
 }
},{search:'?settings',scenarios:[{viewport:{width:1440,height:1000}},{viewport:{width:390,height:844}}]}));
