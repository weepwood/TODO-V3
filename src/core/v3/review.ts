import {executionHeld} from './next-action.ts';
import {focusActiveMs} from './contracts.ts';
import type {CalendarRow,CheckinRow,FocusRow,HabitRow,ListRow,TaskRow,TransactionMember,Cursor} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector,shiftDay} from './planning.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import {buildReview} from '../task-review.js';
import {makeVisual,reviewMetricValues} from '../review-visual.js';
export type ReviewRange={since:string;until:string};
type ReviewTaskFact={id:TaskRow['id'];title:string;listId:TaskRow['listId'];status:'pending'|'completed';deletedAt:null;completedAt:string|null;date:string;duration:number;points:number};
type FocusFact={id:FocusRow['id'];taskId:FocusRow['taskId'];startedAt:string;seconds:number;mode:'focus'|'stopwatch'};
type HabitFact={id:HabitRow['id'];name:string;days:string[];target:number};
type BusyRange={id:string;start:number;end:number};
type ScheduleCommand=Extract<TransactionMember,{type:'task.schedule'}>;
const MAX_FACTS=100000,MAX_BYTES=24*1024*1024;
function validRange(r:ReviewRange){
 if(!r||!civilDay(r.since)||!civilDay(r.until)||r.since>r.until||Math.round((Date.parse(r.until)-Date.parse(r.since))/86400000)>30)throw Error('invalid review period');
}
// A floating time must resolve uniquely. Never choose one of two DST folds.
// Absolute / zoned values retain their exact instant.
function timedInstant(v:TemporalValue|null):number|null{
 if(!v||v.kind==='date')return null;
 return v.kind==='floating'?uniqueWallInstant(v.dateTime.slice(0,10),v.dateTime.slice(11)):Date.parse(v.timestamp);
}
function conflictsOf(ranges:BusyRange[]){
 const conflicts=new Set<string>();
 ranges.sort((a,b)=>a.start-b.start||a.end-b.end);
 let active:BusyRange|undefined;
 for(const r of ranges){if(active&&r.start<active.end){conflicts.add(r.id);conflicts.add(active.id)}if(!active||r.end>active.end)active=r}
 return conflicts;
}
export function reviewAccumulator(period:ReviewRange,previous:ReviewRange,today:string,timeZone:string){
 validRange(period);validRange(previous);
 if(!civilDay(today)||period.until>today||previous.until>=period.since||timeZone!==Intl.DateTimeFormat().resolvedOptions().timeZone)throw Error('invalid local review query');
 const day=dayProjector(timeZone),tasks:ReviewTaskFact[]=[],sessions:FocusFact[]=[],habits=new Map<string,HabitFact>(),lists:{id:string;name:string}[]=[],ranges:BusyRange[]=[],commands:ScheduleCommand[]=[];
 const deadlines=new Map<string,boolean>();
 let count=0,bytes=0,unresolved=0;
 const take=(cost=0)=>{count++;bytes+=cost;if(count>MAX_FACTS||bytes>MAX_BYTES)throw Error('回顾数据超出本机安全查询上限，请缩小工作空间规模；未生成不完整报告')};
 const tomorrow=shiftDay(today,1);
 return {
  task(row:TaskRow){
   if(row.status==='deleted')return;
   take(row.title.length*4+150);const date=day(row.start)??'';
   tasks.push({id:row.id,title:row.title,listId:row.listId,status:row.status,deletedAt:null,completedAt:row.completedAt,date,duration:row.durationMinutes,points:row.points});
   if(row.status==='pending'&&row.start&&row.start.kind!=='date'){
    const at=timedInstant(row.start);
    if(at===null)unresolved++;else ranges.push({id:row.id,start:at,end:at+(row.plan?.minutes??row.durationMinutes)*60000});
   }
   if(row.status==='pending')for(const segment of row.plan?.segments??[]){
    take(100);const at=timedInstant({kind:'floating',dateTime:segment.dateTime});
    if(at===null)unresolved++;else ranges.push({id:row.id,start:at,end:at+segment.minutes*60000});
   }
   if(row.status==='completed'&&row.completedAt&&row.deadline){
    const doneDay=day({kind:'instant',timestamp:row.completedAt})!;
    if(row.deadline.kind==='date')deadlines.set(row.id,doneDay<=row.deadline.date);
    else{const deadline=timedInstant(row.deadline);if(deadline===null)unresolved++;else deadlines.set(row.id,Date.parse(row.completedAt)<=deadline)}
   }
   if(row.status==='pending'&&!row.plan?.locked&&!row.plan?.segments.length&&!row.occurrence&&!executionHeld(row,today)&&row.start&&(row.start.kind==='date'||row.start.kind==='floating')&&date<=today&&civilDay(tomorrow)){
    const start=row.start.kind==='date'?{kind:'date' as const,date:tomorrow}:{kind:'floating' as const,dateTime:tomorrow+row.start.dateTime.slice(10)};
    if(start.kind==='date'||timedInstant(start)!==null)commands.push({type:'task.schedule',id:row.id,baseRevision:row.revision,start,deadline:row.deadline,durationMinutes:row.durationMinutes});
   }
  },
  focus(row:FocusRow){if(row.cycle?.phase==='break')return;if(row.status==='finished'&&row.endedAt){take(150);sessions.push({id:row.id,taskId:row.taskId,startedAt:row.startedAt,seconds:focusActiveMs(row)/1000,mode:row.targetMinutes?'focus':'stopwatch'})}},
  list(row:ListRow){take(row.name.length*4+80);lists.push({id:row.id,name:row.name})},
  habit(row:HabitRow){take(row.name.length*4+80);habits.set(row.id,{id:row.id,name:row.name,days:[],target:row.target})},
  checkin(row:CheckinRow){take(20);const h=habits.get(row.habitId);if(!h)throw Error('checkin without habit');if(row.amount>=(row.targetAtRecord??h.target))h.days.push(row.day)},
  calendar(row:CalendarRow){
   if(row.archived||row.start.kind==='date')return;
   take(80);const start=timedInstant(row.start),end=timedInstant(row.end);
   if(start===null||end===null||end<=start){unresolved++;return}
   ranges.push({id:'calendar:'+row.id,start,end});
  },
  result(viewVersion:Cursor){
   const data={tasks,sessions,habits:[...habits.values()],lists,calendarEvents:[]};
   const conflictIds=conflictsOf(ranges);
   const report=buildReview(data,period,conflictIds),prior=buildReview(data,previous,conflictIds);
   // Quantity history has only the V3 current target, not historical target
   // versions. Make that limitation visible in live and exported reports.
   const notes=['习惯达标日按当前 V3 目标数量重算，不补造历史目标版本。','计划时长采用当前任务的预计时长与计划开始日期，不代表历史计划快照；时间冲突含独立补充时间块。'];
   if(unresolved)notes.push(unresolved+' 条浮动时间因夏令时或无效区间不能唯一解析，未计入时间冲突或精确截止率。');
   const r={...report,notes};
   const visual=makeVisual(data,r);
   const relevant=r.completed.filter((t:ReviewTaskFact)=>deadlines.has(t.id));
   visual.insights.deadlineTotal=relevant.length;visual.insights.deadlineMet=relevant.filter((t:ReviewTaskFact)=>deadlines.get(t.id)).length;
   const actionable=new Set([...r.outstanding,...r.overdue].map(t=>t.id));
   return {r,visual,previous:{metrics:reviewMetricValues(prior)},commands:commands.filter(c=>actionable.has(c.id)),viewVersion};
  }
 };
}
export type ReviewModel=ReturnType<ReturnType<typeof reviewAccumulator>['result']>&{baseline:import('./plan-baseline.ts').BaselineComparison|null;baselinePeriod:import('./plan-baseline.ts').PeriodBaselineComparison|null;baselineBlocked:string|null;baselinePendingCount:number};
