import {counter} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow} from '../../core/v3/contracts.ts';
import {validInstant} from '../../core/wall-time.ts';
import {durationSamples,frozenDurationSamples,durationForecast} from '../../core/duration-forecast.js';
import {weeklyAccumulator,validateSmartQuery} from '../../core/v3/weekly-planning.ts';
import type {SmartQuery,WeeklyQuery} from '../../core/v3/weekly-planning.ts';
import {projectForecastAccumulator} from '../../core/v3/project-forecast.ts';
import type {ProjectForecastQuery} from '../../core/v3/project-forecast.ts';
import {get,key} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {localZone} from './statistics-aggregate.ts';
import type {createStatisticsReader} from './statistics-reader.ts';
import {readAtVersion} from './workspace-read.ts';
import type {ReportMeta,ReportRows,WorkspaceRead} from './workspace-read.ts';

type Sources={
 read:WorkspaceRead;
 meta:(t:RecordTransaction)=>Promise<ReportMeta>;
 checkEntity:(row:unknown,k:string)=>EntityRow;
 reportRows:ReportRows;
 statisticsWorkspace:ReturnType<typeof createStatisticsReader>['statisticsWorkspace'];
};
type ScheduleFacts=Pick<ReturnType<typeof weeklyAccumulator>,'task'|'calendar'|'focus'>;
const labelBatch=200;

function prepare<T>(input:T,version:Cursor,now:number,signal?:AbortSignal){
 signal?.throwIfAborted();
 counter(version,'cursor');
 if(!validInstant(now))throw Error('invalid planning time');
 return structuredClone(input);
}

function assertCurrent(zone:string,signal?:AbortSignal){
 signal?.throwIfAborted();
 if(localZone()!==zone)throw Error('view-changed');
}

export function createScheduleReader({read,meta,checkEntity,reportRows,statisticsWorkspace}:Sources){
 // Process tasks before focus so the accumulators know all owners. Only the
 // read sequence is shared. Each model still controls its own fact budget.
 async function collect(aggregate:ScheduleFacts,version:Cursor,zone:string,signal?:AbortSignal){
  for(const prefix of ['view-active:','view-kind:calendar:','view-kind:focus:']){
   for await(const row of reportRows(prefix,version,signal,zone)){
    if(row.kind==='task')aggregate.task(row);
    else if(row.kind==='calendar')aggregate.calendar(row);
    else if(row.kind==='focus')aggregate.focus(row);
    else throw Error('invalid schedule fact');
   }
  }
  assertCurrent(zone,signal);
 }

 async function weeklyPlanning(input:WeeklyQuery,version:Cursor,now:number,signal?:AbortSignal){
  const q=prepare(input,version,now,signal),aggregate=weeklyAccumulator(q,now);
  await collect(aggregate,version,q.zone,signal);
  const pending=await readAtVersion(read,meta,version,signal)(async(_,m)=>m.pendingCount);
  assertCurrent(q.zone,signal);
  return aggregate.result(version,pending);
 }

 async function smartPlanning(input:SmartQuery,version:Cursor,now:number,signal?:AbortSignal){
  const q=prepare(input,version,now,signal);
  validateSmartQuery(q);
  const {date,days,zone,week}=q,aggregate=weeklyAccumulator({date,days,zone,week},now,q);
  await collect(aggregate,version,zone,signal);
  const pending=await readAtVersion(read,meta,version,signal)(async(_,m)=>m.pendingCount);
  assertCurrent(zone,signal);
  return aggregate.smartResult(version,pending);
 }

 async function listName(t:RecordTransaction,id:EntityId){
  const k=key('view:',id),row=checkEntity(await get(t,k),k);
  if(row.kind!=='list')throw Error('目标清单不可用');
  return row.name;
 }

 async function projectForecast(input:ProjectForecastQuery,version:Cursor,now:number,signal?:AbortSignal){
  const q=prepare(input,version,now,signal),aggregate=projectForecastAccumulator(q,now);
  const load=readAtVersion(read,meta,version,signal);
  const labels:Record<string,string>={[q.listId]:await load(t=>listName(t,q.listId))};
  assertCurrent(q.zone,signal);
  await collect(aggregate,version,q.zone,signal);

  let calibration={count:0,factor:null as number|null};
  if(q.historical){
   // Use only frozen estimates captured before the first focus session.
   const stats=await statisticsWorkspace(q.date,q.zone,version,signal);
   const samples=frozenDurationSamples(stats.data,durationSamples(stats.data,q.date))
    .filter((s:{completedAt:number})=>s.completedAt<=now);
   const f=durationForecast(samples,10000);
   calibration={count:Math.min(500,samples.length),factor:f&&f.median>0?f.median/10000:null};
  }
  const pending=await load(async(_,m)=>m.pendingCount);
  assertCurrent(q.zone,signal);
  const result=aggregate.result(version,pending,calibration);
  const ids=result.projects.map(p=>p.listId).filter(id=>id!==q.listId);
  for(let i=0;i<ids.length;i+=labelBatch){
   await load(async t=>{
    for(const id of ids.slice(i,i+labelBatch))labels[id]=await listName(t,id);
   });
  }
  // A write after any label page invalidates the whole forecast.
  await load(async()=>undefined);
  assertCurrent(q.zone,signal);
  return {...result,labels};
 }
 return {weeklyPlanning,smartPlanning,projectForecast};
}
