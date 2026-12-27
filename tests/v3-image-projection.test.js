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

const manifest=(count,n=1001)=>({workspaceId,snapshotId:id(n),cursor:'2',total:count});
const page=(m,rows,next=null)=>({status:'ok',...m,rows,next});

test('候选快照按页校验空区间，任务正文和积分不再逐条点查',async t=>{
 const {repo,store,via}=setup(t);
 await repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
 const m=manifest(rows.length),prefix='image:'+m.snapshotId+':';
 const calls={confirmed:0,view:0,state:0,walletReads:0,walletWrites:0,scans:0};
 const importer=via(tx=>({...tx,get(k){
  if(k.startsWith(prefix+'confirmed:'))calls.confirmed++;
  if(k.startsWith(prefix+'view:'))calls.view++;
  if(k.endsWith('aggregate-state'))calls.state++;
  if(k===prefix+'wallet:balance')calls.walletReads++;
  return tx.get(k);
 },put(k,v){
  if(k===prefix+'wallet:balance')calls.walletWrites++;
  return tx.put(k,v);
 },scan(k,limit,after){
  if(k===prefix+'view:'||k===prefix+'confirmed:'){
   assert.equal(limit,1);
   calls.scans++;
  }
  return tx.scan(k,limit,after);
 }}));
 let p=await repo.beginSnapshot(m);
 for(let i=0;i<rows.length;i+=100){
  const batch=rows.slice(i,i+100);
  p=await importer.appendSnapshot(p,page(m,batch,i+batch.length<rows.length?batch.at(-1).id:null));
  store.close();store.reopen();
  assert.deepEqual(await repo.snapshotProgress(),p);
  assert.deepEqual(await repo.list(),[list]);
 }
 assert.deepEqual(calls,{confirmed:0,view:0,state:0,walletReads:3,walletWrites:3,scans:6});
 await repo.publishSnapshot(p);
 assert.deepEqual(await repo.list(),rows);
 assert.equal(await overview(repo),null);
 let ready=false;
 for(let i=0;i<8&&!ready;i++)ready=await repo.maintainStatisticsAggregate(100);
 assert.equal(ready,true);
 const reference=setup(t);
 await reference.repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
 await reference.repo.bootstrap({...input,cursor:'2'});
 assert.deepEqual(await overview(repo),await overview(reference.repo));
});

test('断点后的旧正文或旧视图禁止追加，原进度、余额和当前数据都不变',async t=>{
 for(const prefix of ['confirmed:','view:'])for(const existing of [3,99]){
  const {repo,store,snapshot}=setup(t);
  await repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
  const m=manifest(4),k='image:'+m.snapshotId+':'+prefix+id(existing);
  const p=await repo.appendSnapshot(await repo.beginSnapshot(m),page(m,[list,task(2)],id(2)));
  await store.transact(scope,'readwrite',tx=>tx.put(k,canonical(task(existing))));
  const before=await snapshot();
  const next=page(m,[completed(3),completed(4)]);
  await assert.rejects(repo.appendSnapshot(p,next),/duplicate staged row/);
  store.close();store.reopen();
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await repo.snapshotProgress(),p);
  await store.transact(scope,'readwrite',tx=>tx.remove(k));
  await repo.publishSnapshot(await repo.appendSnapshot(p,next));
  assert.deepEqual(await repo.find(id(3)),completed(3));
 }
});

test('候选页内的清单和任务共享正文编码，跨页重复的业务身份仍须回滚',async t=>{
 const {repo,snapshot,store}=setup(t);
 await repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
 const habit={...base,kind:'habit',id:id(3),name:'散步',mode:'binary',target:1,unit:'',archived:false};
 const checkin={...base,kind:'checkin',id:id(4),habitId:habit.id,day:'2027-01-12',amount:1};
 const m=manifest(5);
 const p=await repo.appendSnapshot(await repo.beginSnapshot(m),page(m,[list,completed(2),habit,checkin],checkin.id));
 const before=await snapshot();
 await assert.rejects(repo.appendSnapshot(p,page(m,[{...checkin,id:id(5)}])),/duplicate business identity/);
 assert.deepEqual(await snapshot(),before);
 const next=await repo.appendSnapshot(p,page(m,[{...checkin,id:id(5),day:'2027-01-13'}]));
 const prefix='image:'+m.snapshotId+':';
 await store.transact(scope,'readonly',async tx=>{
  for(const [k,v] of await tx.scan(prefix+'confirmed:')){
   assert.equal(v,await tx.get(prefix+'view:'+k.slice(-36)));
  }
  assert.equal(await tx.get(prefix+'wallet:balance'),'3');
 });
 await repo.publishSnapshot(next);
 assert.equal((await repo.list()).length,5);
});

