import {uniqueWallInstant} from '../wall-time.ts';
import {exact,uuid} from './contracts.ts';
import type {CalendarRow,EntityId,TaskRow} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay,civilWeekday} from '../civil-date.ts';
import type {TemporalValue} from './temporal.ts';
export {shiftDay} from '../civil-date.ts';
export {uniqueWallInstant} from '../wall-time.ts';
export type PlanningMode='month'|'week'|'day'|'timeline'|'board'|'matrix';
export type PlanningQuery={mode:PlanningMode;day:string;timeZone:string;listId:EntityId|null};
export const planningModes=['month','week','day','timeline','board','matrix'] as const;
export function validatePlanningQuery(q:unknown):asserts q is PlanningQuery{
 if(!exact(q,['mode','day','timeZone','listId'])||!planningModes.includes(q.mode as PlanningMode)||!civilDay(q.day)||typeof q.timeZone!=='string'||q.timeZone.length>100)throw Error('invalid planning query');
 if(q.listId!==null)uuid(q.listId,'entity');
 dayProjector(q.timeZone);
}
export function dayProjector(timeZone:string){
 let fmt:Intl.DateTimeFormat;
 try{fmt=new Intl.DateTimeFormat('en-CA',{timeZone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'})}catch{throw Error('invalid query time zone')}
 return (v:TemporalValue|null):string|null=>{
  if(v===null)return null;
  if(v.kind==='date')return v.date;
  if(v.kind==='floating')return v.dateTime.slice(0,10);
  const p=Object.fromEntries(fmt.formatToParts(new Date(v.timestamp)).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day;
 };
}
export function planningDays(q:PlanningQuery):string[]{
 validatePlanningQuery(q);
 const first=q.mode==='month'?q.day.slice(0,7)+'-01':q.day;
 const monday=shiftDay(first,-((civilWeekday(first)+6)%7));
 const from=q.mode==='month'||q.mode==='week'?monday:q.day;
 const count=q.mode==='month'?42:q.mode==='week'?7:q.mode==='timeline'?14:1;
 const days=Array.from({length:count},(_,i)=>shiftDay(from,i));
 if(days.some(d=>!civilDay(d)))throw Error('planning range outside supported dates');
 return days;
}
export function matrixGroup(row:TaskRow,today:string,day:ReturnType<typeof dayProjector>){
 const due=day(row.deadline),urgent=due!==null&&due<=today,important=row.priority>=2;
 return important?(urgent?'important-urgent':'important-later'):(urgent?'other-urgent':'other-later');
}
export function taskSpan(row:TaskRow,day:ReturnType<typeof dayProjector>){
 const start=day(row.start),deadline=day(row.deadline);
 // A deadline alone is an endpoint, never an invented start. Inverted
 // endpoints are retained as two independent markers, not reversed bars.
 return {start,deadline,span:start!==null&&deadline!==null&&start<=deadline?{from:start,to:deadline}:null};
}
export function calendarSpan(row:CalendarRow,day:ReturnType<typeof dayProjector>){
 const from=day(row.start)!;
 // End is exclusive. For absolute/zoned values subtract a real millisecond,
 // for floating midnight subtract a civil day without DST arithmetic.
 const end=row.end;
 const to=end.kind==='date'?shiftDay(end.date,-1):end.kind==='floating'?(end.dateTime.endsWith('T00:00')?shiftDay(end.dateTime.slice(0,10),-1):end.dateTime.slice(0,10)):day({kind:'instant',timestamp:new Date(Date.parse(end.timestamp)-1).toISOString()})!;
 return {from,to};
}
 // Resolve floating intervals only in the actual display zone. Ambiguous
 // wall times remain date markers; they never become invented instants.
 export function blockSpan(start:TemporalValue,minutes:number,zone:string){
  const day=dayProjector(zone),from=day(start)!;
  if(start.kind==='date')return {from,to:from};
  const at=start.kind==='floating'?(zone===Intl.DateTimeFormat().resolvedOptions().timeZone?uniqueWallInstant(start.dateTime.slice(0,10),start.dateTime.slice(11)):null):Date.parse(start.timestamp);
  if(at===null)return {from,to:from};
  const end=new Date(at+minutes*60000-1);
  return {from,to:day({kind:'instant',timestamp:end.toISOString()})!};
 }
 export function planSegments(row:TaskRow,zone:string){
  return (row.plan?.segments??[]).map(s=>({...s,...blockSpan({kind:'floating',dateTime:s.dateTime},s.minutes,zone)}));
 }
export function planningMatcher(q:PlanningQuery){
 const days=planningDays(q),from=days[0],to=days.at(-1)!,day=dayProjector(q.timeZone);
 const inRange=(d:string|null)=>d!==null&&d>=from&&d<=to;
 const overlap=(a:string,b:string)=>a<=to&&b>=from;
 return {
  task:(r:TaskRow)=>{
   if(r.status==='deleted'||q.listId!==null&&r.listId!==q.listId)return false;
   if(q.mode==='board')return true;
   if(q.mode==='matrix')return r.status==='pending';
   if((q.mode==='month'||q.mode==='week')&&r.status==='pending'&&r.taskPeriod&&overlap(r.taskPeriod.start,r.taskPeriod.end))return true;
   const s=taskSpan(r,day);if(r.status==='pending'&&(r.start&&r.start.kind!=='date'&&(()=>{const x=blockSpan(r.start,r.plan?.minutes??r.durationMinutes,q.timeZone);return overlap(x.from,x.to)})()||planSegments(r,q.timeZone).some(x=>overlap(x.from,x.to))))return true;return inRange(s.start)||inRange(s.deadline)||s.span!==null&&overlap(s.span.from,s.span.to);
  },
  event:(r:CalendarRow)=>!r.archived&&!['board','matrix'].includes(q.mode)&&overlap(calendarSpan(r,day).from,calendarSpan(r,day).to)
 };
}
