import assert from 'node:assert/strict';
import test from 'node:test';
import {canonical} from '../src/core/v3/contracts.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const scope=canonical([workspaceId,deviceId,'1']);
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2027-01-12T09:00:00.000Z',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const list={...base,id:id(1),kind:'list',name:'工作',folderId:null};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:3,occurrence:null,title:'资料 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const completed=n=>({...task(n),status:'completed',completedAt:at});
const focus=n=>({...base,id:id(n),kind:'focus',taskId:id(2),ownerDeviceId:deviceId,startedAt:at,
 endedAt:'2027-01-12T09:01:00.001Z',status:'finished'});
const tasks=Array.from({length:210},(_,i)=>i%2?completed(i+2):task(i+2));
const rows=[list,...tasks,focus(450),focus(451)];
const input={workspaceId,cursor:'1',rows};
const overview=async repo=>repo.statisticsOverview('2027-01-15',zone,await repo.catalogVersion());

function setup(t){
 const store=sqliteFixture();
 t.after(()=>store.destroy());
 const via=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(wrap(tx)))},identity);
 const snapshot=()=>store.transact(scope,'readonly',tx=>tx.scan(''));
 return {store,repo:createV3Repository(store,identity),via,snapshot};
}

test('全量导入按批计算统计和积分，构建新映像不逐个查询旧正文和聚合状态',async t=>{
 const {store,via,repo}=setup(t);
 const calls={view:0,state:0,totals:0,wallet:0,writes:0};
 const importer=via(tx=>({...tx,
  get(k){
   if(k.startsWith('view:'))calls.view++;
   if(k.endsWith('aggregate-state'))calls.state++;
   if(k==='view-aggregate:totals')calls.totals++;
   if(k==='wallet:balance')calls.wallet++;
   return tx.get(k);
  },
  put(k,v){if(k==='wallet:balance')calls.writes++;return tx.put(k,v)},
 }));
 await importer.bootstrap(input);
 assert.deepEqual(calls,{view:0,state:0,totals:3,wallet:0,writes:1});
 store.close();store.reopen();
 const report=await overview(repo);
 assert.equal(report.active,210);assert.equal(report.pending,105);assert.equal(report.balance,315);
 for(const [key,total] of Object.entries({completed:105,focusCount:2,focusMs:120002})){
  assert.equal(report.days.reduce((n,day)=>n+day[key],0),total);
 }
 assert.deepEqual(await repo.list(),rows);
});

test('重建后按原顺序处理离线完成和后续确认，不重复统计完成数和积分',async t=>{
 const {store,repo}=setup(t);
 await repo.bootstrap(input);
 const op=await repo.execute(id(610),{type:'task.complete',id:id(2),baseRevision:'1'},at);
 const pending=await repo.find(id(2));
 await repo.bootstrap({...input,cursor:'2',rows:[...rows].reverse()});
 store.close();store.reopen();
 const before=await overview(repo);
 assert.equal(before.pending,104);assert.equal(before.balance,318);
 assert.deepEqual(await repo.nextPush(),op);
 assert.deepEqual(await repo.findConfirmed(id(2)),task(2));
 await repo.receiveCommit({workspaceId,from:'2',to:'3',changes:[pending]});
 await repo.receiveReceipt({...identity,operationId:op.operationId,status:'accepted',cursor:'3',reason:null,entityRevision:'2'});
 const after=await overview(repo);
 assert.deepEqual(after,{...before,viewVersion:after.viewVersion});
 assert.deepEqual(await repo.status(),{cursor:'3',pending:[]});
 assert.deepEqual(await repo.findConfirmed(id(2)),pending);
});

test('第二批汇总写入失败后旧映像可重开，重试后与逐条确认的索引和统计一致',async t=>{
 const {store,repo,via,snapshot}=setup(t);
 await repo.bootstrap({workspaceId,cursor:'0',rows:[list]});
 const before=await snapshot();
 let totals=0;
 const broken=via(tx=>({...tx,async put(k,v){
  if(k==='view-aggregate:totals'&&++totals===2)throw Error('aggregate failed');
  await tx.put(k,v);
 }}));
 await assert.rejects(broken.bootstrap(input),/aggregate failed/);
 store.close();store.reopen();
 assert.deepEqual(await snapshot(),before);
 await repo.bootstrap(input);
 const reference=setup(t);
 await reference.repo.bootstrap({workspaceId,cursor:'0',rows:[list]});
 await reference.repo.receiveCommit({workspaceId,from:'0',to:'1',changes:rows.slice(1)});
 const image=records=>records.filter(([k])=>/^(confirmed[:\-]|view[:\-]|wallet:)/.test(k));
 assert.deepEqual(image(await snapshot()),image(await reference.snapshot()));
 assert.deepEqual(await overview(repo),await overview(reference.repo));
});

test('空映像、批量完成与跨批次兑换退款都使用完整的积分余额',async t=>{
 const reward={...base,kind:'reward',id:id(501),name:'茶',cost:5,archived:false};
 const used={...base,kind:'redemption',id:id(502),rewardId:reward.id,name:reward.name,cost:reward.cost,createdAt:at,refundedAt:null};
 const returned={...used,id:id(503),refundedAt:'2027-01-12T09:12:00.000Z'};
 for(const n of [0,96,97,196]){
  const {repo}=setup(t);
  const rows=n?[used,list,...Array.from({length:n},(_,i)=>completed(i+2)),reward,returned]:[];
  await repo.bootstrap({workspaceId,cursor:'1',rows});
  const report=await overview(repo);
  assert.equal(report.active,n);
  assert.equal(report.pending,0);
  assert.equal(report.balance,n?3*n-5:0);
  assert.equal(report.days.reduce((sum,day)=>sum+day.completed,0),n);
 }
});

test('切换到新映像前必须确认原正文清理完成，未删除的记录会让整笔导入回滚',async t=>{
 const {repo,via,snapshot}=setup(t);
 await repo.bootstrap(input);
 const before=await snapshot();
 for(const prefix of ['confirmed:','view:']){
  const broken=via(tx=>({...tx,async remove(k){if(k!==prefix+id(2))await tx.remove(k)}}));
  await assert.rejects(broken.bootstrap({...input,cursor:'2'}),/incomplete bootstrap cleanup/);
  assert.deepEqual(await snapshot(),before);
 }
});
