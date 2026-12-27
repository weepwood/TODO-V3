import assert from 'node:assert/strict';
import test from 'node:test';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const scope={workspaceId,deviceId,generation:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const date='2027-01-04',at='2026-12-01T00:00:00.000Z';
const list=i=>({kind:'list',id:id(1000+i),workspaceId,revision:'1',name:'清单 '+i,folderId:null});
const task=i=>({kind:'task',id:id(2000+i),workspaceId,listId:list(i).id,revision:'1',sectionId:null,parentId:null,
 tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'date',date},deadline:null,durationMinutes:30,
 points:0,occurrence:null,title:'任务 '+i,notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});

async function fixture(t,count=4){
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 t.after(()=>store.destroy());
 const lists=Array.from({length:count},(_,i)=>list(i));
 await repo.bootstrap({workspaceId,cursor:'0',rows:[...lists,...lists.map((_,i)=>task(i))]});
 const version=await repo.catalogVersion(),now=Date.parse(date+'T08:00');
 const week=Array.from({length:7},(_,day)=>({day,enabled:true,start:'09:00',end:'18:00'}));
 const weekly={date,days:3,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,week};
 const forecast={...weekly,listId:lists[0].id,days:14,reserve:10,historical:false};
 const smart={...weekly,listId:null,reserve:10,split:true,includeBacklog:true};
 const observe=fn=>createV3Repository({transact:(s,m,body)=>store.transact(s,m,tx=>body(fn(tx,m)))},scope);
 return {repo,store,observe,version,now,lists,queries:{weeklyPlanning:weekly,smartPlanning:smart,projectForecast:forecast}};
}

test('周计划、智能排程和交付预测在调用前、索引扫描或首条实体读取后取消，不再读余下任务',async t=>{
 const {observe,version,now,queries}=await fixture(t);
 for(const [method,query] of Object.entries(queries))for(const stage of ['before','meta','scan','first']){
  const ctl=new AbortController(),reason=new Error('停止读取');
  let transactions=0,extra=0;
  const r=observe(tx=>{
   transactions++;
   return {...tx,
    async get(k){
     if(ctl.signal.aborted)extra++;
     const value=await tx.get(k);
     if(stage==='meta'&&k==='meta'||stage==='first'&&k==='view:'+task(0).id)ctl.abort(reason);
     return value;
    },
    async scan(...args){
     if(ctl.signal.aborted)extra++;
     const rows=await tx.scan(...args);
     if(stage==='scan'&&args[0]==='view-active:')ctl.abort(reason);
     return rows;
    }
   };
  });
  if(stage==='before')ctl.abort(reason);
  await assert.rejects(r[method](query,version,now,ctl.signal),e=>e===reason);
  if(stage==='before')assert.equal(transactions,0,method);
  assert.equal(extra,0,method+' '+stage);
 }
});

test('计划读取冻结请求，在两页之间切换设备时区或版本时拒绝混合结果',async t=>{
 const {repo,observe,version,now,queries}=await fixture(t);
 for(const [method,source] of Object.entries(queries)){
  const query=structuredClone(source),promise=repo[method](query,version,now);
  query.week[1].start='00:00';query.date='2040-01-01';
  const model=await promise;
  assert.deepEqual(model.query,source);
  for(const reason of ['zone','version']){
   const saved=process.env.TZ;let scanned=false,late=0;
   const r=observe(tx=>({...tx,
    async get(k){
     const raw=await tx.get(k);
     if(scanned&&reason==='version'&&k==='meta')return JSON.stringify({...JSON.parse(raw),viewVersion:'999'});
     return raw;
    },
    async scan(...args){
     if(scanned)late++;
     const rows=await tx.scan(...args);
     if(args[0]==='view-active:'){
      scanned=true;
      if(reason==='zone')process.env.TZ=source.zone==='UTC'?'Asia/Tokyo':'UTC';
     }
     return rows;
    }
   }));
   try{
    await assert.rejects(r[method](source,version,now),/view-changed/);
    assert.ok(scanned);assert.equal(late,0);
   }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved}
  }
 }
});

test('交付预测分批读取跨项目名称，逐个核对实体身份并在末批后复核版本',async t=>{
 const {observe,version,now,queries,lists}=await fixture(t,210);
 const keys=new Set(lists.map(l=>'view:'+l.id)),batches=[];
 let change=false,seen=0;
 const r=observe(tx=>{
  const n=batches.push(0)-1;
  return {...tx,async get(k){
   const raw=await tx.get(k);
   if(keys.has(k)){seen++;batches[n]++}
   if(change&&seen===lists.length&&k==='meta')return JSON.stringify({...JSON.parse(raw),viewVersion:'999'});
   return raw;
  }};
 });
 const result=await r.projectForecast(queries.projectForecast,version,now);
 assert.deepEqual(result.labels,Object.fromEntries(lists.map(l=>[l.id,l.name])));
 assert.equal(seen,lists.length);
 const sizes=batches.filter(Boolean);
 assert.ok(sizes.length<=4&&Math.max(...sizes)<=200,JSON.stringify(sizes));
 change=true;seen=0;
 await assert.rejects(r.projectForecast(queries.projectForecast,version,now),/view-changed/);
});

