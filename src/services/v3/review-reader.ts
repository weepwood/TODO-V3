import {canonical,counter,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,EntityRow,TaskRow} from '../../core/v3/contracts.ts';
import {shiftDay} from '../../core/v3/planning.ts';
import {reviewAccumulator,validateReviewQuery} from '../../core/v3/review.ts';
import type {ReviewRange} from '../../core/v3/review.ts';
import {reviewTaskFact} from '../../core/v3/review-fact.ts';
import {statisticsFocus} from '../../core/v3/statistics.ts';
import type {StatisticsFocus} from '../../core/v3/statistics.ts';
import {periodBaselineComparison} from '../../core/v3/plan-baseline.ts';
import type {PlanBaseline} from '../../core/v3/plan-baseline.ts';
import {planBaselines,readBaseline} from './plan-baseline-reader.ts';
import {readAtVersion} from './workspace-read.ts';
import type {WorkspaceRead,ReportMeta,ReportRows} from './workspace-read.ts';
import type {RecordTransaction} from './record-store.ts';
import type {createStatisticsReader} from './statistics-reader.ts';
import {get,key} from './record-json.ts';
import {lifecycleIndex} from './view-projection.ts';
import {derivedVersion} from './index-lifecycle.ts';
import {currentAggregateState,localZone} from './statistics-aggregate.ts';
import {partitionState} from './statistics-partitions.ts';
import {evidenceReady} from './statistics-evidence.ts';
import {statisticsReady,readStatisticsFocus,readStatisticsCheckin} from './statistics-index.ts';
import {reviewReady,reviewPrefix,readReviewTask} from './review-index.ts';
import {reviewPartitionsReady,reviewSection,readReviewMetrics,readReviewHabits,readReviewConflicts,
 readReviewDetail,validateReviewCursor,readReviewDeviation,readReviewLongTrend} from './review-partitions.ts';
import type {ReviewDetailKind,ReviewDetailCursor} from './review-partitions.ts';

type Sources={
 read:WorkspaceRead;
 meta:(t:RecordTransaction)=>Promise<ReportMeta>;
 checkEntity:(row:unknown,k:string)=>EntityRow;
 reportRows:ReportRows;
 statisticsRows:ReturnType<typeof createStatisticsReader>['statisticsRows'];
};

function publish<T>(zone:string,signal:AbortSignal|undefined,result:T){
 signal?.throwIfAborted();
 if(localZone()!==zone)throw Error('view-changed');
 return result;
}

// A single day can be frozen or show a reason why it cannot. A multi-day
// report keeps the distinction between missing dates and other time zones.
async function reviewBaselines(load:WorkspaceRead,period:ReviewRange,today:string,zone:string,pendingCount:number){
 const values:PlanBaseline[]=[],otherZoneDates:string[]=[];
 let blocked:string|null=null;
 if(period.since===period.until){
  const day=await load(t=>readBaseline(t,period.since));
  if(!day)blocked=period.since!==today?'不能补录过去日期的计划基线':pendingCount?'请先同步待确认操作':null;
  else if(day.zone!==zone){
   otherZoneDates.push(day.date);
   blocked='基线时区为 '+day.zone+'，请在原时区查看';
  }else{
   values.push(day);
  }
 }else{
  for await(const day of planBaselines(load,period.since,period.until)){
   if(day.zone===zone)values.push(day);
   else otherZoneDates.push(day.date);
  }
 }
 return {values,otherZoneDates,blocked,pendingCount};
}

