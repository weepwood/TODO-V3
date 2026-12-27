import {canonical,counter,exact,instant,uuid,validText,validateTaskPlan} from './contracts.ts';
import type {Cursor,EntityId,FocusRow,Revision,TaskPlan,TaskRow,TaskTiming} from './contracts.ts';
import {statisticsFocus} from './statistics.ts';
import type {StatisticsFocus} from './statistics.ts';
import {nullableTemporal} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {sharedDayProjector,shiftDay} from './planning.ts';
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
 const day=sharedDayProjector(value.zone);if(day({kind:'instant',timestamp:value.capturedAt})!==value.date)throw Error('计划基线日期不一致');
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
 const day=sharedDayProjector(zone);if(day({kind:'instant',timestamp:at})!==date)throw Error('只允许冻结当天计划，不补造历史');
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
type Interval={start:string;end:string;ms:number};
type Completion={baseline:PlanBaseline;at:string;intervals:Interval[]};
type Observation={snapshot:BaselineTask;timing:string;completion:Completion|null};

function observedMinutes(intervals:Interval[]){
 if(!intervals.length)return null;
 intervals.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
 let ms=0;
 for(let i=0;i<intervals.length;i++){
  if(i>0&&intervals[i].start<intervals[i-1].end)return null;
  ms+=intervals[i].ms;
 }
 return ms/60000;
}

// A task may have many commitments but only one current row and completion.
// Route focus to that completion, never replay a session for every carry-over.
function observations(baselines:readonly PlanBaseline[]){
 const byTask=new Map<EntityId,PlanBaseline[]>(),current=new Map<EntityId,Observation>();
 for(const baseline of baselines){
  validateBaseline(baseline);
  if(baseline.zone!==baselines[0].zone)throw Error('invalid baseline zone');
  for(const t of baseline.tasks){
   const group=byTask.get(t.id);
   if(group)group.push(baseline);else byTask.set(t.id,[baseline]);
  }
 }
 const day=baselines.length?sharedDayProjector(baselines[0].zone):null;
 function task(row:TaskRow){
  const group=byTask.get(row.id);
  if(!day||!group||row.status==='deleted')return;
  let completion:Completion|null=null;
  if(row.status==='completed'&&row.completedAt){
   const at=row.completedAt,date=day({kind:'instant',timestamp:at});
   const baseline=group.find(b=>b.date===date);
   if(baseline&&at>=baseline.capturedAt)completion={baseline,at,intervals:[]};
  }
  const snapshot=baselineTask(row);
  current.set(row.id,{snapshot,timing:timing(snapshot),completion});
 }
 function focusFact(row:StatisticsFocus){
  if(!day||!row.taskId)return;
  const done=current.get(row.taskId)?.completion;
  if(!done||row.startedAt<done.baseline.capturedAt||row.endedAt>done.at||
     day({kind:'instant',timestamp:row.startedAt})!==done.baseline.date)return;
  // Restore exact integer elapsed milliseconds from the compact seconds fact.
  const ms=Math.round(row.seconds*1000);
  if(ms>0)done.intervals.push({start:row.startedAt,end:row.endedAt,ms});
 }
 function daily(baseline:PlanBaseline){
  const rows=baseline.tasks.map(original=>{
   const now=current.get(original.id),done=now?.completion?.baseline===baseline?now.completion:null;
   const outcome=!now?'missing' as const:done?'completed' as const:'not-completed' as const;
   return {original,current:now?.snapshot??null,outcome,changed:now?timing(original)!==now.timing:null,
    focusMinutes:done?observedMinutes(done.intervals):null};
  });
  const matched=rows.filter(r=>r.focusMinutes!==null);
  const estimated=matched.reduce((n,r)=>n+r.original.durationMinutes,0),recorded=matched.reduce((n,r)=>n+r.focusMinutes!,0);
  return {baseline,rows,planned:rows.length,plannedMinutes:rows.reduce((n,r)=>n+r.original.durationMinutes,0),
   completed:rows.filter(r=>r.outcome==='completed').length,changed:rows.filter(r=>r.changed===true).length,
   missing:rows.filter(r=>r.outcome==='missing').length,matched:matched.length,estimated,recorded,bias:matched.length?recorded-estimated:null};
 }
 function focus(row:FocusRow){const fact=statisticsFocus(row);if(fact)focusFact(fact)}
 return {task,focus,focusFact,daily,hasTask:(id:EntityId)=>byTask.has(id)};
}

export function baselineComparison(baseline:PlanBaseline){
 const {task,focus,focusFact,daily}=observations([baseline]);
 return {task,focus,focusFact,result:()=>daily(baseline)};
}
export type BaselineComparison=ReturnType<ReturnType<typeof baselineComparison>['result']>;

function baselineDates(since:string,until:string,baselines:readonly PlanBaseline[],otherZoneDates:readonly string[]){
 if(!civilDay(since)||!civilDay(until)||since>until||baselines.length+otherZoneDates.length>31)throw Error('invalid baseline range');
 const dates:string[]=[];
 for(let date=since;;date=shiftDay(date,1)){
  if(dates.length>=31)throw Error('invalid baseline range');
  dates.push(date);
  if(date===until)break;
 }
 const available=new Set(dates);
 for(const date of [...baselines.map(b=>b.date),...otherZoneDates]){
  if(!available.delete(date))throw Error('invalid baseline coverage');
 }
 return dates;
}

// Each frozen task/day is a commitment. A single-day review exposes the
// detailed rows and the same day's totals from a single comparison.
export function periodBaselineComparison(since:string,until:string,baselines:readonly PlanBaseline[],otherZoneDates:readonly string[]){
 const days=baselineDates(since,until,baselines,otherZoneDates);
 const {task,focus,focusFact,daily,hasTask}=observations(baselines);
 const other=new Set(otherZoneDates);
 function report(){
  const results=baselines.map(daily),lookup=new Map(results.map(b=>[b.baseline.date,b]));
  const sum=(k:'planned'|'plannedMinutes'|'completed'|'changed'|'missing'|'matched'|'estimated'|'recorded')=>results.reduce((n,d)=>n+d[k],0);
  const dates=days.map(date=>{
   const b=lookup.get(date),state=b?'frozen' as const:other.has(date)?'other-zone' as const:'missing' as const;
   return {date,state,planned:b?.planned??null,plannedMinutes:b?.plannedMinutes??null,completed:b?.completed??null,
    changed:b?.changed??null,missing:b?.missing??null,matched:b?.matched??null,estimated:b?.estimated??null,recorded:b?.recorded??null};
  });
  const matched=sum('matched'),estimated=sum('estimated'),recorded=sum('recorded');
  const baselinePeriod={dates,frozen:results.length,planned:sum('planned'),plannedMinutes:sum('plannedMinutes'),
   completed:sum('completed'),changed:sum('changed'),missing:sum('missing'),matched,estimated,recorded,bias:matched?recorded-estimated:null};
  return {baseline:since===until?results[0]??null:null,baselinePeriod};
 }
 return {task,focus,focusFact,hasTask,report,result:()=>report().baselinePeriod};
}
export type PeriodBaselineComparison=ReturnType<ReturnType<typeof periodBaselineComparison>['result']>;
export type FrozenEstimate={id:string;date:string;capturedAt:string;estimate:number};
