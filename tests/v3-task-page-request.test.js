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
  for(const method of ['taskPage','taskWorkspace']){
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

test('五类任务分页在调用前取消均不打开事务，读取中取消不再继续查表',async t=>{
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
