import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical} from '../src/core/v3/contracts.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2027-01-12',at=day+'T09:00:00.000Z';
const list={...base,id:id(1),kind:'list',name:'项目',folderId:null},other={...list,id:id(2),name:'个人'};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'任务 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const a=task(3),b=task(4),update={...a,title:'确认版本',revision:'2'};
const commit=(...changes)=>({workspaceId,from:'0',to:'1',changes});
const series={...base,id:id(6),kind:'series',listId:list.id,title:'交付',notes:'',priority:0,frequency:'completion',interval:2,startsOn:day,endsOn:null,archived:false};
const occurrence=(n,prev)=>({...task(n),status:'completed',completedAt:at,start:{kind:'date',date:day},
 occurrence:{seriesId:series.id,day,ruleRevision:'1',mode:'completion',previousId:prev===null?null:id(prev),completedOn:day}});

async function setup(t,initial=[list,other,a,b]){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const repo=createV3Repository(store,identity);
 if(initial)await repo.bootstrap({workspaceId,cursor:'0',rows:initial});
 const via=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},identity);
 const snapshot=()=>store.transact(canonical([workspaceId,deviceId,'1']),'readonly',tx=>tx.scan(''));
 return {repo,via,snapshot};
}

test('完成后重复任务形成闭环时，完整导入与增量提交都拒绝，回滚后能接收有效链',async t=>{
 const ring=[occurrence(10,12),occurrence(11,10),occurrence(12,11)];
 const {repo:fresh}=await setup(t,null);
 await assert.rejects(fresh.bootstrap({workspaceId,cursor:'1',rows:[list,series,...ring]}),/occurrence chain cycle/);
 const {repo,snapshot}=await setup(t,[list,series]);
 const before=await snapshot();
 await assert.rejects(repo.receiveCommit(commit(...ring)),/occurrence chain cycle/);
 assert.deepEqual(await snapshot(),before);
 await repo.receiveCommit(commit(occurrence(12,11),occurrence(11,10),occurrence(10,null)));
 assert.equal((await repo.find(id(12))).occurrence.previousId,id(11));
});

test('增量提交在入队时固定游标及嵌套内容，事务中外部修改不影响确认结果',async t=>{
 for(const when of ['queued','reading']){
  const {repo,via}=await setup(t),frame=commit(structuredClone(update));
  const change=()=>{frame.to='99';frame.changes[0].title='外部修改';frame.changes[0].tagIds.push(id(999))};
  const receiver=via(tx=>({...tx,async get(k){
   const result=await tx.get(k);
   if(when==='reading'&&k==='confirmed:'+a.id)change();
   return result;
  }}));
  const pending=receiver.receiveCommit(frame);
  if(when==='queued')change();
  await pending;
  assert.equal((await repo.status()).cursor,'1');
  assert.deepEqual(await repo.findConfirmed(a.id),update);
  assert.deepEqual(await repo.find(a.id),update);
 }
});

test('增量提交检查旧记录和依赖的存储身份，拒绝同类型错误实体并保留原游标',async t=>{
 const {via,snapshot,repo}=await setup(t);
 const before=await snapshot();
 for(const [row,wrong] of [[a,b],[list,other]]){
  const reader=via(tx=>({...tx,get:k=>k==='confirmed:'+row.id?JSON.stringify(wrong):tx.get(k)}));
  await assert.rejects(reader.receiveCommit(commit(update)),/confirmed row identity/);
  assert.deepEqual(await snapshot(),before);
 }
 await repo.receiveCommit(commit(update));
 assert.deepEqual(await repo.findConfirmed(a.id),update);
});

