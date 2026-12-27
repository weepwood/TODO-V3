import {statisticsAccumulator,statisticsFocus} from '../../core/v3/statistics.ts';
import type {StatisticsFocus,StatisticsTask} from '../../core/v3/statistics.ts';
import {statisticsPrefix,statisticsReady,readStatisticsTask,readStatisticsFocus,readStatisticsCheckin} from './statistics-index.ts';
import {counter,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow} from '../../core/v3/contracts.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {shiftDay} from '../../core/v3/planning.ts';
import {baselineKey,decodeBaseline,baselineEstimates,readFrozenEstimates} from './plan-baseline-reader.ts';
import type {FrozenEstimate} from '../../core/v3/plan-baseline.ts';
import {frozenDurationSamples,durationForecast,durationDiagnostics} from '../../core/duration-forecast.js';
import type {RecordTransaction} from './record-store.ts';
import {get,key} from './record-json.ts';
import {withReadSignal} from './workspace-read.ts';
import type {WorkspaceRead} from './workspace-read.ts';
import {derivedVersion} from './index-lifecycle.ts';
import {wallet} from './view-projection.ts';
import {currentAggregateState,localZone,readActivityDay,readStatisticsOverview} from './statistics-aggregate.ts';
import {listAggregateReady,readListActivityDay,readListStatisticsOverview} from './list-statistics-aggregate.ts';
import {partitionState,readTaskPartitions,readHabitPartitions,readHabitPartition} from './statistics-partitions.ts';
import {evidenceReady,readDrillPage,readDurationEvidence,EvidenceBudget,EvidenceBudgetExceeded} from './statistics-evidence.ts';
import type {DrillKind,DrillCursor} from './statistics-evidence.ts';

type ReportRows=(prefix:string,version:Cursor,signal?:AbortSignal)=>AsyncIterable<EntityRow>;
type Metadata={viewVersion:Cursor;pendingCount:number};
type CheckEntity=(row:unknown,k:string)=>EntityRow;

