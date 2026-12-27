import {focusActiveMs} from './contracts.ts';
import type {TaskRow,FocusRow,HabitRow,CheckinRow,ListRow,Cursor} from './contracts.ts';
import {habitTrendAccumulator} from './habit-statistics.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector,shiftDay} from './planning.ts';
export type StatisticsTask=Pick<TaskRow,'id'|'title'|'listId'|'status'|'completedAt'|'start'|'durationMinutes'|'points'>;
export function statisticsTaskDetail(row:StatisticsTask,date:string|null){
 const {id,title,listId,status,completedAt,durationMinutes,points}=row;
 if(status==='deleted')throw Error('deleted statistics task');
 return {id,title,listId,status,deletedAt:null,completedAt,date:date??'',duration:durationMinutes,points};
}
export type StatisticsCheckin=Pick<CheckinRow,'habitId'|'day'|'amount'|'targetAtRecord'>;
export type StatisticsFocus={id:FocusRow['id'];taskId:FocusRow['taskId'];startedAt:string;endedAt:string;seconds:number;mode:'stopwatch'|'focus'};
export function statisticsFocus(r:FocusRow):StatisticsFocus|null{
 if(r.cycle?.phase==='break'||r.status!=='finished'||!r.endedAt)return null;
 return {id:r.id,taskId:r.taskId,startedAt:r.startedAt,endedAt:r.endedAt,seconds:focusActiveMs(r)/1000,mode:r.targetMinutes?'focus':'stopwatch'};
}
export function statisticsAccumulator(today:string,zone:string){
 if(!civilDay(today)||zone!==Intl.DateTimeFormat().resolvedOptions().timeZone)throw Error('invalid statistics query');
 const day=dayProjector(zone),from=shiftDay(today,-363),forecastFrom=shiftDay(today,-179),eligible=new Set<string>(),tasks:ReturnType<typeof statisticsTaskDetail>[]=[],sessions:StatisticsFocus[]=[],lists:{id:string;name:string}[]=[],habits=new Map<string,{id:string;name:string;days:string[];target:number}>();
 const forecastSessions:typeof sessions=[],habitTrend=habitTrendAccumulator(today);
 let count=0,bytes=0;
 const take=(size:number)=>{if(++count>100000||(bytes+=size)>24*1024*1024)throw Error('统计超过本机安全读取上限，未生成不完整图表')};
 const focusFact=(fact:StatisticsFocus)=>{
  const d=day({kind:'instant',timestamp:fact.startedAt})!,recent=d>=from&&d<=today,forecast=fact.taskId!==null&&eligible.has(fact.taskId);
  if(!recent&&!forecast)return;
  take(224);if(recent)sessions.push(fact);if(forecast)forecastSessions.push(fact);
 };
 return {
  task(r:StatisticsTask){
   if(r.status==='deleted')return;
   const completed=r.completedAt?day({kind:'instant',timestamp:r.completedAt}):null;
   if(r.status==='completed'&&completed&&completed>=forecastFrom&&completed<=today)eligible.add(r.id);
   take(r.title.length*4+200);
   tasks.push(statisticsTaskDetail(r,day(r.start)));
  },
  focus(r:FocusRow){const fact=statisticsFocus(r);if(fact)focusFact(fact)},
  focusFact,
  list(r:ListRow){take(r.name.length*4+80);lists.push({id:r.id,name:r.name})},
  habit(r:HabitRow){take(r.name.length*4+80);habits.set(r.id,{id:r.id,name:r.name,days:[],target:r.target});habitTrend.habit(r)},
  checkin(r:StatisticsCheckin){if(r.day<from||r.day>today)return;take(24);const h=habits.get(r.habitId);if(!h)throw Error('checkin without habit');if(r.amount>=(r.targetAtRecord??h.target)){h.days.push(r.day);habitTrend.achieved(r.habitId,r.day)}},
  result(viewVersion:Cursor,balance:number){return {viewVersion,today,zone,balance,data:{tasks,sessions,forecastSessions,lists,habits:[...habits.values()],habitTrend:habitTrend.result()}}}
 };
}
