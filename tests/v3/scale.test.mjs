import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {createV3Repository} from '../../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
for(const count of [10000,50000,100000])test('V3 SQLite '+count+' task bootstrap, paged query and bounded edit',async()=>{
 const store=sqliteFixture();const metrics={get:0,put:0,scan:0,remove:0,aggregateGet:0,aggregatePut:0,aggregateBucketWrites:0};
 const instrument={transact:(scope,mode,fn)=>store.transact(scope,mode,tx=>fn(Object.fromEntries(Object.entries(tx).map(([k,f])=>[k,(...args)=>{metrics[k]++;if(args[0]==='view-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'aggregateGet':'aggregatePut']++;if(args[0].startsWith('view-aggregate:')&&(k==='put'||k==='remove'))metrics.aggregateBucketWrites++;return f(...args)}]))))};
 try{
  const repo=createV3Repository(instrument,{workspaceId:w,deviceId:d,generation:'1'});
  const rows=[{kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null}];
  for(let i=1;i<=count;i++)rows.push({kind:'task',id:id(i),workspaceId:w,listId:id(0),revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});
  let t=performance.now();await repo.bootstrap({workspaceId:w,cursor:'0',rows});const bootstrapMs=performance.now()-t;
  const start=Object.fromEntries(Object.keys(metrics).map(k=>[k,metrics[k]]));
  t=performance.now();await repo.execute('40000000-0000-4000-8000-000000000001',{type:'task.edit',id:id(count),baseRevision:'1',patch:{title:'Edited'}},at);const editMs=performance.now()-t;
  const delta=Object.fromEntries(Object.keys(metrics).map(k=>[k,metrics[k]-start[k]]));
  // Keep the original operation ceiling for non-aggregate work, and independently
  // require exactly one compatibility stamp read/write and no bucket changes.
  assert.equal(delta.scan,0);assert.equal(delta.aggregateGet,1);assert.equal(delta.aggregatePut,1);assert.equal(delta.aggregateBucketWrites,0);assert.ok(delta.get-delta.aggregateGet<=10&&delta.put-delta.aggregatePut<=10,JSON.stringify(delta));
  t=performance.now();const page=await repo.listTasks(id(0),100,id(count-100));const pageMs=performance.now()-t;
  assert.equal(page.length,100);assert.equal(page.at(-1).title,'Edited');assert.equal((await repo.find(id(count))).title,'Edited');
  console.log('V3_SCALE '+JSON.stringify({count,bootstrapMs:+bootstrapMs.toFixed(2),editMs:+editMs.toFixed(2),pageMs:+pageMs.toFixed(2),recordOperations:delta}));
 }finally{store.destroy()}
});

// Explicit scoped reports must stay complete even when the combined
// workspace exceeds its aggregate retention budget.
test('V3 scoped statistics retains all selected facts in a 100000-task partitioned workspace',async()=>{
 const store=sqliteFixture(),scope={workspaceId:w,deviceId:d,generation:'1'},zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-06';
 let scans=0,entities=0,bytes=0,gets=0,hits=0;
 const reset=()=>{scans=entities=bytes=gets=hits=0};
 const metrics=(start,status)=>({ms:+(performance.now()-start).toFixed(3),scanRows:scans,pointReads:gets,pointHits:hits,records:scans+hits,entities,logicalBytes:bytes,status});
 const instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){gets++;if(k.startsWith('view:'))entities++;const v=await t.get(k);if(v!==undefined){hits++;bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}return v},async scan(...a){const rows=await t.scan(...a);scans+=rows.length;for(const [k,v] of rows)bytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return rows}}))};
 try{
  const repo=createV3Repository(instrument,scope),count=100000;
  const lists=Array.from({length:4},(_,i)=>({kind:'list',id:id(i),workspaceId:w,revision:'1',name:'Scope '+i,folderId:null}));
  const rows=[...lists];
  for(let i=1;i<=count;i++){
   const done=i%5!==0;rows.push({kind:'task',id:id(10+i),workspaceId:w,listId:lists[i%4].id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:done?1:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:done?'completed':'pending',createdAt:at,updatedAt:at,completedAt:done?at:null,deletedAt:null});
  }
  for(let i=1;i<=10000;i++)rows.push({kind:'focus',id:id(200000+i),workspaceId:w,revision:'1',taskId:id(10+i),ownerDeviceId:d,startedAt:'2026-12-04T00:00:00.000Z',endedAt:'2026-12-04T00:01:00.001Z',status:'finished'});
  await repo.bootstrap({workspaceId:w,cursor:'0',rows});rows.length=0;
  const version=await repo.catalogVersion();reset();
  let t=performance.now();await assert.rejects(repo.statisticsWorkspace(today,zone,version),/统计超过本机安全读取上限/);const full=metrics(t,'budget-rejected');
  reset();t=performance.now();const overview=await repo.statisticsOverview(today,zone,version);const aggregate=metrics(t,'ok');
  assert.ok(overview);assert.equal(overview.active,count);assert.equal(overview.pending,20000);assert.equal(overview.balance,80000);
  assert.equal(overview.days.length,364);assert.equal(overview.days.reduce((n,x)=>n+x.completed,0),80000);assert.equal(overview.days.reduce((n,x)=>n+x.focusCount,0),10000);assert.equal(overview.days.reduce((n,x)=>n+x.focusMs,0),600010000);
  assert.equal(aggregate.scanRows,0);assert.equal(aggregate.entities,0);assert.ok(aggregate.pointReads<=20);assert.ok(aggregate.logicalBytes<20000);
  reset();t=performance.now();
  const result=await repo.statisticsWorkspace(today,zone,version,undefined,lists[1].id);
  const scoped=metrics(t,'ok');
  assert.equal(result.scopeListId,lists[1].id);assert.equal(result.data.tasks.length,25000);assert.equal(result.data.sessions.length,2500);
  assert.equal(result.data.tasks.filter(t=>t.status==='completed').length,20000);
  assert.equal(result.data.forecastSessions.length,2000);assert.equal(result.balance,80000);
  assert.ok(result.data.tasks.every(t=>t.listId===lists[1].id));
  assert.equal(result.data.sessions.reduce((n,s)=>n+Math.round(s.seconds*1000),0),150002500);
  console.log('V3_STATS_SCOPE_SCALE '+JSON.stringify({count,focusCount:10000,full,aggregate,scoped,tasks:25000,focus:2500}));
 }finally{store.destroy()}
});
