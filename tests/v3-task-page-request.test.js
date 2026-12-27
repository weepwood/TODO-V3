import assert from 'node:assert/strict';
import test from 'node:test';
import {openV3Application} from '../src/services/v3/application.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2027-01-12',at=day+'T09:00:00.000Z';
const list={...base,id:id(1),kind:'list',name:'工作',folderId:null};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'资料 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});

const listQuery=()=>({kind:'list',listId:list.id});
const browse=()=>({kind:'browse',view:'all',day,timeZone:'Asia/Tokyo',text:'',priority:null,listId:null,tagId:null});
async function setup(t,foreground){
 const store=sqliteFixture();
 const rows=[list,{...list,id:id(4),name:'个人'},task(2),task(3),{...task(5),listId:id(4)}];
 const app=await openV3Application(store,identity,{bootstrap:async()=>({workspaceId,cursor:'0',rows})},()=>at,
  foreground?{foreground,exclusive:(_,fn)=>fn(),changed:()=>{}}:undefined);
 const repo=createV3Repository(store,identity);
 t.after(async()=>{await app.dispose();store.destroy()});
 return {app,repo,store,version:await repo.catalogVersion()};
}

for(const entry of ['app','repo']){
 test('任务页及工作台在排队前固定清单、翻页位置和返回的查询 · '+entry,async t=>{
  const reader=(await setup(t))[entry];
  for(const method of ['taskPage','taskWorkspace','taskFeed']){
   const q=listQuery(),started=reader[method](q,1);
   q.listId=id(4);
   const result=await started,first=result.page??result;
   assert.deepEqual(first.rows.map(r=>r.id),[id(2)]);
   if(result.page)assert.deepEqual(result.query,listQuery());
   assert.deepEqual(first.next.query,listQuery());
   const input=listQuery(),token=structuredClone(first.next);
   const pending=reader[method](input,1,token);
   token.anchor=id(3);token.query.listId=id(4);
   const next=await pending;
   assert.deepEqual((next.page??next).rows.map(r=>r.id),[id(3)]);
   const current=await reader[method](input,1);
   input.listId=id(4);
   assert.deepEqual((current.page??current).next.query,listQuery());
  }
 });

 test('日程、下一行动、专注绑定各自使用调用时的筛选条件 · '+entry,async t=>{
  const fixture=await setup(t),reader=fixture[entry];
  const q=browse();
  const results=Promise.all([reader.planningAgenda(q,'all'),reader.nextActionPage(q,fixture.version),reader.focusTaskPicker(q,id(2))]);
  q.text='无匹配';
  const [agenda,actions,picker]=await results;
  for(const page of [agenda,actions,picker]){
   assert.equal(page.status,'ok');
   assert.deepEqual(page.rows.map(r=>r.id).sort(),[id(2),id(3),id(5)]);
  }
  assert.equal(actions.facts.length,3);
  assert.equal(picker.selected.id,id(2));
 });
}

test('在前台队列中等待时保留可取消的信号，取消后不再开始工作台事务',async t=>{
 let hold=false,ready,release;
 const entered=new Promise(resolve=>{ready=resolve}),gate=new Promise(resolve=>{release=resolve});
 const {app,store}=await setup(t,async work=>{if(hold){ready();await gate}return work()});
 const transact=store.transact.bind(store);
 let calls=0;
 store.transact=(...args)=>{calls++;return transact(...args)};
 const c=new AbortController();
 hold=true;
 const waiting=app.taskWorkspace(listQuery(),1,null,undefined,undefined,undefined,c.signal);
 await entered;
 c.abort();release();
 await assert.rejects(waiting,{name:'AbortError'});
 assert.equal(calls,0);
});

test('六类任务分页在调用前取消均不打开事务，读取中取消不再继续查表',async t=>{
 const {store,version}=await setup(t);
 let transactions=0,afterAbort=0,firstScan=0,controller;
 const reader=createV3Repository({transact:(key,mode,work)=>{
  transactions++;
  return store.transact(key,mode,tx=>work({...tx,
   async get(k){
    if(controller.signal.aborted)afterAbort++;
    return tx.get(k);
   },
   async scan(...args){
    if(controller.signal.aborted)afterAbort++;
    const page=await tx.scan(...args);
    if(!controller.signal.aborted){controller.abort();firstScan++}
    return page;
   }
  }));
 }},identity);
 const reads=[
  signal=>reader.taskPage(listQuery(),1,null,signal),
  signal=>reader.taskFeed(listQuery(),1,null,undefined,signal),
  signal=>reader.taskWorkspace(listQuery(),1,null,undefined,undefined,undefined,signal),
  signal=>reader.planningAgenda(browse(),'all',null,signal),
  signal=>reader.nextActionPage(browse(),version,null,signal),
  signal=>reader.focusTaskPicker(browse(),id(2),null,signal)
 ];
 controller=new AbortController();controller.abort();
 for(const read of reads)await assert.rejects(read(controller.signal),{name:'AbortError'});
 assert.equal(transactions,0);
 for(const read of reads){
  controller=new AbortController();
  await assert.rejects(read(controller.signal),{name:'AbortError'});
 }
 assert.equal(firstScan,reads.length);
 assert.equal(afterAbort,0);
});