async function stageRows(repo,data,n=1150){
 const m=manifest(data.length,n);
 let p=await repo.beginSnapshot(m);
 for(let offset=0;offset<data.length;offset+=100){
  const part=data.slice(offset,offset+100);
  p=await repo.appendSnapshot(p,page(m,part,offset+part.length<data.length?part.at(-1).id:null));
 }
 return p;
}

test('发布和暂存诊断都检查视图缺行、多行、错行和余额不符，保留旧映像以供重试',async t=>{
 for(const [key,value,issue] of [
  ['view:'+id(32),undefined,'snapshot-view-mismatch'],
  ['view:'+id(33),canonical({...task(33),title:'内容分歧'}),'snapshot-view-mismatch'],
  ['view:'+id(34),canonical(task(35)),'snapshot-view-mismatch'],
  ['view:'+id(2000),canonical(task(2000)),'snapshot-view-mismatch'],
  ['wallet:balance','96','snapshot-wallet-mismatch'],
 ]){
  const {repo,store,snapshot}=setup(t);
  await repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
  // The last full page must be followed by an empty page on both sides.
  const expected=rows.slice(0,64),p=await stageRows(repo,expected);
  const k='image:'+p.snapshotId+':'+key;
  const original=new Map(await snapshot()).get(k);
  const set=raw=>store.transact(scope,'readwrite',tx=>raw===undefined?tx.remove(k):tx.put(k,raw));
  await set(value);
  const before=await snapshot(),report=await repo.inspectStaging();
  assert.deepEqual(report.snapshot.issues,[issue]);
  await assert.rejects(repo.publishSnapshot(p),/snapshot (view|wallet) mismatch/);
  store.close();store.reopen();
  assert.deepEqual(await snapshot(),before);
  assert.deepEqual(await repo.list(),[list]);
  assert.deepEqual(await repo.snapshotProgress(),p);
  await set(original);
  assert.equal((await repo.inspectStaging()).snapshot.state,'complete');
  await repo.publishSnapshot(p);
  assert.deepEqual(await repo.list(),expected);
 }
});

test('诊断和发布逐页复核视图，等价的键顺序可兼容，无需逐条读取视图',async t=>{
 const {repo,store,via}=setup(t);
 await repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
 const p=await stageRows(repo,rows),prefix='image:'+p.snapshotId+':';
 await store.transact(scope,'readwrite',tx=>tx.put(prefix+'view:'+id(2),JSON.stringify(task(2))));
 const counts={confirmed:0,view:0,gets:0};
 const reader=via(tx=>({...tx,get(k){
  if(k.startsWith(prefix+'view:'))counts.gets++;
  return tx.get(k);
 },async scan(k,limit,after){
  const result=await tx.scan(k,limit,after);
  if(k===prefix+'confirmed:'||k===prefix+'view:'){
   assert.ok(limit<=32);
   counts[k===prefix+'confirmed:'?'confirmed':'view']+=result.length;
  }
  return result;
 }}));
 const report=await reader.inspectStaging();
 assert.equal(report.snapshot.state,'complete');
 assert.equal(report.snapshot.checked,rows.length);
 assert.deepEqual(counts,{confirmed:rows.length,view:rows.length,gets:0});
 await reader.publishSnapshot(p);
 assert.deepEqual(counts,{confirmed:2*rows.length,view:2*rows.length,gets:0});
 assert.deepEqual(await repo.list(),rows);
});

test('快照中的业务索引必须同时指向确认记录和视图的同一所有者',async t=>{
 const {repo,store,snapshot}=setup(t);
 await repo.bootstrap({workspaceId,cursor:'1',rows:[list]});
 const habit={...base,kind:'habit',id:id(3),name:'散步',mode:'binary',target:1,unit:'',archived:false};
 const checkin={...base,kind:'checkin',id:id(4),habitId:habit.id,day:'2027-01-12',amount:1};
 const p=await stageRows(repo,[list,habit,checkin]);
 const k='image:'+p.snapshotId+':view-business:checkin:'+habit.id+':'+checkin.day;
 await store.transact(scope,'readwrite',tx=>tx.put(k,JSON.stringify(id(5))));
 const before=await snapshot();
 assert.deepEqual((await repo.inspectStaging()).snapshot.issues,['snapshot-business-index-mismatch']);
 await assert.rejects(repo.publishSnapshot(p),/business identity|invalid index/);
 assert.deepEqual(await snapshot(),before);
});
