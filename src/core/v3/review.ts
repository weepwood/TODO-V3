import {statisticsTaskDetail} from './statistics.ts';
import type {StatisticsFocus,StatisticsCheckin} from './statistics.ts';
import type {ReviewSummaryTask} from './review-fact.ts';
import {executionHeld} from './next-action.ts';
import {habitStatus,habitRhythmAt} from './contracts.ts';
import type {CalendarRow,HabitRow,ListRow,TaskRow,TransactionMember,Cursor} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {civilWeekday} from '../civil-date.ts';
import {dayProjector,shiftDay} from './planning.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import {buildReview} from '../task-review.js';
import {makeVisual,reviewMetricValues} from '../review-visual.js';
export type ReviewRange={since:string;until:string};
type ReviewTaskFact=ReturnType<typeof statisticsTaskDetail>;
type FocusFact=StatisticsFocus;
type HabitFact={id:HabitRow['id'];name:string;days:string[];target:number;sampleDays?:string[]};
export type BusyRange={id:string;start:number;end:number};
type ScheduleCommand=Extract<TransactionMember,{type:'task.schedule'}>;
const MAX_FACTS=100000,MAX_BYTES=24*1024*1024;
function validRange(r:ReviewRange){
 if(!r||!civilDay(r.since)||!civilDay(r.until)||r.since>r.until||Math.round((Date.parse(r.until)-Date.parse(r.since))/86400000)>30)throw Error('invalid review period');
}
// A floating time must resolve uniquely. Never choose one of two DST folds.
// Absolute / zoned values retain their exact instant.
export function timedInstant(v:TemporalValue|null):number|null{
 if(!v||v.kind==='date')return null;
 return v.kind==='floating'?uniqueWallInstant(v.dateTime.slice(0,10),v.dateTime.slice(11)):Date.parse(v.timestamp);
}
export function conflictsOf(ranges:BusyRange[]){
 const conflicts=new Set<string>();
 ranges.sort((a,b)=>a.start-b.start||a.end-b.end);
 let active:BusyRange|undefined;
 for(const r of ranges){if(active&&r.start<active.end){conflicts.add(r.id);conflicts.add(active.id)}if(!active||r.end>active.end)active=r}
 return conflicts;
}
export function validateReviewQuery(period:ReviewRange,previous:ReviewRange,today:string,timeZone:string){
 validRange(period);validRange(previous);
 if(!civilDay(today)||period.until>today||previous.until>=period.since||timeZone!==Intl.DateTimeFormat().resolvedOptions().timeZone)throw Error('invalid local review query');
}
// Summary rows may omit the execution hold and occurrence. Use the same
// date boundary for the cheap filter and the authoritative row check.
export function reviewActions(today:string,day:ReturnType<typeof dayProjector>){
 const tomorrow=shiftDay(today,1),canMove=civilDay(tomorrow);
 function needsAction(row:ReviewSummaryTask|TaskRow){
  const {start,plan}=row;
  return canMove&&row.status==='pending'&&!plan?.locked&&!plan?.segments.length&&start!==null&&
   (start.kind==='date'||start.kind==='floating')&&(day(start)??'')<=today;
 }
 function command(row:TaskRow):ScheduleCommand|null{
  if(!needsAction(row)||row.occurrence||executionHeld(row,today))return null;
  const {start,id,revision,deadline,durationMinutes}=row;
  if(!start||(start.kind!=='date'&&start.kind!=='floating'))return null;
  const next=start.kind==='date'?{kind:'date' as const,date:tomorrow}:{kind:'floating' as const,dateTime:tomorrow+start.dateTime.slice(10)};
  if(next.kind==='floating'&&timedInstant(next)===null)return null;
  return {type:'task.schedule',id,baseRevision:revision,start:next,deadline,durationMinutes};
 }
 return {needsAction,command};
}
export function reviewActionCandidate(row:ReviewSummaryTask,today:string,zone:string){
 return reviewActions(today,dayProjector(zone)).needsAction(row);
}
export function reviewAction(row:TaskRow,today:string,zone:string):ScheduleCommand|null{
 return reviewActions(today,dayProjector(zone)).command(row);
}
export function reviewAccumulator(period:ReviewRange,previous:ReviewRange,today:string,timeZone:string){
 validateReviewQuery(period,previous,today,timeZone);
 const day=dayProjector(timeZone),tasks:ReviewTaskFact[]=[],sessions:FocusFact[]=[],habits=new Map<string,HabitFact>(),lists:{id:string;name:string}[]=[],ranges:BusyRange[]=[],commands:ScheduleCommand[]=[];
 const deadlines=new Map<string,boolean>(),habitRows=new Map<string,HabitRow>(),firstObserved=new Map<string,string>();
 let count=0,bytes=0,unresolved=0;
 const take=(cost=0)=>{count++;bytes+=cost;if(count>MAX_FACTS||bytes>MAX_BYTES)throw Error('回顾数据超出本机安全查询上限，请缩小工作空间规模；未生成不完整报告')};
 const actions=reviewActions(today,day);
 return {
  needsAction:actions.needsAction,
  task(row:ReviewSummaryTask){
   if(row.status==='deleted')return;
   take(row.title.length*4+150);
   tasks.push(statisticsTaskDetail(row,day(row.start)));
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
  },
  action(row:TaskRow){const command=actions.command(row);if(command)commands.push(command)},
  focusFact(fact:StatisticsFocus){take(150);sessions.push(fact)},
  list(row:ListRow){take(row.name.length*4+80);lists.push({id:row.id,name:row.name})},
  habit(row:HabitRow){take(row.name.length*4+80);habits.set(row.id,{id:row.id,name:row.name,days:[],target:row.target});if(habitRows.size<30){take(JSON.stringify([row.rhythm??null,row.lifecycle??null]).length*4);habitRows.set(row.id,row)}},
  checkin(row:StatisticsCheckin){take(20);const h=habits.get(row.habitId);if(!h)throw Error('checkin without habit');if(row.day>period.until)return;if(habitRows.has(row.habitId)){const first=firstObserved.get(row.habitId);if(!first||row.day<first)firstObserved.set(row.habitId,row.day)}if(row.amount>=(row.targetAtRecord??h.target))h.days.push(row.day)},
  calendar(row:CalendarRow){
   if(row.archived||row.start.kind==='date')return;
   take(80);const start=timedInstant(row.start),end=timedInstant(row.end);
   if(start===null||end===null||end<=start){unresolved++;return}
   ranges.push({id:'calendar:'+row.id,start,end});
  },
  result(viewVersion:Cursor){
   // Only known active scheduled days are eligible for the correlation.
   // Without a rhythm, use active days since the first observed checkin
   // (including a below-target record); never infer an unknown start date.
   const windowStart=shiftDay(period.until,-89);
   for(const [id,row] of habitRows){
    const h=habits.get(id)!;
    const first=row.rhythm?.[0]?.from??firstObserved.get(id);
    const sampleDays:string[]=[];
    if(first)for(let d=first>windowStart?first:windowStart;d<=period.until;d=shiftDay(d,1)){
     const rhythm=habitRhythmAt(row,d);
     if(habitStatus(row,d)==='active'&&(!row.rhythm?.length||rhythm?.days.includes(civilWeekday(d))))sampleDays.push(d);
    }
    h.sampleDays=sampleDays;
   }
   const data={tasks,sessions,habits:[...habits.values()],lists,calendarEvents:[],reviewEvidence:'v3' as const};
   const conflictIds=conflictsOf(ranges);
   const report=buildReview(data,period,conflictIds),prior=buildReview(data,previous,conflictIds);
   // Recorded targets are immutable; legacy checkins without a snapshot
   // use the habit baseline, not the currently effective dated target.
   const notes=['习惯达标日按首次记录目标统计；缺少快照的旧记录按习惯基线目标估算，不补造历史版本。','计划时长采用当前任务的预计时长与计划开始日期，不代表历史计划快照；时间冲突含独立补充时间块。','时长偏差仅纳入任务完成时刻前已结束的绑定专注；跨完成时刻的记录不分摊。习惯关联仅使用已知活动计划日，无周期则从首次观察到的打卡起算。'];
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
