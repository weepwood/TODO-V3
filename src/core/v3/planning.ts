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
// Keep one formatter for an explicit zone, never a date or the device's
// current zone. A reader keeps its own function if another zone takes over.
let projection:{zone:string;day:ReturnType<typeof dayProjector>}|undefined;
export function sharedDayProjector(zone:string){
 if(!projection||projection.zone!==zone)projection={zone,day:dayProjector(zone)};
 return projection.day;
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
// A projection is local to a single query or render. Keep the display
// calendar and local wall-time resolution together. Never cache across
// workspaces or reuse the local-zone decision when committing a gesture.
export function planningProjection(zone:string){
 const day=dayProjector(zone);
 let local:boolean|undefined;
 const isLocal=()=>zone===Intl.DateTimeFormat().resolvedOptions().timeZone;
 // A workspace query may span several asynchronous reads. Check once at
 // publication if any row actually needed a local time conversion.
 function assertZone(){
  if(local!==undefined&&local!==isLocal())throw Error('本机时区已变化，请重新读取规划');
 }
 function wall(dateTime:string){
  local??=isLocal();
  return local?uniqueWallInstant(dateTime.slice(0,10),dateTime.slice(11)):null;
 }
 function timestamp(value:TemporalValue){
  if(value.kind==='date')return null;
  return value.kind==='floating'?wall(value.dateTime):Date.parse(value.timestamp);
 }
 // An ambiguous or nonexistent local time stays a civil date marker.
 // Endpoints are exclusive, even across a change of UTC offset.
 function blockSpan(start:TemporalValue,minutes:number,from=day(start)!){
  const at=timestamp(start);
  if(at===null)return {from,to:from};
  const end=new Date(at+minutes*60000-1);
  return {from,to:day({kind:'instant',timestamp:end.toISOString()})!};
 }
 function planSegments(row:TaskRow){
  return (row.plan?.segments??[]).map(s=>({...s,...blockSpan({kind:'floating',dateTime:s.dateTime},s.minutes)}));
 }
 return {day,wall,timestamp,blockSpan,planSegments,assertZone};
}

export function blockSpan(start:TemporalValue,minutes:number,zone:string){
 return planningProjection(zone).blockSpan(start,minutes);
}
export function planSegments(row:TaskRow,zone:string){
 if(!row.plan?.segments.length)return [];
 return planningProjection(zone).planSegments(row);
}

export function planningMatcher(q:PlanningQuery){
 const days=planningDays(q),from=days[0],to=days.at(-1)!;
 const {day,blockSpan,assertZone}=planningProjection(q.timeZone);
 const {mode,listId}=q;
 const inRange=(d:string|null)=>d!==null&&d>=from&&d<=to;
 const overlap=(a:string,b:string)=>a<=to&&b>=from;
 return {
  assertZone,
  task:(r:TaskRow)=>{
   if(r.status==='deleted'||listId!==null&&r.listId!==listId)return false;
   if(mode==='board')return true;
   if(mode==='matrix')return r.status==='pending';
   if((mode==='month'||mode==='week')&&r.status==='pending'&&r.taskPeriod&&overlap(r.taskPeriod.start,r.taskPeriod.end))return true;
   const s=taskSpan(r,day);
   if(inRange(s.start)||inRange(s.deadline)||s.span!==null&&overlap(s.span.from,s.span.to))return true;
   if(r.status!=='pending')return false;
   if(r.start&&r.start.kind!=='date'&&s.start!==null&&s.start<from){
    if(blockSpan(r.start,r.plan?.minutes??r.durationMinutes,s.start).to>=from)return true;
   }
   return (r.plan?.segments??[]).some(segment=>{
    const start=segment.dateTime.slice(0,10);
    return start<=to&&blockSpan({kind:'floating',dateTime:segment.dateTime},segment.minutes,start).to>=from;
   });
  },
  event:(r:CalendarRow)=>{
   if(r.archived||mode==='board'||mode==='matrix')return false;
   const span=calendarSpan(r,day);
   return overlap(span.from,span.to);
  }
 };
}
