import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {createV3Repository} from '../../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
for(const count of [10000,50000,100000])test('V3 SQLite '+count+' task bootstrap, paged query and bounded edit',async()=>{
 const store=sqliteFixture();const metrics={get:0,put:0,scan:0,remove:0,aggregateGet:0,aggregatePut:0,aggregateBucketWrites:0,listAggregateGet:0,listAggregatePut:0,listAggregateBucketWrites:0};
 const instrument={transact:(scope,mode,fn)=>store.transact(scope,mode,tx=>fn(Object.fromEntries(Object.entries(tx).map(([k,f])=>[k,(...args)=>{metrics[k]++;if(args[0]==='view-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'aggregateGet':'aggregatePut']++;if(args[0]==='view-list-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'listAggregateGet':'listAggregatePut']++;if(args[0].startsWith('view-list-aggregate:')&&(k==='put'||k==='remove'))metrics.listAggregateBucketWrites++;if(args[0].startsWith('view-aggregate:')&&(k==='put'||k==='remove'))metrics.aggregateBucketWrites++;return f(...args)}]))))};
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
  assert.equal(delta.scan,0);assert.equal(delta.aggregateGet,1);assert.equal(delta.aggregatePut,1);assert.equal(delta.aggregateBucketWrites,0);assert.equal(delta.listAggregateGet,1);assert.equal(delta.listAggregatePut,0);assert.equal(delta.listAggregateBucketWrites,0);assert.ok(delta.get-delta.aggregateGet-delta.listAggregateGet<=10&&delta.put-delta.aggregatePut-delta.listAggregatePut<=10,JSON.stringify(delta));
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

// P1: two independently isolated 100k-task shapes. Spread activity across
// all 13 calendar-month buckets intersecting the 364-day query window.
for(const listCount of [4,1])test('R5.8 P1 scale '+listCount+' list 100000 tasks across months',async()=>{
 const store=sqliteFixture(),scope={workspaceId:w,deviceId:d,generation:'1'},zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-06',count=100000,focusCount=10000;
 const {shiftDay,dayKey}=await import('../../src/core/civil-date.ts');
 const days=Array.from({length:364},(_,i)=>shiftDay(today,i-363));
 const dates=days.map(day=>new Date(day+'T12:00:00').toISOString());
 const lists=Array.from({length:listCount},(_,i)=>({kind:'list',id:id(i),workspaceId:w,revision:'1',name:'Scope '+i,folderId:null}));
 const expected=lists.map(()=>({active:0,pending:0,days:days.map(date=>({date,completed:0,focusCount:0,focusMs:0}))}));
 let gets=0,hits=0,scanCalls=0,scanRows=0,bytes=0,entities=0;
 const reset=()=>{gets=hits=scanCalls=scanRows=bytes=entities=0};
 const metrics=(start,status)=>({ms:+(performance.now()-start).toFixed(3),pointReads:gets,pointHits:hits,scanCalls,scanRows,records:hits+scanRows,logicalBytes:bytes,entityReads:entities,status});
 const instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){gets++;if(k.startsWith('view:'))entities++;const v=await t.get(k);if(v!==undefined){hits++;bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}return v},async scan(...a){scanCalls++;const rows=await t.scan(...a);scanRows+=rows.length;for(const [k,v] of rows)bytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return rows}}))};
 try{
  const repo=createV3Repository(instrument,scope),rows=[...lists],createdAt=dates[0];
  for(let i=1;i<=count;i++){
   const l=i%listCount,e=expected[l],done=i%5!==0,j=(Math.floor(i/listCount)%364),date=dates[j];
   e.active++;if(done)e.days[j].completed++;else e.pending++;
   rows.push({kind:'task',id:id(10+i),workspaceId:w,listId:lists[l].id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:done?1:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:done?'completed':'pending',createdAt,updatedAt:done?date:createdAt,completedAt:done?date:null,deletedAt:null});
  }
  for(let i=1;i<=focusCount;i++){
   const l=i%listCount,j=Math.floor(i/listCount)%364,start=dates[j],ms=60001+i%1000,end=new Date(Date.parse(start)+ms).toISOString();
   assert.equal(dayKey(new Date(start)),days[j]);expected[l].days[j].focusCount++;expected[l].days[j].focusMs+=ms;
   rows.push({kind:'focus',id:id(200000+i),workspaceId:w,revision:'1',taskId:id(10+i),ownerDeviceId:d,startedAt:start,endedAt:end,status:'finished'});
  }
  let t=performance.now();await repo.bootstrap({workspaceId:w,cursor:'0',rows});rows.length=0;const bootstrapMs=+(performance.now()-t).toFixed(3);
  const version=await repo.catalogVersion();assert.equal(await repo.statisticsOverview(today,zone,version,undefined,lists[0].id),null);
  t=performance.now();let batches=0;while(!await repo.maintainListStatisticsAggregate(200)){if(++batches>2000)assert.fail('P1 backfill did not finish')}
  const backfillMs=+(performance.now()-t).toFixed(3);
  for(let l=0;l<lists.length;l++){
   reset();t=performance.now();
   const model=await repo.statisticsOverview(today,zone,version,undefined,lists[l].id),aggregate=metrics(t,'ok'),e=expected[l];
   assert.deepEqual(model,{viewVersion:version,today,zone,balance:80000,...e});
   assert.equal(aggregate.scanCalls,1);assert.equal(aggregate.scanRows,0);assert.equal(aggregate.entityReads,1);assert.ok(aggregate.pointReads<=21);assert.ok(aggregate.logicalBytes<20000);
   const total=k=>e.days.reduce((n,d)=>n+d[k],0);
   assert.equal(e.active,count/listCount);assert.equal(e.pending,20000/listCount);assert.equal(total('completed'),80000/listCount);assert.equal(total('focusCount'),focusCount/listCount);
   const monthCount=new Set(e.days.filter(d=>d.completed||d.focusCount).map(d=>d.date.slice(0,7))).size;assert.equal(monthCount,13);
   reset();t=performance.now();let old;
   if(listCount===1){await assert.rejects(repo.statisticsWorkspace(today,zone,version,undefined,lists[l].id),/统计超过本机安全读取上限/);old=metrics(t,'budget-rejected')}
   else{const result=await repo.statisticsWorkspace(today,zone,version,undefined,lists[l].id);old=metrics(t,'ok');assert.equal(result.data.tasks.length,e.active);assert.equal(result.data.sessions.length,total('focusCount'));assert.equal(result.data.sessions.reduce((n,s)=>n+Math.round(s.seconds*1000),0),total('focusMs'))}
   console.log('V3_P1_SCALE '+JSON.stringify({listCount,list:l,workspaceTasks:count,workspaceFocus:focusCount,months:monthCount,bootstrapMs,backfillMs,maintenanceCalls:batches+1,aggregate,old,active:e.active,pending:e.pending,completed:total('completed'),focusCount:total('focusCount'),focusMs:total('focusMs'),balance:model.balance,assertions:'passed'}));
  }
 }finally{store.destroy()}
});

