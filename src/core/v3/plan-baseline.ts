import {canonical,counter,exact,focusActiveMs,instant,uuid,validText,validateTaskPlan} from './contracts.ts';
import type {Cursor,EntityId,FocusRow,Revision,TaskPlan,TaskRow,TaskTiming} from './contracts.ts';
import {nullableTemporal} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector} from './planning.ts';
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
 const day=dayProjector(baseline.zone),ids=new Set(baseline.tasks.map(t=>t.id)),current=new Map<EntityId,{task:BaselineTask;completedAt:string|null;status:'pending'|'completed'}>(),actual=new Map<EntityId,number>();
 return {
  task(row:TaskRow){
   if(!ids.has(row.id)||row.status==='deleted')return;
   current.set(row.id,{task:baselineTask(row),completedAt:row.completedAt,status:row.status});
  },
  focus(row:FocusRow){
   if(row.status!=='finished'||row.cycle?.phase==='break'||!row.taskId||!ids.has(row.taskId)||!row.endedAt)return;
   // Only saved sessions wholly attributable to the post-capture cohort,
   // and ending before its observed completion. Unknown effort stays unknown.
   const t=current.get(row.taskId);
   if(!t||t.status!=='completed'||!t.completedAt||t.completedAt<baseline.capturedAt||day({kind:'instant',timestamp:t.completedAt})!==baseline.date||row.startedAt<baseline.capturedAt||day({kind:'instant',timestamp:row.startedAt})!==baseline.date||row.endedAt>t.completedAt)return;
   actual.set(row.taskId,(actual.get(row.taskId)??0)+focusActiveMs(row));
  },
  result(){
   const rows=baseline.tasks.map(original=>{
    const now=current.get(original.id),done=!!now&&now.status==='completed'&&!!now.completedAt&&now.completedAt>=baseline.capturedAt&&day({kind:'instant',timestamp:now.completedAt})===baseline.date;
    const ms=done?actual.get(original.id):undefined;
    return {original,current:now?.task??null,outcome:!now?'missing' as const:done?'completed' as const:'not-completed' as const,changed:now?timing(original)!==timing(now.task):null,focusMinutes:ms===undefined?null:ms/60000};
   });
   const matched=rows.filter(r=>r.focusMinutes!==null),estimated=matched.reduce((n,r)=>n+r.original.durationMinutes,0),recorded=matched.reduce((n,r)=>n+r.focusMinutes!,0);
   return {baseline,rows,planned:rows.length,plannedMinutes:rows.reduce((n,r)=>n+r.original.durationMinutes,0),completed:rows.filter(r=>r.outcome==='completed').length,changed:rows.filter(r=>r.changed===true).length,missing:rows.filter(r=>r.outcome==='missing').length,matched:matched.length,estimated,recorded,bias:matched.length?recorded-estimated:null};
  }
 };
}
export type BaselineComparison=ReturnType<ReturnType<typeof baselineComparison>['result']>;
