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
