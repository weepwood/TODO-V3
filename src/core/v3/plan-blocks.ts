import {canonical,validateTaskPlan,validateCommand} from './contracts.ts';
import type {TaskRow,TaskPlan,PlanSegment,Command,Cursor} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {civilDateTime} from './temporal.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import {daySegments} from '../productivity.js';
import {taskConflicts} from '../advanced.ts';
import {planBlockSnapshot} from '../plan-block.ts';
// Narrow rendering projection. Never persist a synthetic segment task.
export const currentPlan=(row:TaskRow):TaskPlan=>structuredClone(row.plan??{minutes:null,segments:[],locked:false});
export const resolvedWall=(dt:string)=>uniqueWallInstant(dt.slice(0,10),dt.slice(11))!==null;
export function blockProjection(rows:TaskRow[],date:string,zone:string){
 const local=zone===Intl.DateTimeFormat().resolvedOptions().timeZone;
 let omitted=0;
 const tasks=rows.filter(r=>r.status==='pending').map(r=>{
  const dt=r.start?.kind==='floating'?r.start.dateTime:'';
  const main=local&&!!dt&&(r.plan?.minutes??r.durationMinutes)<=1440&&resolvedWall(dt);
  if(r.start&&r.start.kind!=='date'&&!main)omitted++;
  const plan=currentPlan(r);
  const planSegments=plan.segments.filter(s=>{const valid=local&&resolvedWall(s.dateTime);if(!valid)omitted++;return valid}).map(s=>({id:s.id,date:s.dateTime.slice(0,10),time:s.dateTime.slice(11),minutes:s.minutes}));
  return {id:r.id,title:r.title,listId:r.listId,status:'pending' as const,deletedAt:null,date:main?dt.slice(0,10):'',time:main?dt.slice(11):'',duration:r.durationMinutes,planMinutes:plan.minutes,planSegments,planLocked:plan.locked};
 });
 return {tasks,segments:daySegments(tasks,date),conflicts:taskConflicts(tasks),omitted};
}
export type GestureSnapshot=NonNullable<ReturnType<typeof planBlockSnapshot>>&{fence?:string};
type GestureFields={date?:string;time?:string;planMinutes?:number;anchor?:number|null};
export function blockCommand(row:TaskRow,expected:GestureSnapshot,fields:GestureFields,version:Cursor):Command|null{
 if(expected.fence!==version+':'+row.revision||row.status!=='pending'||row.plan?.locked)throw Error('规划已变化或已锁定，请重新操作');
 const model=blockProjection([row],expected.date,Intl.DateTimeFormat().resolvedOptions().timeZone).tasks[0];
 const actual=planBlockSnapshot(model,expected.segmentId);
 const {fence,...prior}=expected;
 if(!actual||canonical(actual)!==canonical(prior))throw Error('时间块已变化');
 const dt=(fields.date??expected.date)+'T'+(fields.time??expected.time);
 if(!resolvedWall(dt))throw Error('当地时间不存在或不能唯一解析');
 const plan=currentPlan(row);
 if(expected.segmentId!==null){
  const segment=plan.segments.find(s=>s.id===expected.segmentId);
  if(!segment)throw Error('时间段已不存在');
  const next:PlanSegment={...segment,dateTime:dt,minutes:fields.planMinutes??segment.minutes};
  plan.segments=plan.segments.map(s=>s.id===next.id?next:s);
  validateTaskPlan(plan);
  return canonical(plan)===canonical(row.plan)?null:{type:'task.plan',id:row.id,baseRevision:row.revision,plan};
 }
 if(row.start?.kind!=='floating')throw Error('仅浮动时间块支持此操作');
 if(fields.planMinutes!==undefined){
  if(dt!==row.start.dateTime)throw Error('移动与调整时长须分别执行');
  if(fields.planMinutes===expected.duration)return null;
  plan.minutes=fields.planMinutes;validateTaskPlan(plan);return {type:'task.plan',id:row.id,baseRevision:row.revision,plan};
 }
 if(dt===row.start.dateTime)return null;
 return {type:'task.patch',id:row.id,baseRevision:row.revision,patch:{start:{kind:'floating',dateTime:dt}}};
}

// Explicit manual placement never overwrites a timed/absolute value or a
// locked block. The caller executes under the same agenda viewVersion.
export function agendaScheduleCommand(row:TaskRow,date:string,time:string,zone=Intl.DateTimeFormat().resolvedOptions().timeZone):Command|null{
 if(row.status!=='pending'||row.occurrence||row.plan?.locked||row.start&&row.start.kind!=='date')throw Error('任务已定时、已锁定或不可安排');
 if(!civilDay(date))throw Error('无效安排日期');
 const dt=date+'T'+time;
 if(time&&(zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||!civilDateTime(dt)||!resolvedWall(dt)))throw Error('当地时间不存在或不能唯一解析');
 const start=time?{kind:'floating' as const,dateTime:dt}:{kind:'date' as const,date};
 if(canonical(row.start)===canonical(start))return null;
 const command:Command={type:'task.patch',id:row.id,baseRevision:row.revision,patch:{start}};
 validateCommand(command);return command;
}