test('交付预测拒绝拿其他清单的记录充当当前项目或关联项目名称',async t=>{
 const {observe,version,now,queries,lists}=await fixture(t);
 for(const target of [lists[0],lists[2]]){
  const r=observe(tx=>({...tx,get:k=>tx.get(k==='view:'+target.id?'view:'+lists[1].id:k)}));
  await assert.rejects(r.projectForecast(queries.projectForecast,version,now),/invalid view row|invalid forecast list/);
 }
});

test('无效时刻在任何计划读取之前被拒绝',async t=>{
 const {observe,version,queries}=await fixture(t);
 let transactions=0;
 const r=observe(tx=>{transactions++;return tx});
 for(const [method,query] of Object.entries(queries))for(const now of [NaN,Infinity,1e20]){
  await assert.rejects(r[method](query,version,now),/invalid planning time/);
 }
 assert.equal(transactions,0);
});

test('关联项目名称读到一半时取消或切换时区，不返回部分清单',async t=>{
 const {observe,version,now,queries,lists}=await fixture(t);
 const q=queries.projectForecast;
 for(const stage of ['abort','zone']){
  const ctl=new AbortController(),saved=process.env.TZ;
  let seen=false,extra=0;
  const r=observe(tx=>({...tx,async get(k){
   if(ctl.signal.aborted)extra++;
   const raw=await tx.get(k);
   if(k==='view:'+lists[1].id){
    seen=true;
    if(stage==='abort')ctl.abort();
    else process.env.TZ=q.zone==='UTC'?'Asia/Tokyo':'UTC';
   }
   return raw;
  }}));
  try{
   await assert.rejects(r.projectForecast(q,version,now,ctl.signal),e=>stage==='abort'?e.name==='AbortError':e.message==='view-changed');
   assert.ok(seen);assert.equal(extra,0);
  }finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved}
 }
});

const operation=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function preview(t,kind,count=5,notes=''){
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 t.after(()=>store.destroy());
 const tasks=Array.from({length:count},(_,i)=>({...task(i),listId:list(0).id,notes,
  start:kind==='weekly'?{kind:'floating',dateTime:date+'T09:00'}:{kind:'date',date}}));
 await repo.bootstrap({workspaceId,cursor:'0',rows:[list(0),...tasks]});
 const version=await repo.catalogVersion(),now=Date.parse(date+'T08:00'),clock=new Date(now).toISOString();
 const week=Array.from({length:7},(_,day)=>({day,enabled:true,start:'09:00',end:'18:00'}));
 const weekly={date,days:3,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,week};
 const smart={...weekly,listId:null,reserve:10,split:true,includeBacklog:true};
 const model=kind==='smart'?await repo.smartPlanning(smart,version,now):await repo.weeklyPlanning(weekly,version,now);
 const proposal=model.placements??model.proposal;
 assert.ok(proposal.length>0);
 function execute(r,ids=proposal.map(p=>p.id)){
  return kind==='smart'?r.executeSmartPlanning(smart,proposal,ids,version,operation(1),clock)
   :r.executeWeeklyReflow(weekly,proposal,version,operation(1),clock);
 }
 const writer=wrap=>createV3Repository({transact:(s,m,fn)=>store.transact(s,m,tx=>fn(m==='readwrite'?wrap(tx):tx))},scope);
 return {repo,store,proposal,execute,writer,version,zone:weekly.zone,tasks};
}

test('排程与重排写入前、核对参与任务中或写入末尾切换时区，操作和队列均回滚',async t=>{
 for(const kind of ['smart','weekly']){
  const {store,proposal,execute,writer,repo,zone}=await preview(t,kind);
  const {canonical}=await import('../src/core/v3/contracts.ts');
  const snapshot=()=>store.transact(canonical([workspaceId,deviceId,'1']),'readonly',tx=>tx.scan(''));
  const before=await snapshot();assert.ok(before.length>0);
  for(const phase of ['begin','confirmed','last-write']){
   const saved=process.env.TZ;let changed=false;
   const change=()=>{changed=true;process.env.TZ=zone==='UTC'?'Asia/Tokyo':'UTC'};
   const r=writer(tx=>{
    if(phase==='begin')change();
    return {...tx,
     async get(k){
      const value=await tx.get(k);
      if(!changed&&phase==='confirmed'&&k==='confirmed:'+proposal[0].id)change();
      return value;
     },
     async put(k,raw){await tx.put(k,raw);if(phase==='last-write'&&k==='meta')change()}
    };
   });
   try{await assert.rejects(execute(r),/view-changed/);assert.ok(changed)}
   finally{if(saved===undefined)delete process.env.TZ;else process.env.TZ=saved}
   assert.deepEqual(await snapshot(),before);
  }
  const request=await execute(repo);
  assert.equal((await repo.nextPush()).operationId,request.operationId);
  assert.equal((await repo.syncState()).pendingCount,1);
 }
});

