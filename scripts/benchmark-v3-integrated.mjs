// Disposable SQLite, deterministic synthetic data. No real accounts, network or native IPC.
// Run: TZ=UTC node --expose-gc --import=tsx scripts/benchmark-v3-integrated.mjs [10000,50000,100000]
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {arch,platform,cpus} from 'node:os';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {prepareActivity,activityDay} from '../src/core/stats-drill.js';
const sizes=process.argv[2]?.split(',').map(Number)??[10000,50000,100000];
assert.ok(sizes.length<=3&&new Set(sizes).size===sizes.length&&sizes.every(n=>[10000,50000,100000].includes(n))&&process.argv.length<=3,'invalid sizes');
assert.ok(global.gc,'use --expose-gc');
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001';
const scope={workspaceId:w,deviceId:d,generation:'1'},scopeKey=JSON.stringify([w,d,'1']);
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at='2026-12-05T00:00:00.000Z',today='2026-12-06',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const period={since:'2026-12-01',until:today},previous={since:'2026-11-25',until:'2026-11-30'};
const flags=new Set(['view-stat-ready','view-review-ready','view-browse-ready','view-task-focus-ready','view-session-ready']);
const median=ns=>[...ns].sort((a,b)=>a-b)[Math.floor(ns.length/2)];
const round=n=>+n.toFixed(2);
const notes='Synthetic planning notes. '.repeat(32);
const list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Synthetic inbox',folderId:null};
const task=i=>{const done=i%5!==1&&i!==2;return {kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:!done&&i%20===1?{kind:'date',date:'2026-12-05'}:null,deadline:null,durationMinutes:30,points:done?1:0,occurrence:null,title:(i%101===1?'needle ':'Task ')+i,notes,priority:0,status:done?'completed':'pending',createdAt:at,updatedAt:at,completedAt:done?at:null,deletedAt:null}};
const stamp=n=>new Date(Date.parse(at)+n*60000).toISOString();
const common={kind:'focus',workspaceId:w,revision:'1',ownerDeviceId:d,status:'finished'};
const cfg={focusMinutes:5,shortBreakMinutes:1,longBreakMinutes:2,longEvery:2,rounds:2};
function seed(n){
 const sessions=Array.from({length:100},(_,i)=>{
  const root=id(n*2+1+i*3),start=-i*1440,queuePlan={sessionId:root,members:[{taskId:id(1),revision:'1'},{taskId:id(2),revision:'1'}]};
  return [
   {...common,queuePlan,id:root,taskId:id(1),startedAt:stamp(start),endedAt:stamp(start+2),targetMinutes:5,cycle:{...cfg,phase:'focus',round:1}},
   {...common,queuePlan,id:id(n*2+2+i*3),taskId:id(1),startedAt:stamp(start+2),endedAt:stamp(start+3),targetMinutes:1,cycle:{...cfg,phase:'break',round:1}},
   {...common,queuePlan,id:id(n*2+3+i*3),taskId:id(2),startedAt:stamp(start+3),endedAt:stamp(start+5),targetMinutes:5,cycle:{...cfg,phase:'focus',round:2}}
  ];
 });
 const focus=Array.from({length:n/10},(_,i)=>({...common,id:id(n+1+i),taskId:id(3+i),startedAt:stamp(-i),endedAt:stamp(-i+1),status:i%5===0?'cancelled':'finished'}));
 return [list,...Array.from({length:n},(_,i)=>task(i+1)),...focus,...sessions.flat()];
}
function instrument(store){
 const metrics={get:0,entityGets:0,scan:0,scanRows:0,logicalReadBytes:0,put:0,remove:0,logicalWriteBytes:0};
 const port=legacy=>({transact:(s,m,fn)=>store.transact(s,m,t=>fn({
  async get(k){metrics.get++;if(k.startsWith('view:'))metrics.entityGets++;const v=await t.get(k);if(v!==undefined)metrics.logicalReadBytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return legacy&&flags.has(k)?undefined:v},
  async scan(...a){metrics.scan++;const rows=await t.scan(...a);metrics.scanRows+=rows.length;for(const [k,v] of rows)metrics.logicalReadBytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return rows},
  async put(k,v){metrics.put++;metrics.logicalWriteBytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return t.put(k,v)},
  async remove(k){metrics.remove++;return t.remove(k)}
 }))});
 return {repo:createV3Repository(port(false),scope),legacy:createV3Repository(port(true),scope),metrics,reset(){for(const k in metrics)metrics[k]=0}};
}
const budget=/安全读取上限|安全查询上限|超过.*读取预算/;
console.log('V3_INTEGRATED_ENV '+JSON.stringify({node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,zone,sizes,warmups:1,repetitions:3,notesBytes:Buffer.byteLength(notes),focus:'10% of tasks plus 300 session phases',fallback:'same implementation, ready flags hidden'}));
for(const n of sizes){
 const store=sqliteFixture(),f=instrument(store);
 try{
  const rows=seed(n);const t=performance.now();await f.repo.bootstrap({workspaceId:w,cursor:'0',rows});const bootstrapMs=round(performance.now()-t);rows.length=0;
  const version=await f.repo.catalogVersion();
  const indexes=await store.transact(scopeKey,'readonly',async tx=>{
   const result={};for(const prefix of ['view-task-focus:','view-session-root:','view-session-phase:','view-stat:','view-review:','view-browse:']){
    let after,count=0,bytes=0;for(;;){const p=await tx.scan(prefix,200,after);for(const [k,v] of p){count++;bytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}if(p.length<200)break;after=p.at(-1)[0]}result[prefix]={count,logicalBytes:bytes};
   }return result;
  });
  console.log('V3_INTEGRATED_SCALE '+JSON.stringify({n,bootstrapMs,indexes}));
  const measure=async(repo,query)=>{
   f.reset();const t=performance.now();let value,error;
   try{value=await query(repo)}catch(e){if(!budget.test(String(e)))throw e;error=String(e.message)}
   return {value,error,ms:performance.now()-t,operations:{...f.metrics}};
  };
  const summarize=rs=>({status:rs[0].error?'budget-rejected':'ok',...(rs[0].error?{error:rs[0].error}:{}),medianMs:round(median(rs.map(r=>r.ms))),maxMs:round(Math.max(...rs.map(r=>r.ms))),operations:rs[0].operations});
  const queries=[
   ['taskFocus',r=>r.taskFocusModel(id(1),version)],
   ['sessionHistory',r=>r.focusSessionHistory(version)],
   ['sessionRecovery',r=>r.focusRecoveryModel(id(n*2+1),today,zone,version)],
   ['queueSearch',r=>r.focusQueueModel([id(1)],today,zone,'needle',version)],
   ['queueBlank',r=>r.focusQueueModel([id(1)],today,zone,'',version)],
   ['statistics',r=>r.statisticsWorkspace(today,zone,version)],
   ['review',r=>r.reviewModel(period,previous,today,zone,version)]
  ];
  for(const [name,query] of queries){
   const samples={indexed:[],fallback:[]};let reference;
   for(let i=-1;i<3;i++){
    for(const key of i%2===0?['indexed','fallback']:['fallback','indexed']){
     const result=await measure(key==='indexed'?f.repo:f.legacy,query);
     if(i===-1&&key==='fallback')reference=result;
     if(!reference.error&&!result.error)assert.deepEqual(result.value,reference.value,name+' output mismatch');
     if(!result.error&&n===100000&&['queueSearch','queueBlank'].includes(name)){
      const candidates=Array.from({length:n},(_,i)=>task(i+1)).filter(t=>t.status==='pending'&&t.id!==id(1));
      const matching=candidates.filter(t=>name==='queueBlank'||t.title.includes('needle'));
      const backlog=candidates.filter(t=>t.start?.date<=today);
      assert.equal(result.value.matched,matching.length);assert.equal(result.value.backlogCount,backlog.length);
      assert.deepEqual(result.value.choices.map(t=>t.id),matching.slice(0,100).map(t=>t.id));
      assert.deepEqual(result.value.backlog,backlog.slice(0,100).map(t=>t.id));
     }
     if(reference.error!==result.error)assert.ok(n===100000&&['queueSearch','queueBlank'].includes(name)&&reference.error&&!result.error,'unexpected budget divergence '+name);
     if(i>=0)samples[key].push({error:result.error,ms:result.ms,operations:result.operations});
    }
   }
   for(const key of ['indexed','fallback']){
    const rejected=n===100000&&(['statistics','review'].includes(name)||key==='fallback'&&['queueSearch','queueBlank'].includes(name));
    assert.equal(!!samples[key][0].error,rejected,'unexpected budget outcome '+n+' '+name+' '+key);
   }
   console.log('V3_INTEGRATED_QUERY '+JSON.stringify({n,name,indexed:summarize(samples.indexed),fallback:summarize(samples.fallback)}));
   for(const rs of Object.values(samples))assert.ok(rs.every(r=>r.error===rs[0].error),'unstable query outcome '+name);
   reference=undefined;
  }
  // Unchanged bounded write path on an otherwise large image.
  f.reset();const start=performance.now();await f.repo.execute(op(1),{type:'task.edit',id:id(n),baseRevision:'1',patch:{title:'Edited synthetic task'}},at);
  const editMs=round(performance.now()-start),operations={...f.metrics};assert.equal(operations.scan,0);assert.equal((await f.repo.find(id(n))).title,'Edited synthetic task');
  console.log('V3_INTEGRATED_EDIT '+JSON.stringify({n,ms:editMs,operations}));
  const pageSamples=[];for(let i=-1;i<3;i++){
   f.reset();const start=performance.now(),page=await f.repo.listTasks(list.id,100,id(n-100));const ms=performance.now()-start;
   assert.equal(page.length,100);assert.equal(page.at(-1).title,'Edited synthetic task');if(i>=0)pageSamples.push({ms,operations:{...f.metrics}});
  }
  console.log('V3_INTEGRATED_PAGE '+JSON.stringify({n,medianMs:round(median(pageSamples.map(r=>r.ms))),operations:pageSamples[0].operations}));
  // Measure retained JS heap for an activity view, not process peak memory.
  if(n!==100000){
   const data=(await f.repo.statisticsWorkspace(today,zone,await f.repo.catalogVersion())).data;
   const dates=Array.from({length:10},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0'));
   const old=()=>dates.map(date=>activityDay(data,date)),fresh=()=>{const v=prepareActivity(data,'all',true);return dates.map(date=>v.day(date))};
   assert.deepEqual(fresh(),old());const timing=fn=>{fn();const times=[];for(let i=0;i<3;i++){const t=performance.now();fn();times.push(performance.now()-t)}return round(median(times))};
   const oldMs=timing(old),newMs=timing(fresh);
   global.gc();const base=process.memoryUsage().heapUsed;const view=prepareActivity(data,'all',true);global.gc();const retainedBytes=process.memoryUsage().heapUsed-base;assert.ok(view.pending>0);
   console.log('V3_INTEGRATED_ACTIVITY '+JSON.stringify({n,tasks:data.tasks.length,sessions:data.sessions.length,tenDatesLegacyMedianMs:oldMs,tenDatesPreparedMedianMs:newMs,gcHeapDeltaBytes:retainedBytes,heapObservation:retainedBytes<0?'inconclusive':'descriptive-only'}));
  }
 }finally{store.destroy()}
}