for(const entry of ['app','repo']){
 test('默认清单优先可用收集箱，显式选择优先且读取前固定归档范围 · '+entry,async t=>{
  const {app,repo}=await setup(t),reader=entry==='app'?app:repo;
  const create=(id,name)=>app.execute({type:'list.create',id,name});
  const initial=await reader.taskWorkspace(null);
  assert.equal(initial.selectedList.id,list.id);
  await create(id(21),'  InBox ');
  assert.equal((await reader.taskWorkspace(null)).selectedList.id,id(21));
  await create(id(33),'收集箱');
  const archived=[id(21)];
  const load=()=>reader.taskWorkspace(null,50,null,undefined,undefined,undefined,undefined,archived);
  const first=load();archived.push(id(33));
  assert.equal((await first).selectedList.id,id(33));
  assert.equal((await load()).selectedList.id,list.id);
  archived.push(list.id);
  assert.equal((await load()).selectedList.id,id(4));
  archived.push(id(4));
  const empty=await load();assert.equal(empty.query,null);assert.equal(empty.page,null);
  assert.deepEqual((await reader.taskWorkspace(listQuery(),50,null,undefined,undefined,undefined,undefined,archived)).query,listQuery());
 });
}

async function pageFixture(t,rows){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity);
 await repo.bootstrap({workspaceId,cursor:'0',rows});
 const via=adapt=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(adapt(tx)))},identity);
 const mismatched=(idToMove,newId)=>via(tx=>({...tx,async get(k){
  const raw=await tx.get(k);
  return k==='view:'+idToMove?JSON.stringify({...JSON.parse(raw),id:newId}):raw;
 }}));
 return {repo,via,mismatched,version:await repo.catalogVersion()};
}

async function sidebar(t){
 const folder={...base,id:id(2),kind:'folder',name:'工作区'};
 const tag={...base,id:id(3),kind:'tag',name:'优先'};
 const section={...base,id:id(4),kind:'section',name:'分组',listId:list.id};
 const smart={...base,id:id(5),kind:'smart-list',name:'快速查看',archived:false,filter:{view:'all',priority:null,listId:null,tagId:null,text:''}};
 const rows=[{...list,folderId:folder.id},folder,tag,section,smart,{...list,id:id(8),name:'个人'},
  {...task(6),tagIds:[tag.id],sectionId:section.id},{...task(7),dependsOn:[id(6)]},{...task(9),listId:id(8)}];
 const {repo,via}=await pageFixture(t,rows);
 return {repo,via,rows,smartQuery:{kind:'smart',id:smart.id,day,timeZone:'UTC'}};
}

test('工作台只读一次已在目录的清单、智能清单和页面内的依赖',async t=>{
 const {repo,via,smartQuery}=await sidebar(t);
 for(const q of [null,listQuery(),smartQuery]){
  const count=new Map();
  const reader=via(tx=>({...tx,get(k){
   if(k.startsWith('view:'))count.set(k,(count.get(k)??0)+1);
   return tx.get(k);
  }}));
  const result=await reader.taskWorkspace(q);
  assert.deepEqual(result,await repo.taskWorkspace(q));
  assert.equal(result.rowBlocked[id(7)],true);
  assert.equal(result.rowSections[0].id,id(4));
  for(const [key,n] of count)assert.equal(n,1,key);
 }
});

test('目录外的清单、目录项及任务分组必须匹配请求的标识',async t=>{
 const {via,rows,smartQuery}=await sidebar(t);
 for(const n of [1,2,3,4,5]){
  const current=rows.find(row=>row.id===id(n));
  const reader=via(tx=>({...tx,
   scan:(prefix,...args)=>prefix==='view-kind:'+current.kind+':'?Promise.resolve([]):tx.scan(prefix,...args),
   get:k=>k==='view:'+current.id?Promise.resolve(JSON.stringify({...current,id:id(99)})):tx.get(k)
  }));
  const queries=n===1?[listQuery(),browse()]:[n===5?smartQuery:listQuery()];
  for(const q of queries)await assert.rejects(reader.taskWorkspace(q),/identity/,current.kind);
 }
});

