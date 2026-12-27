import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {createV3Repository} from '../../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
for(const count of [10000,50000,100000])test('V3 SQLite '+count+' task bootstrap, paged query and bounded edit',async()=>{
 const store=sqliteFixture();const metrics={get:0,put:0,scan:0,remove:0,aggregateGet:0,aggregatePut:0,aggregateBucketWrites:0,listAggregateGet:0,listAggregatePut:0,listAggregateBucketWrites:0,evidenceGet:0,evidencePut:0,evidenceBucketWrites:0,reviewGet:0,reviewPut:0,reviewBucketWrites:0};
 const instrument={transact:(scope,mode,fn)=>store.transact(scope,mode,tx=>fn(Object.fromEntries(Object.entries(tx).map(([k,f])=>[k,(...args)=>{metrics[k]++;if(args[0]==='view-p4-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'reviewGet':'reviewPut']++;if(args[0].startsWith('view-p4-aggregate:')&&(k==='put'||k==='remove'))metrics.reviewBucketWrites++;if(args[0]==='view-p3-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'evidenceGet':'evidencePut']++;if(args[0].startsWith('view-p3-aggregate:')&&(k==='put'||k==='remove'))metrics.evidenceBucketWrites++;if(args[0]==='view-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'aggregateGet':'aggregatePut']++;if(args[0]==='view-list-aggregate-state'&&(k==='get'||k==='put'))metrics[k==='get'?'listAggregateGet':'listAggregatePut']++;if(args[0].startsWith('view-list-aggregate:')&&(k==='put'||k==='remove'))metrics.listAggregateBucketWrites++;if(args[0].startsWith('view-aggregate:')&&(k==='put'||k==='remove'))metrics.aggregateBucketWrites++;return f(...args)}]))))};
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
  assert.equal(delta.scan,0);assert.equal(delta.aggregateGet,1);assert.equal(delta.aggregatePut,1);assert.equal(delta.aggregateBucketWrites,0);assert.equal(delta.listAggregateGet,1);assert.equal(delta.listAggregatePut,0);assert.equal(delta.listAggregateBucketWrites,0);assert.equal(delta.evidenceGet,1);assert.equal(delta.evidencePut,0);assert.equal(delta.evidenceBucketWrites,0);assert.equal(delta.reviewGet,1);assert.equal(delta.reviewPut,0);assert.equal(delta.reviewBucketWrites,0);assert.ok(delta.get-delta.aggregateGet-delta.listAggregateGet-delta.evidenceGet-delta.reviewGet<=10&&delta.put-delta.aggregatePut-delta.listAggregatePut<=10,JSON.stringify(delta));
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
   assert.deepEqual(model,{viewVersion:version,today,zone,scopeListId:lists[l].id,balance:80000,...e});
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

// One real projection over a 100k-task workspace. Dense and sparse evidence
// are queried from separate lists in the same image, not fabricated results.
test('R5.8 P3 scale bounded drill, sparse/dense evidence and migration',async()=>{
 const store=sqliteFixture(),scope={workspaceId:w,deviceId:d,generation:'1'},zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-06';
 const {shiftDay}=await import('../../src/core/civil-date.ts');
 const {durationSamples,durationDiagnostics,durationForecast}=await import('../../src/core/duration-forecast.js');
 const lists=[0,1,2].map(i=>({kind:'list',id:id(i),workspaceId:w,revision:'1',name:'List '+i,folderId:null}));
 const rows=[...lists],tasks=[],sessions=[],denseCount=36000,sparseCount=5000,historyCount=2400;
 const stamp=(date,time)=>new Date(date+'T'+time).toISOString(),day=shiftDay(today,-1),count=100000;
 for(let i=0;i<count;i++){
  const listId=lists[i<denseCount?0:i<denseCount+sparseCount?1:2].id,date=i<denseCount?day:shiftDay(today,-1-i%120),completedAt=stamp(date,'23:00');
  const row={kind:'task',id:id(10+i),workspaceId:w,listId,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:20+i%31,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'completed',createdAt:'2024-01-01T00:00:00.000Z',updatedAt:completedAt,completedAt,deletedAt:null};
  rows.push(row);tasks.push({id:row.id,title:row.title,listId,status:row.status,deletedAt:null,completedAt,date:'',duration:row.durationMinutes,points:0});
  if(i<denseCount+sparseCount){
   const startedAt=stamp(date,'08:00'),endedAt=new Date(Date.parse(startedAt)+(i%37+1)*60000+1).toISOString();
   rows.push({kind:'focus',id:id(200000+i),workspaceId:w,revision:'1',taskId:row.id,ownerDeviceId:d,startedAt,endedAt,status:'finished'});
   sessions.push({id:id(200000+i),taskId:row.id,startedAt,endedAt,seconds:(i%37+1)*60+.001,mode:'stopwatch'});
  }
 }
 // A task with many retained historical sessions makes migration cost
 // measurable without tying a foreground write to the length of history.
 const target=rows.find(row=>row.kind==='task'&&row.id===tasks[denseCount].id);
 assert.equal(target.listId,lists[1].id);
 for(let i=0;i<historyCount;i++){
  const startedAt=new Date(Date.parse('2025-01-01T00:00:00.000Z')+i*120000).toISOString(),endedAt=new Date(Date.parse(startedAt)+60001).toISOString(),focusId=id(300000+i);
  rows.push({kind:'focus',id:focusId,workspaceId:w,revision:'1',taskId:target.id,ownerDeviceId:d,startedAt,endedAt,status:'finished'});
  sessions.push({id:focusId,taskId:target.id,startedAt,endedAt,seconds:60.001,mode:'stopwatch'});
 }
 let gets=0,hits=0,scans=0,scanRows=0,bytes=0,charged=0,puts=0,removes=0,entityReads=0;
 const reset=()=>{gets=hits=scans=scanRows=bytes=charged=puts=removes=entityReads=0};
 const measure=start=>({ms:+(performance.now()-start).toFixed(3),pointReads:gets,pointHits:hits,scanCalls:scans,scanRows,logicalBytes:bytes,conservativeBytes:charged,puts,removes,entityReads});
 const instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){gets++;if(k.startsWith('view:'))entityReads++;const v=await t.get(k);charged+=(k.length+(v?.length??0))*4;if(v!==undefined){hits++;bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}return v},async scan(...args){scans++;const rs=await t.scan(...args);scanRows+=rs.length;for(const [k,v] of rs){bytes+=Buffer.byteLength(k)+Buffer.byteLength(v);charged+=(k.length+v.length)*4}return rs},async put(k,v){puts++;await t.put(k,v)},async remove(k){removes++;await t.remove(k)}}))};
 try{
  const repo=createV3Repository(instrument,scope);let start=performance.now();
  await repo.bootstrap({workspaceId:w,cursor:'0',rows});const bootstrapMs=+(performance.now()-start).toFixed(3);rows.length=0;
  start=performance.now();let calls=0;while(!await repo.maintainEvidence(200))if(++calls>50000)assert.fail('P3 backfill did not finish');const backfillMs=+(performance.now()-start).toFixed(3);
  for(let i=0;!await repo.maintainListStatisticsAggregate(200);i++)if(i>5000)assert.fail('P1 backfill did not finish');
  let version=await repo.catalogVersion();
  const drill={};
  for(const kind of ['task','focus']){
   const expected=kind==='task'?tasks.filter(r=>r.listId===lists[0].id):sessions.filter(s=>s.taskId&&Number(s.taskId.slice(-12))<denseCount+10);
   let cursor=null;
   for(let p=0;p<2;p++){
    reset();start=performance.now();
    const result=await repo.activityDrillPage(today,day,zone,version,kind,50,cursor,undefined,lists[0].id),metrics=measure(start);
    assert.equal(result.total,denseCount);assert.deepEqual(result.rows.map(r=>r.id),expected.slice(p*50,(p+1)*50).map(r=>r.id));assert.ok(result.next);
    assert.ok(metrics.scanRows<=52&&metrics.entityReads<=101&&metrics.conservativeBytes<24*1024*1024);
    drill[kind+'Page'+(p+1)]=metrics;cursor=result.next;
   }
  }
  const forecast={};
  for(const listId of [lists[1].id,lists[0].id,null]){
   reset();start=performance.now();const result=await repo.durationEvidence(today,zone,version,30,undefined,listId),metrics=measure(start);
   if(listId===lists[1].id){
    const samples=durationSamples({tasks,sessions},today,listId);
    assert.equal(samples.length,sparseCount);assert.deepEqual(result.diagnostics,durationDiagnostics(samples));assert.deepEqual(result.forecast,durationForecast(samples,30));assert.equal(result.frozenDiagnostics.count,0);assert.ok(metrics.conservativeBytes<24*1024*1024&&metrics.scanRows+metrics.pointReads<100000);assert.equal(metrics.entityReads,1);
   }else assert.deepEqual(result,{viewVersion:version,today,zone,scopeListId:listId,unavailable:'budget'});
   forecast[listId===null?'globalDense':listId===lists[0].id?'dense':'sparse']={...metrics,status:result.unavailable??'ok'};
  }
  reset();start=performance.now();await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...target,revision:'2',listId:lists[2].id}]});const move=measure(start);
  assert.ok(move.scanRows<20,'foreground migration scans history');version=await repo.catalogVersion();assert.equal(await repo.durationEvidence(today,zone,version),null);
  let batches=0,maxBatchMs=0,maxScanRows=0;reset();start=performance.now();
  while(true){const before=performance.now(),n=scanRows,done=await repo.maintainEvidence(64);maxBatchMs=Math.max(maxBatchMs,performance.now()-before);maxScanRows=Math.max(maxScanRows,scanRows-n);batches++;if(done)break;if(batches>100)assert.fail('migration did not finish')}
  const migration={...measure(start),batches,maxBatchMs:+maxBatchMs.toFixed(3),maxScanRows};assert.ok(maxScanRows<=66);
  for(let i=0;!await repo.maintainListStatisticsAggregate(64);i++)if(i>1000)assert.fail('P1 migration did not finish');
  tasks[denseCount].listId=lists[2].id;
  const after=await repo.durationEvidence(today,zone,version,30,undefined,lists[2].id),expected=durationSamples({tasks,sessions},today,lists[2].id);assert.equal(expected.length,1);assert.deepEqual(after.diagnostics,durationDiagnostics(expected));assert.deepEqual(after.forecast,durationForecast(expected,30));
  const targetDate=shiftDay(today,-1-denseCount%120),afterDrill=await repo.activityDrillPage(today,targetDate,zone,version,'focus',50,null,undefined,lists[2].id);assert.equal(afterDrill.total,1);assert.equal(afterDrill.rows[0].taskId,target.id);
  console.log('V3_P3_SCALE '+JSON.stringify({count,denseCount,sparseCount,historyCount,bootstrapMs,backfillMs,maintenanceCalls:calls+1,drill,forecast,move,migration,assertions:'passed'}));
 }finally{store.destroy()}
});

// R5.8 P4: real 100k-task projection, sparse report and dense interval shape.
test('R5.8 P4 scale review summary, conflicts, action and detail pages',async()=>{
 const store=sqliteFixture(),scope={workspaceId:w,deviceId:d,generation:'1'},zone=Intl.DateTimeFormat().resolvedOptions().timeZone,today='2026-12-06',period={since:'2026-12-05',until:today},previous={since:'2026-12-03',until:'2026-12-04'};
 const {canonical,validateRow}=await import('../../src/core/v3/contracts.ts');
 const {reviewAccumulator,reviewAction}=await import('../../src/core/v3/review.ts');
 const {readReviewMetrics,readReviewConflicts,reviewSection}=await import('../../src/services/v3/review-partitions.ts');
 const {reviewTaskFact}=await import('../../src/core/v3/review-fact.ts');
 const {statisticsFocus}=await import('../../src/core/v3/statistics.ts');
 const {dayProjector}=await import('../../src/core/v3/planning.ts');
 const count=100000,doneCount=1000,busyCount=3500,plannedCount=30000,stamp=(date,time)=>new Date(date+'T'+time).toISOString(),date='2026-12-05';
 const list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null},rows=[list],tasks=[],focus=[];
 const oracle=reviewAccumulator(period,previous,today,zone);oracle.list(list);
 for(let i=0;i<count;i++){
  const done=i<doneCount,planned=i<plannedCount,start=i>=doneCount&&i<doneCount+busyCount?{kind:'floating',dateTime:date+'T10:00'}:planned?{kind:'date',date:i%5===0?'2026-12-04':date}:null,completedAt=done?stamp(date,'20:00'):null;
  const row={kind:'task',id:id(i+1),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start,deadline:done?{kind:'date',date:i%2?date:'2026-12-04'}:null,durationMinutes:30,points:done?i%3-1:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:done?'completed':'pending',createdAt:'2024-01-01T00:00:00.000Z',updatedAt:completedAt??at,completedAt,deletedAt:null};
  rows.push(row);tasks.push(row);
  // Independent formulas below cover large workspace; original accumulator
  // also runs on the complete relevant subset, omitting only undated pending rows.
  if(planned){oracle.task(reviewTaskFact(row));oracle.action(row)}
  if(done){
   const f={kind:'focus',id:id(200000+i),workspaceId:w,revision:'1',taskId:row.id,ownerDeviceId:d,startedAt:stamp(date,'08:00'),endedAt:stamp(date,'08:20'),status:'finished'};
   rows.push(f);focus.push(f);oracle.focusFact(statisticsFocus(f));
  }
 }
 let gets=0,hits=0,scanCalls=0,scanRows=0,bytes=0,charged=0,entities=0;
 const reset=()=>{gets=hits=scanCalls=scanRows=bytes=charged=entities=0};
 const measure=start=>({ms:+(performance.now()-start).toFixed(3),pointReads:gets,pointHits:hits,scanCalls,scanRows,logicalBytes:bytes,conservativeBytes:charged,entityReads:entities});
 const instrument={transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){gets++;if(k.startsWith('view:'))entities++;const v=await t.get(k);charged+=(k.length+(v?.length??0))*4;if(v!==undefined){hits++;bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}return v},async scan(...a){scanCalls++;const rs=await t.scan(...a);scanRows+=rs.length;for(const [k,v] of rs){bytes+=Buffer.byteLength(k)+Buffer.byteLength(v);charged+=(k.length+v.length)*4}return rs}}))};
 const safe=m=>assert.ok(m.pointReads+m.scanRows<100000&&m.conservativeBytes<24*1024*1024,JSON.stringify(m));
 const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]]));
 try{
  const repo=createV3Repository(instrument,scope);let start=performance.now();await repo.bootstrap({workspaceId:w,cursor:'0',rows});rows.length=0;const bootstrapMs=+(performance.now()-start).toFixed(3);
  const maintenance={};for(const name of ['maintainStatisticsAggregate','maintainPartitions','maintainEvidence','maintainReviewReport']){start=performance.now();let calls=1;while(!await repo[name](200)){if(++calls>50000)assert.fail(name+' did not finish')}maintenance[name]={ms:+(performance.now()-start).toFixed(3),calls}}
  let version=await repo.catalogVersion();const expected=oracle.result(version);
  reset();start=performance.now();const result=await repo.reviewReportSummary(period,previous,today,zone,version),summary=measure(start);
  for(const name of ['metrics','habits','conflicts','deviation','longTrend'])assert.equal(result[name].status,'exact',name);
  safe(summary);
  const current=result.metrics.value.current,r=expected.r,v=expected.visual;
  assert.deepEqual(pick(current,['completed','plannedMinutes','focusMinutes','points']),pick(v.metrics,['completed','plannedMinutes','focusMinutes','points']));
  assert.equal(current.outstanding,r.outstanding.length);assert.equal(current.overdue,r.overdue.length);assert.deepEqual(pick(current,['deadlineTotal','deadlineMet']),pick(v.insights,['deadlineTotal','deadlineMet']));assert.deepEqual(current.efficiency,pick(v.insights,['planned','plannedDone','dated','onTime','completionRate','onTimeRate']));assert.deepEqual(current.trend,v.trend);
  assert.deepEqual(result.deviation.value,pick(v.insights,['matched','estimated','actual','bias','medianError']));assert.equal(result.conflicts.value.conflictCount,busyCount);assert.equal(result.conflicts.value.conflictCount,r.conflictCount);assert.deepEqual(result.longTrend.value.months,v.months);
  const namespace=canonical([w,d,'1']);
  reset();start=performance.now();const metrics=await instrument.transact(namespace,'readonly',t=>reviewSection(t,tx=>readReviewMetrics(tx,period))),metricsOnly=measure(start);assert.deepEqual(metrics.value,current);safe(metricsOnly);assert.equal(metricsOnly.scanRows,0);
  reset();start=performance.now();const conflict=await instrument.transact(namespace,'readonly',t=>reviewSection(t,tx=>readReviewConflicts(tx,period,previous))),conflicts=measure(start);assert.deepEqual(conflict.value,result.conflicts.value);safe(conflicts);
  const day=dayProjector(zone),order=(a,b)=>day(a.start).localeCompare(day(b.start))||a.id.localeCompare(b.id),planned=tasks.filter(t=>t.start&&day(t.start)>=period.since&&day(t.start)<=period.until).sort(order),pending=planned.filter(t=>t.status==='pending'),overdue=tasks.filter(t=>t.status==='pending'&&t.start&&day(t.start)<period.since).sort(order),actions=[...tasks.filter(t=>t.status==='pending'&&t.start&&day(t.start)<=period.until)].sort(order).map(t=>reviewAction(t,today,zone)).filter(Boolean);
  const pages={};
  for(const [kind,wanted,p] of [['planned',planned,period],['outstanding',pending,period],['overdue',overdue,period],['action',actions,period],['completed',tasks.slice(0,doneCount),{since:date,until:date}],['focus',focus,{since:date,until:date}]]){
   let cursor=null;for(let i=0;i<2;i++){
    reset();start=performance.now();const page=await repo.reviewReportPage(p,today,zone,version,kind,50,cursor),m=measure(start);
    assert.equal(page.status,'exact');assert.deepEqual(page.value.rows.map(r=>r.id),wanted.slice(i*50,(i+1)*50).map(r=>r.id));if(kind==='action')assert.deepEqual(page.value.rows,wanted.slice(i*50,(i+1)*50));assert.ok(page.value.next);assert.ok(m.scanRows<=51&&m.entityReads<=100);safe(m);pages[kind+(i+1)]=m;cursor=page.value.next;
   }
  }
  // Real authoritative updates, 3500 * 31 intervals > unchanged interval cap.
  start=performance.now();let seq=0;for(let i=doneCount;i<doneCount+busyCount;i+=100){
   const changes=tasks.slice(i,Math.min(i+100,doneCount+busyCount)).map(t=>({...t,revision:'2',plan:{minutes:30,locked:false,segments:Array.from({length:30},(_,j)=>({id:id(400000+Number(t.id.slice(-12))*30+j),dateTime:date+'T10:00',minutes:30}))}}));
   await repo.receiveCommit({workspaceId:w,from:String(seq),to:String(++seq),changes});
  }
  const denseWriteMs=+(performance.now()-start).toFixed(3);version=await repo.catalogVersion();
  reset();start=performance.now();const dense=await repo.reviewReportSummary(period,previous,today,zone,version),denseSummary=measure(start);assert.deepEqual(dense.conflicts,{status:'budget'});assert.deepEqual(dense.metrics,result.metrics);assert.deepEqual(dense.deviation,result.deviation);assert.deepEqual(dense.habits,result.habits);
  reset();start=performance.now();const denseOnly=await instrument.transact(namespace,'readonly',t=>reviewSection(t,tx=>readReviewConflicts(tx,period,previous))),denseConflicts=measure(start);assert.deepEqual(denseOnly,{status:'budget'});
  console.log('V3_P4_SCALE '+JSON.stringify({count,doneCount,busyCount,plannedCount,focusCount:focus.length,bootstrapMs,maintenance,summary,metricsOnly,conflicts,pages,denseWriteMs,denseSummary,denseConflicts,assertions:'passed'}));
 }finally{store.destroy()}
});
