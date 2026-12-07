import {focusActiveMs} from './contracts.ts';
import type {TaskRow,FocusRow,HabitRow,CheckinRow,ListRow,Cursor} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector,shiftDay} from './planning.ts';
export function statisticsAccumulator(today:string,zone:string){
 if(!civilDay(today)||zone!==Intl.DateTimeFormat().resolvedOptions().timeZone)throw Error('invalid statistics query');
 const day=dayProjector(zone),from=shiftDay(today,-363),forecastFrom=shiftDay(today,-179),eligible=new Set<string>(),tasks:{id:string;title:string;listId:string;status:'pending'|'completed';deletedAt:null;completedAt:string|null;date:string;duration:number;points:number}[]=[],sessions:{id:string;taskId:string|null;startedAt:string;endedAt:string;seconds:number;mode:'stopwatch'|'focus'}[]=[],lists:{id:string;name:string}[]=[],habits=new Map<string,{id:string;name:string;days:string[];target:number}>();
 const forecastSessions:typeof sessions=[];
 let count=0,bytes=0;
 const take=(size:number)=>{if(++count>100000||(bytes+=size)>24*1024*1024)throw Error('统计超过本机安全读取上限，未生成不完整图表')};
 return {
  task(r:TaskRow){if(r.status==='deleted')return;const completed=r.completedAt?day({kind:'instant',timestamp:r.completedAt}):null;if(r.status==='completed'&&completed&&completed>=forecastFrom&&completed<=today)eligible.add(r.id);take(r.title.length*4+200);tasks.push({id:r.id,title:r.title,listId:r.listId,status:r.status,deletedAt:null,completedAt:r.completedAt,date:day(r.start)??'',duration:r.durationMinutes,points:r.points})},
  focus(r:FocusRow){
   if(r.cycle?.phase==='break'||r.status!=='finished'||!r.endedAt)return;
   const d=day({kind:'instant',timestamp:r.startedAt})!,recent=d>=from&&d<=today,forecast=r.taskId!==null&&eligible.has(r.taskId);
   if(!recent&&!forecast)return;
   take(224);const fact={id:r.id,taskId:r.taskId,startedAt:r.startedAt,endedAt:r.endedAt,seconds:focusActiveMs(r)/1000,mode:r.targetMinutes?'focus' as const:'stopwatch' as const};
   if(recent)sessions.push(fact);if(forecast)forecastSessions.push(fact);
  },
  list(r:ListRow){take(r.name.length*4+80);lists.push({id:r.id,name:r.name})},
  habit(r:HabitRow){take(r.name.length*4+80);habits.set(r.id,{id:r.id,name:r.name,days:[],target:r.target})},
  checkin(r:CheckinRow){if(r.day<from||r.day>today)return;take(24);const h=habits.get(r.habitId);if(!h)throw Error('checkin without habit');if(r.amount>=(r.targetAtRecord??h.target))h.days.push(r.day)},
  result(viewVersion:Cursor,balance:number){return {viewVersion,today,zone,balance,data:{tasks,sessions,forecastSessions,lists,habits:[...habits.values()]}}}
 };
}