test('同一分组在一页内被不同清单引用时拒绝显示错位的分组名',async t=>{
 const {via}=await sidebar(t);
 const reader=via(tx=>({...tx,async get(k){
  const value=await tx.get(k);
  if(k!=='view:'+id(9))return value;
  return JSON.stringify({...JSON.parse(value),sectionId:id(4)});
 }}));
 await assert.rejects(reader.taskWorkspace(browse()),/invalid row section/);
});

test('手机与桌面的清单名、依赖及检查进度一致，手机跳过侧栏并避免重复读取目录',async t=>{
 const {repo,via}=await sidebar(t);
 const scans=[],gets=[];
 const reader=via(tx=>({...tx,
  async scan(prefix,...args){scans.push(prefix);return tx.scan(prefix,...args)},
  async get(k){gets.push(k);return tx.get(k)}
 }));
 let token=null;
 const seen=[];
 do{
  gets.length=0;scans.length=0;
  const page=await reader.taskFeed(browse(),1,token);
  const full=await repo.taskWorkspace(browse(),1,token);
  for(const key of ['page','rowChecklist','rowBlocked','viewVersion','cursor','rejection','pendingCount','query']){
   assert.deepEqual(page[key],full[key],key);
  }
  for(const row of page.page.rows){
   seen.push(row.id);
   assert.deepEqual(page.rowLists.find(r=>r.id===row.listId),full.rowLists.find(r=>r.id===row.listId));
  }
  assert.deepEqual(scans.filter(k=>k.startsWith('view-kind:')),token?[]:['view-kind:list:']);
  assert.equal(gets.filter(k=>k==='meta').length,1);
  assert.deepEqual(page.lists,token?[]:full.lists);
  assert.equal(gets.some(key=>[id(2),id(3),id(4),id(5)].map(id=>'view:'+id).includes(key)),false);
  if(!token)assert.equal(page.nextList,full.nextList);
  token=page.page.next;
 }while(token);
 assert.deepEqual(seen.sort(),[id(6),id(7),id(9)]);
});

test('轻量任务续页遇到写入返回重启标记，页外依赖和清单按实体身份读取',async t=>{
 const {repo,via}=await sidebar(t);
 const first=await repo.taskFeed(browse(),1);
 assert.ok(first.page.next);
 for(const n of [1,6]){
  const reader=via(tx=>({...tx,async get(k){
   const raw=await tx.get(k);
   return k==='view:'+id(n)?JSON.stringify({...JSON.parse(raw),id:id(99)}):raw;
  }}));
  await assert.rejects(reader.taskFeed(browse(),1,first.page.next),/identity|invalid page anchor/);
 }
 // Task 6 is both the continuation anchor and task 7's dependency.
 // Keep the anchor valid and inject a mismatch only for the latter.
 let reads=0;
 const blocked=via(tx=>({...tx,async get(k){
  const raw=await tx.get(k);
  return k==='view:'+id(6)&&++reads===2?JSON.stringify({...JSON.parse(raw),id:id(99)}):raw;
 }}));
 await assert.rejects(blocked.taskFeed(browse(),1,first.page.next),/identity/);
 await repo.execute(id(50),{type:'list.create',id:id(51),name:'改变版本'},at);
 const next=await repo.taskFeed(browse(),1,first.page.next);
 assert.equal(next.page.status,'restart');
 assert.equal(next.viewVersion,next.page.viewVersion);
 assert.deepEqual(next.rowLists,[]);assert.deepEqual(next.rowChecklist,{});
});

test('手机空搜索只按标识读取选中的清单与标签，名称属于同一个版本',async t=>{
 const {via}=await sidebar(t);
 const scans=[],gets=[];
 const reader=via(tx=>({...tx,
  scan:(prefix,...args)=>{scans.push(prefix);return tx.scan(prefix,...args)},
  get:k=>{gets.push(k);return tx.get(k)}
 }));
 const query={...browse(),listId:id(1),tagId:id(3),text:'无结果'};
 const result=await reader.taskFeed(query);
 assert.deepEqual(result.page.rows,[]);
 assert.equal(result.filterList.id,id(1));assert.equal(result.filterTag.name,'优先');
 assert.equal(gets.filter(k=>k==='view:'+id(1)).length,1);
 assert.equal(gets.filter(k=>k==='view:'+id(3)).length,1);
 assert.ok(!scans.includes('view-kind:tag:'));
 await assert.rejects(reader.taskFeed({...query,tagId:id(2)}),/invalid filter tag/);
 await assert.rejects(reader.taskFeed({...query,listId:id(2)}),/invalid filter list/);
});
