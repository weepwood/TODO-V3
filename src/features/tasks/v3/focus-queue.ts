import {exact,uuid,focusActiveMs,transactionCommand} from '../../../core/v3/contracts.ts';
import type {Command,EntityId,FocusRow,Revision,FocusCycleConfig} from '../../../core/v3/contracts.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import type {UiPreferences} from './ui-preferences.ts';
export const FOCUS_QUEUE_KEY='todo-v3-focus-queue-v1';
export type Queue={date:string;items:{id:EntityId;skipped:boolean}[]};
export function readQueue(storage:UiPreferences,today:string):Queue{
 return parseQueue(storage.getItem(FOCUS_QUEUE_KEY),today);
}
export function parseQueue(raw:string|null,today:string):Queue{
 if(raw===null)return {date:today,items:[]};
 const q:unknown=JSON.parse(raw);
 if(!exact(q,['date','items'])||!civilDay(q.date)||q.date>today||!Array.isArray(q.items)||q.items.length>100)throw Error('专注队列配置损坏，保留原配置');
 const items=q.items.map(i=>{if(!exact(i,['id','skipped'])||typeof i.skipped!=='boolean')throw Error('invalid queue item');return {id:uuid(i.id,'entity'),skipped:i.skipped}});
 if(new Set(items.map(i=>i.id)).size!==items.length)throw Error('duplicate queue item');
 return {date:q.date,items};
}
export function saveQueue(storage:UiPreferences,q:Queue){storage.setItem(FOCUS_QUEUE_KEY,JSON.stringify(q));return q}
export function moveQueue(q:Queue,id:EntityId,delta:-1|1):Queue{
 const i=q.items.findIndex(x=>x.id===id),to=i+delta;if(i<0||to<0||to>=q.items.length)return q;
 const items=[...q.items];items.splice(to,0,items.splice(i,1)[0]);return {...q,items};
}
type QueueFact={id:EntityId;status:'pending'|'completed'|'deleted'|'missing';budget:number;actual:number;actualMs:number;remaining?:number;blocked:boolean;held?:boolean;skipped:boolean;revision?:Revision|null;confirmed?:boolean};
// The display is rounded down to seconds; scheduling must use exact milliseconds.
export function queueRemainingMinutes(r:Pick<QueueFact,'budget'|'actualMs'|'remaining'>){
 return Math.max(0,Math.floor(Math.min(r.budget*1000-r.actualMs,(r.remaining??Infinity)*1000)/60000));
}
export function queueEligible(r:QueueFact){return r.status==='pending'&&!r.blocked&&!r.held&&!r.skipped&&queueRemainingMinutes(r)>=1}
export function queueStartCommand(r:QueueFact,running:FocusRow|null,device:string,minutes:number,id:EntityId,at:string):Command{
 if(!queueEligible(r)||!Number.isInteger(minutes)||minutes<1||minutes>180)throw Error('队列任务不可执行');
 const start={type:'focus.start' as const,id,taskId:r.id,startedAt:at,targetMinutes:Math.min(minutes,queueRemainingMinutes(r)),...(r.revision?{taskRevision:r.revision}:{})};
 if(!running)return start;
 const elapsed=focusActiveMs(running,Date.parse(at));
 if(running.ownerDeviceId!==device||running.taskId===r.id||running.cycle||elapsed<60000||elapsed>86400000)throw Error('当前专注不可原子切换，请先结束或接管');
 return transactionCommand([{type:'focus.finish',id:running.id,baseRevision:running.revision,endedAt:at},start]);
}

export function queueSessionRounds(items:QueueFact[],config:FocusCycleConfig,split=false){
 return items.filter(queueEligible).reduce((n,r)=>n+(split?Math.ceil(queueRemainingMinutes(r)/config.focusMinutes):1),0);
}
export function queueSessionPlan(items:QueueFact[],config:FocusCycleConfig,split=false){
 const selected=items.filter(queueEligible);
 if(selected.length<2||selected.length>20||selected.some(r=>!r.confirmed||!r.revision))throw Error('连续会话须包含2–20项已确认可执行任务');
 if(queueSessionRounds(items,config,split)>20)throw Error('会话超过20个专注阶段，请缩小队列或增大单轮时长');
 const members=selected.flatMap(r=>{
  const remaining=queueRemainingMinutes(r),count=split?Math.ceil(remaining/config.focusMinutes):1;
  return Array.from({length:count},(_,i)=>({taskId:r.id,revision:r.revision!,minutes:Math.min(config.focusMinutes,remaining-i*config.focusMinutes)}));
 });
 return {members,cycle:{...config,rounds:members.length},...(split?{split:true as const}:{})};
}
export function queueSessionCommand(items:QueueFact[],config:FocusCycleConfig,id:EntityId,at:string,split=false):Command{
 const {members,cycle}=queueSessionPlan(items,config,split);
 return {type:'focus.start',id,taskId:members[0].taskId,startedAt:at,targetMinutes:members[0].minutes,cycle,queuePlan:{sessionId:id,members,...(split?{split:true as const}:{})}};
}

export function recoveryQueueFacts<T extends Omit<QueueFact,'skipped'>&{remaining:number;reason:string|null}>(rows:T[]){
 return rows.filter(r=>!r.reason&&r.remaining>=60).map(r=>({...r,skipped:false}));
}
export function recoveryStartCommand(items:QueueFact[],config:FocusCycleConfig,id:EntityId,at:string,split:boolean):Command{
 if(items.length===1&&items[0].confirmed&&items[0].revision)return queueStartCommand(items[0],null,'',config.focusMinutes,id,at);
 return queueSessionCommand(items,config,id,at,split);
}