// P2: 100k tasks plus 90k daily checkins, across signed points history,
// overdue/early plans, 500 configured habits and the full comparison window.
// The public query shares task buckets between efficiency and points;
// measure that shared phase once, never attribute its cost twice.
test('R5.8 P2 scale 100000 tasks and 90000 habit checkins',async()=>{
 const store=sqliteFixture(),scope={workspaceId:w,deviceId:d,generation:'1'},zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-06',range=90,count=100000,habitCount=500;
 const {shiftDay}=await import('../../src/core/civil-date.ts');
 const {efficiencySummary}=await import('../../src/core/review-insights.js');
 const {summarizePoints}=await import('../../src/core/points.ts');
 const {habitTrendAccumulator}=await import('../../src/core/v3/habit-statistics.ts');
 const {readTaskPartitions,readHabitPartitions}=await import('../../src/services/v3/statistics-partitions.ts');
 const {validateRow,canonical}=await import('../../src/core/v3/contracts.ts');
 const lists=Array.from({length:4},(_,i)=>({kind:'list',id:id(i),workspaceId:w,revision:'1',name:'Scope '+i,folderId:null}));
 const rows=[...lists],facts=[],trend=habitTrendAccumulator(today),days=Array.from({length:180},(_,i)=>shiftDay(today,i-179)),since=shiftDay(today,1-range);
 let expectedHabits=0,expectedBalance=0;
 for(let i=0;i<count;i++){
  const l=lists[i%4].id,plan=shiftDay(today,-(Math.floor(i/4)%400)),done=i%5!==0;
  const completedAt=done?new Date(shiftDay(plan,i%17-5)+'T12:00:00').toISOString():null;
  const points=i%7===0?-9:i%3===0?0:13;
  const r={kind:'task',id:id(10+i),workspaceId:w,listId:l,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'date',date:plan},deadline:null,durationMinutes:30,points,occurrence:null,title:'Task '+i,notes:'',priority:0,status:done?'completed':'pending',createdAt:'2024-01-01T00:00:00.000Z',updatedAt:completedAt??at,completedAt,deletedAt:null};
  rows.push(r);facts.push({...r,date:plan});if(done)expectedBalance+=points;
 }
 for(let h=0;h<habitCount;h++){
  const habit={kind:'habit',id:id(200000+h),workspaceId:w,revision:'1',name:'Habit '+h,mode:'quantity',target:8,unit:'cup',archived:false,rhythm:[{from:days[0],days:[1,2,3,4,5],goal:4}]};
  rows.push(habit);trend.habit(habit);
  for(let j=0;j<180;j++){
   const amount=(h+j)%3===0?4:8,targetAtRecord=(h+j)%5===0?10:8;
   rows.push({kind:'checkin',id:id(300000+h*180+j),workspaceId:w,revision:'1',habitId:habit.id,day:days[j],amount,targetAtRecord,targetRevision:'1'});
   if(amount>=targetAtRecord){trend.achieved(habit.id,days[j]);if(days[j]>=since)expectedHabits++}
  }
 }
 const expectedHabit={habitCount:expectedHabits,habitTrend:trend.result()};
 let gets=0,hits=0,scanCalls=0,scanRows=0,bytes=0,charged=0,entityReads=0;
 const reset=()=>{gets=hits=scanCalls=scanRows=bytes=charged=entityReads=0};
 const metrics=start=>({ms:+(performance.now()-start).toFixed(3),pointReads:gets,pointHits:hits,scanCalls,scanRows,records:hits+scanRows,logicalBytes:bytes,conservativeBytes:charged,entityReads});
 const instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){gets++;if(k.startsWith('view:'))entityReads++;const v=await t.get(k);charged+=(k.length+(v?.length??0))*4;if(v!==undefined){hits++;bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}return v},async scan(...args){scanCalls++;const rs=await t.scan(...args);scanRows+=rs.length;for(const [k,v] of rs){bytes+=Buffer.byteLength(k)+Buffer.byteLength(v);charged+=(k.length+v.length)*4}return rs}}))};
 const expected=listId=>{
  const list=listId??'all',p=summarizePoints(facts,{since,today,list});
  return {efficiency:efficiencySummary(facts,since,today,list),points:{total:p.total,period:p.period,daily:days.slice(-range).map(date=>({date,...(p.daily.get(date)??{positive:0,negative:0,net:0,count:0})}))}};
 };
 try{
  const repo=createV3Repository(instrument,scope);
  let start=performance.now();await repo.bootstrap({workspaceId:w,cursor:'0',rows});rows.length=0;const bootstrapMs=+(performance.now()-start).toFixed(3);
  const version=await repo.catalogVersion();assert.equal(await repo.statisticsPartitions(today,zone,range,version),null);
  start=performance.now();let batches=0;while(!await repo.maintainPartitions(200))if(++batches>2000)assert.fail('P2 maintenance did not finish');
  const backfillMs=+(performance.now()-start).toFixed(3);
  reset();start=performance.now();await assert.rejects(repo.statisticsWorkspace(today,zone,version),/统计超过本机安全读取上限/);const legacy=metrics(start);
  for(const listId of [null,lists[0].id]){
   const taskExpected=expected(listId);
   reset();start=performance.now();const result=await repo.statisticsPartitions(today,zone,range,version,undefined,listId),combined=metrics(start);
   assert.deepEqual(result,{viewVersion:version,today,zone,range,scopeListId:listId,balance:expectedBalance,...taskExpected,habits:expectedHabit});
   assert.equal(result.habits.habitTrend.unavailable,false);assert.equal(result.habits.habitTrend.configured,habitCount);
   assert.ok(combined.pointReads+combined.scanRows<100000&&combined.conservativeBytes<24*1024*1024);
   assert.equal(combined.entityReads,habitCount+(listId?1:0));
   reset();start=performance.now();
   const task=await instrument.transact(canonical([w,d,'1']),'readonly',t=>readTaskPartitions(t,today,range,listId)),taskPhase=metrics(start);
   assert.deepEqual(task,taskExpected);assert.equal(taskPhase.entityReads,0);assert.equal(taskPhase.scanRows,0);assert.ok(taskPhase.pointReads<=100);
   reset();start=performance.now();
   const habits=await instrument.transact(canonical([w,d,'1']),'readonly',t=>readHabitPartitions(t,today,range,(r,k)=>{validateRow(r,w);assert.equal(k,'view:'+r.id);return r})),habitPhase=metrics(start);
   assert.deepEqual(habits,expectedHabit);assert.equal(habitPhase.entityReads,habitCount);assert.ok(habitPhase.scanRows<=habitCount+5);
   console.log('V3_P2_SCALE '+JSON.stringify({count,habitCount,checkins:habitCount*180,range,listId,bootstrapMs,backfillMs,maintenanceCalls:batches+1,legacy,combined,efficiencyAndPoints:taskPhase,habits:habitPhase,efficiency:task.efficiency,pointsTotal:task.points.total,pointsPeriod:task.points.period,habitAchieved:habits.habitCount,assertions:'passed'}));
  }
 }finally{store.destroy()}
});
