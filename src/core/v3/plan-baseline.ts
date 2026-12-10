import {canonical,counter,exact,instant,uuid,validText,validateTaskPlan} from './contracts.ts';
import type {Cursor,EntityId,FocusRow,Revision,TaskPlan,TaskRow,TaskTiming} from './contracts.ts';
import {statisticsFocus} from './statistics.ts';
import type {StatisticsFocus} from './statistics.ts';
import {nullableTemporal} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector,shiftDay} from './planning.ts';
import {jsonBytes} from './sync-budget.ts';

// The daily baseline is a local, explicit observation, not an event log.
// Primary plan date owns the task estimate (same attribution as review).
export const BASELINE_LIMIT=366,BASELINE_TASK_LIMIT=500,BASELINE_BYTES=512*1024;
export type BaselineTask=TaskTiming&{id:EntityId;revision:Revision;title:string;plan:TaskPlan|null};
export type PlanBaseline={format:1;date:string;zone:string;capturedAt:string;cursor:Cursor;viewVersion:Cursor;tasks:BaselineTask[]};
export function baselineTask(row:TaskRow):BaselineTask{
 return {id:row.id,revision:row.revision,title:row.title,start:structuredClone(row.start),deadline:structuredClone(row.deadline),durationMinutes:row.durationMinutes,plan:structuredClone(row.plan??null)};
}
export function validateBaseline(value:unknown):asserts value is PlanBaseline{
 if(!exact(value,['format','date','zone','capturedAt','cursor','viewVersion','tasks'])||value.format!==1||!civilDay(value.date)||typeof value.zone!=='string'||value.zone.length>100||!instant(value.capturedAt)||!Array.isArray(value.tasks)||value.tasks.length>BASELINE_TASK_LIMIT||jsonBytes(value)>BASELINE_BYTES)throw Error('计划基线记录无效，原记录保留');
 const day=dayProjector(value.zone);if(day({kind:'instant',timestamp:value.capturedAt})!==value.date)throw Error('计划基线日期不一致');
 counter(value.cursor,'cursor');counter(value.viewVersion,'cursor');
 let last='';
 for(const t of value.tasks){
  if(!exact(t,['id','revision','title','start','deadline','durationMinutes','plan'])||!validText(t.title,1000,true)||typeof t.durationMinutes!=='number'||!Number.isInteger(t.durationMinutes)||t.durationMinutes<1||t.durationMinutes>10080)throw Error('invalid baseline task');
  const id=uuid(t.id,'entity');counter(t.revision,'revision');if(id<=last)throw Error('invalid baseline order');last=id;
  nullableTemporal(t.start);nullableTemporal(t.deadline);
  if(day(t.start)!==value.date)throw Error('baseline task date mismatch');
  if(t.plan!==null)validateTaskPlan(t.plan);
 }
}
export function planBaselineAccumulator(date:string,zone:string,at:string){
 if(!civilDay(date)||zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||!instant(at))throw Error('invalid baseline scope');
 const day=dayProjector(zone);if(day({kind:'instant',timestamp:at})!==date)throw Error('只允许冻结当天计划，不补造历史');
 const tasks:BaselineTask[]=[];let examined=0,bytes=0;
 return {
  task(row:TaskRow){
   if(++examined>100000)throw Error('计划基线查询超出安全预算');
   if(row.status!=='pending'||day(row.start)!==date)return;
   const fact=baselineTask(row);bytes+=jsonBytes(fact);
   if(tasks.length>=BASELINE_TASK_LIMIT||bytes>BASELINE_BYTES)throw Error('当天计划超出基线容量，未保存部分记录');
   tasks.push(fact);
  },
  result(cursor:Cursor,viewVersion:Cursor):PlanBaseline{
   const value:PlanBaseline={format:1,date,zone,capturedAt:at,cursor,viewVersion,tasks:tasks.sort((a,b)=>a.id.localeCompare(b.id))};
   validateBaseline(value);return value;
  }
 };
}
const timing=(t:BaselineTask)=>canonical([t.start,t.deadline,t.durationMinutes,t.plan]);
export function baselineComparison(baseline:PlanBaseline){
 validateBaseline(baseline);
 const day=dayProjector(baseline.zone),ids=new Set(baseline.tasks.map(t=>t.id)),current=new Map<EntityId,{task:BaselineTask;completedAt:string|null;status:'pending'|'completed'}>(),actual=new Map<EntityId,{start:string;end:string;ms:number}[]>();
 const focusFact=(row:StatisticsFocus)=>{
   if(!row.taskId||!ids.has(row.taskId))return;
   const t=current.get(row.taskId);
   if(!t||t.status!=='completed'||!t.completedAt||t.completedAt<baseline.capturedAt||day({kind:'instant',timestamp:t.completedAt})!==baseline.date||row.startedAt<baseline.capturedAt||day({kind:'instant',timestamp:row.startedAt})!==baseline.date||row.endedAt>t.completedAt)return;
   // Restore exact integer elapsed milliseconds from the compact seconds fact.
   const ms=Math.round(row.seconds*1000);if(ms<=0)return;
   const intervals=actual.get(row.taskId)??[];intervals.push({start:row.startedAt,end:row.endedAt,ms});actual.set(row.taskId,intervals);
 };
 return {
  task(row:TaskRow){
   if(!ids.has(row.id)||row.status==='deleted')return;
   current.set(row.id,{task:baselineTask(row),completedAt:row.completedAt,status:row.status});
  },
  focus(row:FocusRow){const fact=statisticsFocus(row);if(fact)focusFact(fact)},
  focusFact,
  result(){
   const rows=baseline.tasks.map(original=>{
    const now=current.get(original.id),done=!!now&&now.status==='completed'&&!!now.completedAt&&now.completedAt>=baseline.capturedAt&&day({kind:'instant',timestamp:now.completedAt})===baseline.date;
    const intervals=done?actual.get(original.id):undefined;
    let ms:number|undefined;
    if(intervals?.length){intervals.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));if(intervals.every((r,i)=>i===0||r.start>=intervals[i-1].end))ms=intervals.reduce((n,r)=>n+r.ms,0)}
    return {original,current:now?.task??null,outcome:!now?'missing' as const:done?'completed' as const:'not-completed' as const,changed:now?timing(original)!==timing(now.task):null,focusMinutes:ms===undefined?null:ms/60000};
   });
   const matched=rows.filter(r=>r.focusMinutes!==null),estimated=matched.reduce((n,r)=>n+r.original.durationMinutes,0),recorded=matched.reduce((n,r)=>n+r.focusMinutes!,0);
   return {baseline,rows,planned:rows.length,plannedMinutes:rows.reduce((n,r)=>n+r.original.durationMinutes,0),completed:rows.filter(r=>r.outcome==='completed').length,changed:rows.filter(r=>r.changed===true).length,missing:rows.filter(r=>r.outcome==='missing').length,matched:matched.length,estimated,recorded,bias:matched.length?recorded-estimated:null};
  }
 };
}
export type BaselineComparison=ReturnType<ReturnType<typeof baselineComparison>['result']>;


