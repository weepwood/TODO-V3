import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical,transactionCommand} from '../src/core/v3/contracts.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const scope=canonical([workspaceId,deviceId,'1']);
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2027-01-12T09:00:00.000Z',operationId=id(900);
const list={...base,kind:'list',id:id(1),name:'工作',folderId:null};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:5,occurrence:null,title:'任务 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const receipt={...identity,operationId,status:'accepted',cursor:'1',reason:null,entityRevision:'2'};
const frame=changes=>({workspaceId,from:'0',to:'1',changes});

async function setup(t,projection,rows){
 const store=sqliteFixture(),writes=[];
 t.after(()=>store.destroy());
 const repo=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn({...tx,
  put(k,v){writes.push(k);return tx.put(k,v)},
  remove(k){writes.push(k);return tx.remove(k)}
 }))},identity,{projection});
 await repo.bootstrap({workspaceId,cursor:'0',rows:[list,...rows]});
 async function maintain(){
  for(const name of ['maintainStatisticsAggregate','maintainListStatisticsAggregate','maintainPartitions','maintainEvidence','maintainReviewReport']){
   let n=0;
   while(!await repo[name](32))assert.ok(++n<100);
  }
 }
 async function run(fn){
  writes.length=0;
  await fn(repo);
  const image=await store.transact(scope,'readonly',tx=>tx.scan(''));
  return {image,slots:writes.filter(k=>k.startsWith('view:')),writes:writes.length};
 }
 return {repo,store,maintain,run};
}

test('本机编辑和排程与确认数据完全一致时不重复写投影，提交和回执两种次序均与完整回放一致',async t=>{
 for(const size of [1,2,50])for(const first of ['receipt','frame']){
  const rows=Array.from({length:size},(_,i)=>task(i+10));
  const participants=await Promise.all(['incremental','full'].map(p=>setup(t,p,rows)));
  const both=async fn=>{
   const [fast,full]=await Promise.all(participants.map(p=>p.run(fn)));
   assert.deepEqual(fast.image,full.image);
   return {fast,full};
  };
  for(const p of participants)await p.maintain();
  const commands=rows.map((r,i)=>i%2
   ?{type:'task.schedule',id:r.id,baseRevision:'1',start:{kind:'date',date:'2027-01-17'},deadline:null,durationMinutes:25}
   :{type:'task.edit',id:r.id,baseRevision:'1',patch:{title:'新标题 '+i,notes:'已修改'}});
  const command=size===1?commands[0]:transactionCommand(commands);
  await both(r=>r.execute(operationId,command,at));
  const changes=await Promise.all(rows.map(row=>participants[0].repo.find(row.id)));
  const callbacks={receipt:r=>r.receiveReceipt(receipt),frame:r=>r.receiveCommit(frame(changes))};
  const earlier=await both(callbacks[first]);
  if(first==='frame')assert.deepEqual(earlier.fast.slots,[]);
  const {fast,full}=await both(callbacks[first==='frame'?'receipt':'frame']);
  assert.deepEqual(fast.slots,[]);
  assert.equal(full.slots.length,2*size);
  assert.ok(fast.writes<full.writes);
  for(const p of participants)assert.equal((await p.repo.status()).pending.length,0);
 }
});

test('确认内容有差异、索引未就绪、统计依赖专注记录时，保留重建和待修复队列',async t=>{
 for(const mode of ['different','building','focus','other-pending']){
  const row=task(5),second=task(6);
  const timer={...base,id:id(20),kind:'focus',taskId:row.id,ownerDeviceId:deviceId,startedAt:at,endedAt:'2027-01-12T09:10:00.000Z',status:'finished'};
  const rows=mode==='focus'?[row,second,timer]:[row,second];
  const results=[];
  for(const projection of ['incremental','full']){
   const p=await setup(t,projection,rows);
   await p.maintain();
   const edit=r=>({type:'task.edit',id:r.id,baseRevision:'1',patch:{title:'本机编辑'}});
   await p.repo.execute(operationId,edit(row),at);
   if(mode==='other-pending')await p.repo.execute(id(901),edit(second),at);
   const next=await p.repo.find(row.id);
   if(mode==='different')next.title='服务器返回的实际标题';
   await p.repo.receiveReceipt(receipt);
   if(mode==='building')await p.store.transact(scope,'readwrite',tx=>tx.remove('view-review-ready'));
   const result=await p.run(r=>r.receiveCommit(frame([next])));
   assert.ok(result.slots.includes('view:'+row.id),mode);
   if(mode==='focus'){
    const records=new Map(result.image);
    assert.ok(records.has('view-list-aggregate:move:'+row.id));
    assert.ok(records.has('view-p3-aggregate:queue:'+row.id));
   }
   assert.deepEqual(await p.repo.find(row.id),next);
   results.push(result.image);
  }
  assert.deepEqual(...results);
 }
});

test('本机内容相同也要复核任务索引，回执写入失败后可重试并修复缺项',async t=>{
 const row=task(5);
 for(const prefix of ['view-list:','view-active:']){
  const p=await setup(t,'incremental',[row]);
  await p.repo.execute(operationId,{type:'task.edit',id:row.id,baseRevision:'1',patch:{priority:1}},at);
  const saved=await p.repo.find(row.id);
  await p.repo.receiveCommit(frame([saved]));
  const k=prefix+row.listId+':'+row.sortKey+':'+row.id;
  await p.store.transact(scope,'readwrite',tx=>tx.remove(k));
  const inspect=()=>p.store.transact(scope,'readonly',tx=>tx.scan(''));
  const before=await inspect();
  p.store.failNext();
  await assert.rejects(p.repo.receiveReceipt(receipt),/injected/);
  assert.deepEqual(await inspect(),before);
  const settled=await p.run(r=>r.receiveReceipt(receipt));
  assert.ok(settled.slots.includes('view:'+row.id));
  assert.deepEqual(await p.repo.listActiveTasks(list.id),[saved]);
  assert.deepEqual(await p.repo.listTasks(list.id),[saved]);
 }
});