export function createReviewReader({read,meta,checkEntity,reportRows,statisticsRows}:Sources){
 async function reviewReportSummary(range:ReviewRange,priorRange:ReviewRange,today:string,zone:string,version:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();
  const period=structuredClone(range),previous=structuredClone(priorRange);
  validateReviewQuery(period,previous,today,zone);
  counter(version,'cursor');
  const summary=await readAtVersion(read,meta,version,signal)(async(t,m)=>{
   const ready=await t.get(derivedVersion)===JSON.stringify(version);
   const p4=ready&&await reviewPartitionsReady(t,version,zone);
   const p0=ready&&(await currentAggregateState(t,version,zone))?.phase==='ready';
   const p2=ready&&(await currentAggregateState(t,version,zone,partitionState))?.phase==='ready';
   const p3=ready&&await evidenceReady(t,version,zone);
   const unavailable={status:'not-ready' as const},legacy={status:'full-path-required' as const};
   const metrics=p0&&p2&&p4?await reviewSection(t,async tx=>({current:await readReviewMetrics(tx,period,signal),previous:await readReviewMetrics(tx,previous,signal)})):unavailable;
   const habits=p2?await reviewSection(t,tx=>readReviewHabits(tx,period,previous,checkEntity,signal)):unavailable;
   const conflicts=p4?await reviewSection(t,tx=>readReviewConflicts(tx,period,previous,signal)):unavailable;
   const deviation=p3?await reviewSection(t,tx=>readReviewDeviation(tx,version,zone,period,checkEntity,signal)):unavailable;
   const longTrend=p0&&p2?await reviewSection(t,tx=>readReviewLongTrend(tx,period.until,signal)):unavailable;
   signal?.throwIfAborted();
   return {viewVersion:version,today,zone,period,previous,pendingCount:m.pendingCount,metrics,habits,conflicts,deviation,baseline:legacy,habitAssociation:legacy,listTime:legacy,longTrend};
  });
  return publish(zone,signal,summary);
 }

 async function reviewReportPage(range:ReviewRange,today:string,zone:string,version:Cursor,kind:ReviewDetailKind,limit=50,anchor:ReviewDetailCursor|null=null,signal?:AbortSignal){
  signal?.throwIfAborted();
  const period=structuredClone(range),cursor=structuredClone(anchor);
  const prior=shiftDay(period.since,-1);
  validateReviewQuery(period,{since:prior,until:prior},today,zone);
  counter(version,'cursor');
  if(!['completed','focus','planned','outstanding','overdue','action'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid review page query');
  validateReviewCursor(cursor,version,zone,today,period,kind);
  const page=await readAtVersion(read,meta,version,signal)(async t=>{
   const drill=kind==='completed'||kind==='focus';
   const ready=await t.get(derivedVersion)===JSON.stringify(version)&&
    (drill?await evidenceReady(t,version,zone):await reviewPartitionsReady(t,version,zone));
   const base={viewVersion:version,zone,today,period,kind};if(!ready)return {...base,status:'not-ready' as const};
   const result=await reviewSection(t,tx=>readReviewDetail(tx,version,zone,today,period,kind,limit,cursor,checkEntity,signal));
   signal?.throwIfAborted();return {...base,...result};
  });
  return publish(zone,signal,page);
 }

 async function reviewModel(range:ReviewRange,priorRange:ReviewRange,today:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();
  counter(expectedVersion,'cursor');
  const period=structuredClone(range),previous=structuredClone(priorRange);
  const aggregate=reviewAccumulator(period,previous,today,timeZone);
  const load=readAtVersion(read,meta,expectedVersion,signal);
  const flags=await load(async(t,m)=>({
   pendingCount:m.pendingCount,statistics:await t.get(statisticsReady)==='1',review:await t.get(reviewReady)==='1'
  }));
  const base=await reviewBaselines(load,period,today,timeZone,flags.pendingCount);
  const periodComparison=periodBaselineComparison(period.since,period.until,base.values,base.otherZoneDates);
  const indexed=flags.statistics;
  const consumeEntity=(row:TaskRow)=>{aggregate.action(row);periodComparison.task(row)};
  if(flags.review){
   // Pair the compact page with the authoritative lifecycle directory.
   // A missing, extra or reordered fact is an error, not a partial report.
   let after:string|undefined;
   for(;;){
    signal?.throwIfAborted();
    const page=await load(async t=>{
     if(await t.get(reviewReady)!=='1')throw Error('view-changed');
     const active=await t.scan('view-active:',201,after===undefined?undefined:'view-active:'+after);
     const facts=await t.scan(reviewPrefix,201,after===undefined?undefined:reviewPrefix+after);
     if(active.length!==facts.length||active.some(([k],i)=>k.slice('view-active:'.length)!==facts[i][0].slice(reviewPrefix.length)))throw Error('incomplete review task index');
     for(let i=0;i<Math.min(200,facts.length);i++){
      signal?.throwIfAborted();
      const [k,raw]=facts[i],fact=readReviewTask(k,raw);
      if(uuid(JSON.parse(active[i][1]),'entity')!==fact.id)throw Error('invalid review task owner');
      aggregate.task(fact);
      if(periodComparison.hasTask(fact.id)||aggregate.needsAction(fact)){
       const entityKey=key('view:',fact.id),row=checkEntity(await get(t,entityKey),entityKey);
       if(row.kind!=='task'||lifecycleIndex(row)!==active[i][0]||canonical(reviewTaskFact(row))!==canonical(fact))throw Error('invalid review task entity');
       consumeEntity(row);
      }
     }
     return facts.length>200?facts[199][0].slice(reviewPrefix.length):undefined;
    });
    signal?.throwIfAborted();if(page===undefined)break;after=page;
   }
  }else for await(const row of reportRows('view-active:',expectedVersion,signal)){
   if(row.kind!=='task')throw Error('unexpected review task');aggregate.task(reviewTaskFact(row));consumeEntity(row);
  }
  const focusFact=(fact:StatisticsFocus)=>{aggregate.focusFact(fact);periodComparison.focusFact(fact)};
  if(indexed){for await(const fact of statisticsRows('focus',expectedVersion,readStatisticsFocus,signal))focusFact(fact)}
  else for await(const row of reportRows('view-kind:focus:',expectedVersion,signal)){
   if(row.kind!=='focus')throw Error('unexpected review focus');const fact=statisticsFocus(row);if(fact)focusFact(fact);
  }
  for(const prefix of ['view-kind:list:','view-kind:habit:'])for await(const row of reportRows(prefix,expectedVersion,signal)){
   if(row.kind==='list')aggregate.list(row);else if(row.kind==='habit')aggregate.habit(row);else throw Error('unexpected report catalog');
  }
  if(indexed){for await(const fact of statisticsRows('checkin',expectedVersion,readStatisticsCheckin,signal))aggregate.checkin(fact)}
  else for await(const row of reportRows('view-checkin:',expectedVersion,signal)){
   if(row.kind!=='checkin')throw Error('unexpected report checkin');aggregate.checkin(row);
  }
  for await(const row of reportRows('view-kind:calendar:',expectedVersion,signal)){
   if(row.kind!=='calendar')throw Error('unexpected report calendar');aggregate.calendar(row);
  }
  // A concurrent write after the last directory page invalidates the whole report.
  await load(async()=>undefined);
  const result=aggregate.result(expectedVersion),{baseline,baselinePeriod}=periodComparison.report();
  // A week or month ending today can contain a single date. Export
  // coverage from the comparison itself, including a missing or foreign day.
  const coverage='本机计划基线覆盖 '+baselinePeriod.frozen+'/'+baselinePeriod.dates.length+' 天';
  if(baseline){
   const {capturedAt,cursor}=baseline.baseline;
   result.r.notes.push(coverage+'。计划基线冻结于 '+capturedAt+'（游标 '+cursor+'，仅本机）：原计划 '+baseline.planned+' 项 / '+baseline.plannedMinutes+' 分钟；当前本机状态显示当天完成 '+baseline.completed+' 项，计划属性已变更 '+baseline.changed+' 项，当前缺失 '+baseline.missing+' 项。');
   if(base.pendingCount)result.r.notes.push('当前对照包含本机 '+base.pendingCount+' 项待同步操作，可能因冲突而变化；冻结基线不受影响。');
   result.r.notes.push('冻结后有绑定专注且当天完成的样本 '+baseline.matched+' 项；原估计 '+baseline.estimated+' 分钟，已记录专注 '+Math.round(baseline.recorded*10)/10+' 分钟。未记录或冻结前的投入不计入偏差，不代表全部工时。');
  }
  if(period.since===period.until&&!baseline){
   result.r.notes.push(coverage+'。'+(base.otherZoneDates.length?'已冻结的计划属于其他时区。':'当天没有本时区的冻结计划。'));
  }
  if(period.since!==period.until){
   const b=baselinePeriod;
   result.r.notes.push(coverage+'（其他时区及未冻结日期不计入）；原计划 '+b.planned+' 任务日 / '+b.plannedMinutes+' 分钟，当日完成 '+b.completed+' 任务日，计划属性变更 '+b.changed+'，当前缺失 '+b.missing+'。重复安排的任务按任务日计数。');
   result.r.notes.push('有效绑定专注样本 '+b.matched+' 项，原估计 '+b.estimated+' 分钟，冻结后记录投入 '+Math.round(b.recorded*10)/10+' 分钟；重叠会话、未知投入不计。');
   if(base.pendingCount)result.r.notes.push('当前对照包含 '+base.pendingCount+' 项待同步操作，可能变化；冻结记录不变。');
  }
  return publish(timeZone,signal,{...result,baseline,baselinePeriod,baselineBlocked:base.blocked,baselinePendingCount:base.pendingCount});
 }
 return {reviewReportSummary,reviewReportPage,reviewModel};
}