// Each frozen task/day is a commitment, not necessarily a unique task.
// A carried-over task may appear on several dates, but a completion belongs
// to its recorded completion date only.
export function periodBaselineComparison(since:string,until:string,baselines:readonly PlanBaseline[],otherZoneDates:readonly string[]){
 const byDate=new Map(baselines.map(b=>[b.date,baselineComparison(b)])),byTask=new Map<EntityId,ReturnType<typeof baselineComparison>[]>();
 for(const b of baselines)for(const t of b.tasks){const group=byTask.get(t.id)??[];group.push(byDate.get(b.date)!);byTask.set(t.id,group)}
 return {
  task(row:TaskRow){for(const c of byTask.get(row.id)??[])c.task(row)},
  focus(row:FocusRow){const fact=statisticsFocus(row);if(fact&&fact.taskId)for(const c of byTask.get(fact.taskId)??[])c.focusFact(fact)},
  focusFact(row:StatisticsFocus){if(row.taskId)for(const c of byTask.get(row.taskId)??[])c.focusFact(row)},
  result(){
   const daily=baselines.map(b=>byDate.get(b.date)!.result());
   const dates:{date:string;state:'frozen'|'missing'|'other-zone';planned:number|null;plannedMinutes:number|null;completed:number|null;changed:number|null;missing:number|null;matched:number|null;estimated:number|null;recorded:number|null}[]=[];
   const lookup=new Map(daily.map(b=>[b.baseline.date,b]));
   const sum=(k:'planned'|'plannedMinutes'|'completed'|'changed'|'missing'|'matched'|'estimated'|'recorded')=>daily.reduce((n,d)=>n+d[k],0);
   for(let date=since;date<=until;date=shiftDay(date,1)){
    if(dates.length>=31)throw Error('invalid baseline range');
    const b=lookup.get(date);
    dates.push({date,state:b?'frozen':otherZoneDates.includes(date)?'other-zone':'missing',planned:b?.planned??null,plannedMinutes:b?.plannedMinutes??null,completed:b?.completed??null,changed:b?.changed??null,missing:b?.missing??null,matched:b?.matched??null,estimated:b?.estimated??null,recorded:b?.recorded??null});
    if(date===until)break;
   }
   return {dates,frozen:daily.length,planned:sum('planned'),plannedMinutes:sum('plannedMinutes'),completed:sum('completed'),changed:sum('changed'),missing:sum('missing'),matched:sum('matched'),estimated:sum('estimated'),recorded:sum('recorded'),bias:sum('matched')?sum('recorded')-sum('estimated'):null};
  }
 };
}
export type PeriodBaselineComparison=ReturnType<ReturnType<typeof periodBaselineComparison>['result']>;
export type FrozenEstimate={id:string;date:string;capturedAt:string;estimate:number};