test('状态配置变更和永久删除共用分页核对，最后一页残留引用会阻止整个提交',async t=>{
 const deleted={...a,status:'deleted',deletedAt:at,revision:'2'};
 const retired={...base,id:a.id,kind:'task-tombstone',revision:'3'};
 const changed={...list,revision:'2',statusConfig:{rows:[],defaultId:null}};
 const tail={...task(999),dependsOn:[a.id]};
 const rows=[list,deleted,...Array.from({length:409},(_,i)=>task(20+i)),tail];
 const {repo,via,snapshot}=await setup(t,rows);
 const before=await snapshot(),keys=[];
 const reader=via(tx=>({...tx,async scan(prefix,limit,after){
  if(prefix!=='confirmed:')return tx.scan(prefix,limit,after);
  assert.ok(Number.isInteger(limit)&&limit>0&&limit<=201);
  const page=await tx.scan(prefix,limit,after);
  keys.push(...page.map(([k])=>k));
  return page;
 }}));
 await assert.rejects(reader.receiveCommit(commit(changed,retired)),/retirement leaves live reference/);
 assert.deepEqual(await snapshot(),before);
 keys.length=0;
 const detach={...tail,dependsOn:[],revision:'2'};
 await reader.receiveCommit(commit(changed,retired,detach));
 assert.deepEqual(keys,rows.map(r=>'confirmed:'+r.id).sort());
 assert.deepEqual(await repo.findConfirmed(a.id),retired);
 assert.deepEqual(await repo.find(tail.id),detach);
});

test('存量扫描拒绝错位的记录和重复页，未写入游标或配置',async t=>{
 const {via,snapshot}=await setup(t);
 const before=await snapshot(),changed={...list,revision:'2',statusConfig:{rows:[],defaultId:null}};
 for(const mode of ['identity','order']){
  const reader=via(tx=>({...tx,async scan(prefix,...args){
   const page=await tx.scan(prefix,...args);
   if(prefix!=='confirmed:')return page;
   if(mode==='order')return [page[0],...page];
   return page.map(([k,v])=>[k,k==='confirmed:'+a.id?JSON.stringify(b):v]);
  }}));
  await assert.rejects(reader.receiveCommit(commit(changed)),/confirmed row identity|confirmed.*order/);
  assert.deepEqual(await snapshot(),before);
 }
});

test('整次提交共用传递依赖图，同一条长链不随修改任务数量重复读取',async t=>{
 const chain=Array.from({length:300},(_,i)=>({...task(1000+i),dependsOn:i?[id(999+i)]:[]}));
 const last=chain.at(-1);
 const leaves=Array.from({length:40},(_,i)=>({...task(2000+i),dependsOn:[last.id]}));
 const {repo,via}=await setup(t,[list,...chain,...leaves]);
 const reads=new Map();
 const receiver=via(tx=>({...tx,async get(k){
  if(k.startsWith('confirmed:'))reads.set(k,(reads.get(k)??0)+1);
  return tx.get(k);
 }}));
 const updated=leaves.map(row=>({...row,title:row.title+' 更新',revision:'2'}));
 await receiver.receiveCommit(commit(...updated));
 for(const row of chain)assert.equal(reads.get('confirmed:'+row.id),1,row.title);
 assert.ok(reads.get('confirmed:'+list.id)<=2);
 for(const row of updated)assert.deepEqual(await repo.findConfirmed(row.id),row);
});

test('增量关系检查兼顾已存记录、当前帧和每个直接引用，失败后仍能在原游标重试',async t=>{
 const old={...a,parentId:b.id},last={...task(70),dependsOn:[old.id]};
 const {repo,snapshot}=await setup(t,[list,old,b,last]);
 const before=await snapshot();
 const replace={...b,revision:'2'};
 for(const [frame,reason] of [
  [commit({...replace,dependsOn:[last.id]}),/relationship-cycle/],
  [commit({...replace,parentId:id(72)}, {...task(72),dependsOn:[old.id]}),/relationship-cycle/],
  [commit({...replace,dependsOn:[id(404)]}),/task-link-not-found/],
  [commit({...replace,parentId:list.id}),/task-link-not-found/],
  [commit({...replace,dependsOn:[id(72)]},{...task(72),tagIds:[list.id]}),/tag-not-found/],
  [commit({...replace,parentId:id(72)},{...task(72),listId:id(404)}),/list-not-found/]
 ]){
  await assert.rejects(repo.receiveCommit(frame),reason);
  assert.deepEqual(await snapshot(),before);
 }
 const moved={...old,revision:'2',parentId:null};
 await repo.receiveCommit(commit({...replace,dependsOn:[last.id]},moved));
 assert.equal((await repo.status()).cursor,'1');
 assert.deepEqual(await repo.findConfirmed(old.id),moved);
});