// Each bounded projection uses a single transaction. Full reports page
// through multiple transactions at the requested version and can fall
// back to the source rows when a compact index is not available.
export function createStatisticsReader(read:WorkspaceRead,meta:(t:RecordTransaction)=>Promise<Metadata>,checkEntity:CheckEntity,reportRows:ReportRows){
 async function statisticsList(t:RecordTransaction,listId:EntityId){
  const k=key('view:',listId),row=checkEntity(await get(t,k),k);
  if(row.kind!=='list')throw Error('invalid statistics list');
  return row;
 }

 async function atVersion<T>(version:Cursor,listId:EntityId|null,signal:AbortSignal|undefined,load:(t:RecordTransaction,m:Metadata)=>Promise<T>){
  counter(version,'cursor');
  if(listId!==null)uuid(listId,'entity');
  return withReadSignal(read,signal)(async t=>{
   const m=await meta(t);
   if(m.viewVersion!==version)throw Error('view-changed');
   if(listId!==null)await statisticsList(t,listId);
   if(await t.get(derivedVersion)!==JSON.stringify(version))return null;
   return load(t,m);
  });
 }

 async function overviewReady(t:RecordTransaction,version:Cursor,zone:string,listId:EntityId|null){
  return listId===null?(await currentAggregateState(t,version,zone))?.phase==='ready':listAggregateReady(t,version);
 }

 async function statisticsOverview(today:string,zone:string,version:Cursor,signal?:AbortSignal,listId:EntityId|null=null){
  if(!civilDay(today)||zone!==localZone()||!civilDay(shiftDay(today,-363)))throw Error('invalid statistics overview query');
  return atVersion(version,listId,signal,async t=>{
   if(!await overviewReady(t,version,zone,listId))return null;
   const balance=await wallet(t);
   const model=listId===null?await readStatisticsOverview(t,version,today,zone,balance):await readListStatisticsOverview(t,version,today,zone,balance,listId);
   return {...model,scopeListId:listId};
  });
 }

 async function activityDrillPage(today:string,date:string,zone:string,version:Cursor,kind:DrillKind,limit=50,cursor:DrillCursor|null=null,signal?:AbortSignal,listId:EntityId|null=null){
  if(!civilDay(today)||!civilDay(date)||!civilDay(shiftDay(today,-363))||date<shiftDay(today,-363)||date>today||zone!==localZone()||!['task','focus'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid drill query');
  const anchor=cursor===null?null:{...cursor};
  if(anchor&&(anchor.version!==version||anchor.zone!==zone||anchor.date!==date||anchor.listId!==listId||anchor.kind!==kind))throw Error('invalid or stale drill cursor');
  return atVersion(version,listId,signal,async t=>{
   if(!await evidenceReady(t,version,zone)||!await overviewReady(t,version,zone,listId))return null;
   // Totals describe the entire day, independent of the selected page.
   const day=listId===null?await readActivityDay(t,date):await readListActivityDay(t,date,listId);
   const page=await readDrillPage(t,version,zone,date,listId,kind,limit,anchor,checkEntity,signal);
   return {...page,total:kind==='task'?day.completed:day.focusCount,focusMinutes:Math.round(day.focusMs/60000)};
  });
 }

 async function durationEvidence(today:string,zone:string,version:Cursor,estimate=30,signal?:AbortSignal,listId:EntityId|null=null){
  if(!civilDay(today)||!civilDay(shiftDay(today,-179))||zone!==localZone()||!Number.isFinite(estimate)||estimate<=0||estimate>10080)throw Error('invalid duration evidence query');
  return atVersion(version,listId,signal,async(t,m)=>{
   if(!await evidenceReady(t,version,zone))return null;
   const budget=new EvidenceBudget();
   const base={viewVersion:version,today,zone,scopeListId:listId};
   try{
    const samples=await readDurationEvidence(t,today,zone,listId,budget,signal),frozenEstimates:FrozenEstimate[]=[];
    // No need to read baseline days that have no eligible samples.
    for(const date of new Set(samples.map(s=>s.date))){
     const k=baselineKey(date),raw=await t.get(k);
     budget.take(k,raw);
     if(raw===undefined)continue;
     const b=decodeBaseline(k,raw);
     if(b.zone===zone)frozenEstimates.push(...baselineEstimates(b));
    }
    const frozen=frozenDurationSamples({frozenEstimates},samples);
    return {...base,pendingCount:m.pendingCount,estimate,accuracy:'exact' as const,
     diagnostics:durationDiagnostics(samples),forecast:durationForecast(samples,estimate),
     frozenDiagnostics:durationDiagnostics(frozen),frozenForecast:durationForecast(frozen,estimate)};
   }catch(e){
    if(e instanceof EvidenceBudgetExceeded)return {...base,unavailable:'budget' as const};
    throw e;
   }
  });
 }

 async function statisticsPartitions(today:string,zone:string,range:number,version:Cursor,signal?:AbortSignal,listId:EntityId|null=null){
  if(!civilDay(today)||!civilDay(shiftDay(today,-179))||zone!==localZone()||!Number.isInteger(range)||range<1||range>90)throw Error('invalid P2 statistics query');
  return atVersion(version,listId,signal,async t=>{
   if((await currentAggregateState(t,version,zone,partitionState))?.phase!=='ready')return null;
   const tasks=await readTaskPartitions(t,today,range,listId,signal);
   const habits=await readHabitPartitions(t,today,range,checkEntity,signal);
   return {viewVersion:version,today,zone,range,scopeListId:listId,balance:await wallet(t),...tasks,habits};
  });
 }

 async function habitPartition(id:EntityId,today:string,days:number,version:Cursor,signal?:AbortSignal){
  uuid(id,'entity');
  if(!civilDay(today)||!Number.isInteger(days)||days<1||days>180||!civilDay(shiftDay(today,1-days)))throw Error('invalid habit partition query');
  return atVersion(version,null,signal,async t=>{
   if((await currentAggregateState(t,version,localZone(),partitionState))?.phase!=='ready')return null;
   const k=key('view:',id);
   const habit=checkEntity(await get(t,k),k);
   if(habit.kind!=='habit')throw Error('invalid habit');
   const records=await readHabitPartition(t,habit,today,days,signal);
   return {viewVersion:version,habit,records};
  });
 }
 // The full workspace and review can span several transactions. Every
 // page, including an empty one and the last wallet read, checks the version.
 function reportRead(version:Cursor,signal?:AbortSignal){
  const load=withReadSignal(read,signal);
  return <T>(fn:(t:RecordTransaction,m:Metadata)=>Promise<T>)=>load(async t=>{
   const m=await meta(t);
   if(m.viewVersion!==version)throw Error('view-changed');
   return fn(t,m);
  });
 }

 async function* statisticsRows<T>(kind:'task'|'focus'|'checkin',version:Cursor,parse:(k:string,raw:string)=>T,signal?:AbortSignal,listId?:EntityId){
  const page=reportRead(version,signal),prefix=statisticsPrefix+kind+':'+(listId?listId+':':'');
  let after:string|undefined;
  for(;;){
   const rows=await page(async t=>{
    if(await t.get(statisticsReady)!=='1')throw Error('view-changed');
    return t.scan(prefix,201,after);
   });
   for(const [k,raw] of rows.slice(0,200)){
    signal?.throwIfAborted();
    yield parse(k,raw);
   }
   if(rows.length<=200)return;
   after=rows[199][0];
  }
 }

 async function statisticsWorkspace(today:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal,listId:EntityId|null=null){
  signal?.throwIfAborted();
  counter(expectedVersion,'cursor');
  if(listId!==null)uuid(listId,'entity');
  const aggregate=statisticsAccumulator(today,timeZone),page=reportRead(expectedVersion,signal);
  const selectedIds=listId===null?null:new Set<EntityId>();
  const indexed=await page(async t=>{
   if(listId!==null)aggregate.list(await statisticsList(t,listId));
   return await t.get(statisticsReady)==='1';
  });
  const taskFact=(r:StatisticsTask)=>{
   if(listId!==null&&r.listId!==listId)throw Error('invalid statistics scope');
   aggregate.task(r);
   if(r.status!=='deleted')selectedIds?.add(r.id);
  };
  const focusFact=(r:StatisticsFocus)=>{
   if(!selectedIds||r.taskId!==null&&selectedIds.has(r.taskId))aggregate.focusFact(r);
  };
  const taskPrefix='view-active:'+(listId===null?'':listId+':');
  const catalog=listId===null?['view-kind:list:','view-kind:habit:']:['view-kind:habit:'];
  if(indexed){
   for await(const fact of statisticsRows('task',expectedVersion,readStatisticsTask,signal,listId??undefined))taskFact(fact);
   for await(const fact of statisticsRows('focus',expectedVersion,readStatisticsFocus,signal))focusFact(fact);
  }
  const prefixes=indexed?catalog:[taskPrefix,'view-kind:focus:',...catalog,'view-checkin:'];
  for(const prefix of prefixes)for await(const row of reportRows(prefix,expectedVersion,signal)){
   signal?.throwIfAborted();
   switch(row.kind){
    case 'task':taskFact(row);break;
    case 'focus':{
     const fact=statisticsFocus(row);
     if(fact)focusFact(fact);
     break;
    }
    case 'list':aggregate.list(row);break;
    case 'habit':aggregate.habit(row);break;
    case 'checkin':aggregate.checkin(row);break;
    default:throw Error('unexpected statistics entity');
   }
  }
  if(indexed)for await(const fact of statisticsRows('checkin',expectedVersion,readStatisticsCheckin,signal))aggregate.checkin(fact);
  const frozenEstimates=await readFrozenEstimates(page,today,timeZone,selectedIds);
  const result=await page(async(t,m)=>{
   const model=aggregate.result(expectedVersion,await wallet(t));
   return {...model,scopeListId:listId,data:{...model.data,frozenEstimates,forecastPendingCount:m.pendingCount}};
  });
  if(localZone()!==timeZone)throw Error('view-changed');
  return result;
 }

 return {statisticsWorkspace,statisticsRows,statisticsOverview,activityDrillPage,durationEvidence,statisticsPartitions,habitPartition};
}