test('计划操作只复用本次写事务已核对的当前行与空锁，重排和部分选择均按预览次序提交',async t=>{
 for(const kind of ['smart','weekly']){
  const {proposal,execute,writer,repo,tasks}=await preview(t,kind,18);
  const selected=kind==='smart'?proposal.filter((_,i)=>i%2===0):proposal;
  const ids=selected.map(p=>p.id),keys=new Set(ids.flatMap(i=>['view:'+i,'batch-lock:'+i,'tail:'+i]));
  const gets=new Map();
  const r=writer(tx=>({...tx,async get(k){
   if(keys.has(k))gets.set(k,(gets.get(k)??0)+1);
   return tx.get(k);
  }}));
  const request=await execute(r,[...ids].reverse());
  assert.deepEqual(request.command.commands.map(c=>c.id),ids);
  for(const key of keys)assert.equal(gets.get(key),1,key);
  for(const original of tasks){
   const row=await repo.find(original.id);
   if(ids.includes(original.id))assert.equal(row.revision,'2');
   else assert.deepEqual(row,original);
  }
 }
});

test('确认行不一致、参与任务键错误、已有待发操作或批次锁均不得被复用掩盖',async t=>{
 for(const kind of ['smart','weekly']){
  const {repo,proposal,execute,writer,version}=await preview(t,kind);
  const changedId=proposal[1].id,wrongId=proposal[0].id;
  for(const mode of ['confirmed','identity','tail','lock']){
   const r=writer(tx=>({...tx,async get(k){
    if(mode==='confirmed'&&k==='confirmed:'+changedId)return tx.get('confirmed:'+wrongId);
    if(mode==='identity'&&(k==='confirmed:'+changedId||k==='view:'+changedId))return tx.get(k.replace(changedId,wrongId));
    if(mode==='tail'&&k==='tail:'+changedId||mode==='lock'&&k==='batch-lock:'+changedId)return 'true';
    return tx.get(k);
   }}));
   await assert.rejects(execute(r),/任务未确认或已经变化/);
   assert.equal(await repo.catalogVersion(),version);assert.equal((await repo.syncState()).pendingCount,0);
  }
  await execute(repo);
 }
});

test('智能排程拒绝重复或未提供的选择，避免先写入有效子集',async t=>{
 const {proposal,execute,repo,version}=await preview(t,'smart');
 const first=proposal[0].id;
 for(const selected of [[],[first,first],[first,id(9000)]]){
  await assert.rejects(execute(repo,selected),/智能安排预览已变化/);
  assert.equal(await repo.catalogVersion(),version);assert.equal(await repo.nextPush(),null);
 }
 const request=await execute(repo,[first]);
 assert.equal(request.command.type,'task.plan');assert.equal(request.command.id,first);
});

test('排程写事务超过原文复用上限后继续读取剩余任务，保留长备注和所有操作',async t=>{
 const notes='日'.repeat(99000);
 const {proposal,execute,writer,repo}=await preview(t,'smart',12,notes);
 assert.equal(proposal.length,12);
 const gets=new Map();
 const r=writer(tx=>({...tx,async get(k){
  if(k.startsWith('view:'))gets.set(k,(gets.get(k)??0)+1);
  return tx.get(k);
 }}));
 const request=await execute(r);
 assert.equal(request.command.commands.length,12);
 for(const [i,p] of proposal.entries()){
  const n=gets.get('view:'+p.id);
  if(i<10)assert.equal(n,1);else assert.ok(n>1);
  assert.equal((await repo.find(p.id)).notes,notes);
 }
});

test('同一排程事务内写入、删除后立即失效已核对的任务与锁记录',async()=>{
 const {stageConfirmedSchedule}=await import('../src/services/v3/schedule-write.ts');
 const row=task(0),view='view:'+row.id,lock='batch-lock:'+row.id,tail='tail:'+row.id;
 const records=new Map([[view,JSON.stringify(row)],['confirmed:'+row.id,JSON.stringify(Object.fromEntries(Object.entries(row).reverse()))]]);
 const tx={get:async k=>records.get(k),put:async(k,v)=>{records.set(k,v)},remove:async k=>{records.delete(k)},
  scan:async prefix=>[...records].filter(([k])=>k.startsWith(prefix))};
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 await stageConfirmedSchedule(tx,{type:'task.patch',id:row.id,baseRevision:row.revision},zone,async checked=>{
  assert.equal(await checked.get(view),records.get(view));
  assert.equal(await checked.get(lock),undefined);assert.equal(await checked.get(tail),undefined);
  await checked.put(lock,'true');await checked.put(tail,'1');
  assert.equal(await checked.get(lock),'true');assert.equal(await checked.get(tail),'1');
  await checked.remove(view);assert.equal(await checked.get(view),undefined);
  await checked.put(view,'changed');assert.equal(await checked.get(view),'changed');
  assert.deepEqual(await checked.scan('view:'),[[view,'changed']]);
 });
});