test('依赖图深层的实体错位不能被共享引用或之前成功的检查掩盖',async t=>{
 const chain=Array.from({length:40},(_,i)=>({...task(900+i),dependsOn:i?[id(899+i)]:[]}));
 const {repo,via,snapshot}=await setup(t,[list,a,b,...chain]);
 const prior=await snapshot();
 const changes=[a,b].map(row=>({...row,revision:'2',dependsOn:[chain.at(-1).id]}));
 const wrong=via(tx=>({...tx,get:k=>k==='confirmed:'+chain[1].id?JSON.stringify(chain[2]):tx.get(k)}));
 await assert.rejects(wrong.receiveCommit(commit(...changes)),/confirmed row identity/);
 assert.deepEqual(await snapshot(),prior);
 await repo.receiveCommit(commit(...changes));
 assert.deepEqual(await repo.findConfirmed(b.id),changes[1]);
});
const running={...base,kind:'focus',id:id(990),ownerDeviceId:deviceId,taskId:a.id,startedAt:at,status:'running',endedAt:null};
const end=day+'T09:15:00.000Z';
const finished={...running,revision:'2',status:'finished',endedAt:end};
const restarted={...running,id:id(991),taskId:b.id,startedAt:end};

test('切换专注时新计时先到和旧计时先到产生一致的投影、活动索引和游标',async t=>{
 let reference;
 for(const status of ['finished','cancelled']){
  for(const reverse of [false,true]){
   const {repo,snapshot}=await setup(t,[list,a,b,running]);
   const old={...finished,status};
   await repo.receiveCommit(commit(...(reverse?[restarted,old]:[old,restarted])));
   assert.deepEqual(await repo.findConfirmed(running.id),old);
   assert.deepEqual(await repo.find(restarted.id),restarted);
   const image=await snapshot();
   for(const prefix of ['view-business:','confirmed-business:']){
    assert.equal(JSON.parse(new Map(image).get(prefix+'focus:running')),restarted.id);
   }
   assert.equal((await repo.status()).cursor,'1');
   if(reverse)assert.deepEqual(image,reference);
   else reference=image;
  }
 }
});

test('同一提交不能留下多个运行中的专注计时，失败不影响旧计时或妨碍重试',async t=>{
 const {repo,snapshot}=await setup(t,[list,a,b,running]);
 const before=await snapshot(),duplicate={...restarted,id:id(992)};
 for(const changes of [[restarted],[finished,restarted,duplicate],[restarted,duplicate,finished],[restarted,finished,duplicate]]){
  await assert.rejects(repo.receiveCommit(commit(...changes)),/duplicate business identity/);
  assert.deepEqual(await snapshot(),before);
 }
 await repo.receiveCommit(commit(restarted,finished));
 assert.equal((await repo.find(running.id)).status,'finished');
});

test('专注、休息和习惯入账以任意次序到达，回执先后均可完成同一次切换',async t=>{
 const h={...base,id:id(555),kind:'habit',name:'阅读',mode:'quantity',target:30,unit:'分钟',archived:false};
 const cycle={focusMinutes:1,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2,phase:'focus',round:1};
 const start={...running,taskId:null,targetMinutes:1,cycle,habitBinding:{habitId:h.id,day}};
 const due=Date.parse(at)+60_000,when=new Date(due).toISOString();
 for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]])for(const receiptFirst of [false,true]){
  const {repo}=await setup(t,[list,a,h,start]);
  const {command}=await repo.focusCycleCandidate(due,id(992));
  const request=await repo.execute(id(600),command,when);
  const rows=await Promise.all([start.id,command.credit.checkinId,command.nextId].map(k=>repo.find(k)));
  const receipt={...identity,operationId:request.operationId,status:'accepted',cursor:'1',reason:null,entityRevision:'2'};
  if(receiptFirst)await repo.receiveReceipt(receipt);
  await repo.receiveCommit(commit(...order.map(i=>rows[i])));
  if(!receiptFirst)await repo.receiveReceipt(receipt);
  assert.deepEqual(await repo.status(),{cursor:'1',pending:[]});
  for(const r of rows){
   assert.deepEqual(await repo.findConfirmed(r.id),r);
   assert.deepEqual(await repo.find(r.id),r);
  }
  assert.equal(rows[1].amount,1);
  assert.equal(rows[2].cycle.phase,'break');
  assert.equal((await repo.focusClockState()).id,rows[2].id);
  await repo.receiveReceipt(receipt);
  assert.equal((await repo.find(rows[1].id)).amount,1);
 }
});
