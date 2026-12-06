import {focusActiveMs} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector} from './planning.ts';
import type {TaskRow,FocusRow} from './contracts.ts';
export type GoalProgress={month:string;monthlyCompleted:number;yearlyCompleted:number;monthlyFocus:number;yearlyFocus:number};
export type GoalProgressMap=Record<string,GoalProgress>;
export function goalProgressAccumulator(dates:readonly string[],timeZone:string){
 if(!Array.isArray(dates)||dates.length<1||dates.length>25||dates.some(d=>!civilDay(d))||new Set(dates).size!==dates.length||typeof timeZone!=='string'||timeZone.length>100)throw Error('invalid goal progress query');
 const day=dayProjector(timeZone);
 const buckets=dates.map(until=>({until,month:until.slice(0,7),year:until.slice(0,4),monthlyCompleted:0,yearlyCompleted:0,monthlyMilliseconds:0,yearlyMilliseconds:0}));
 const add=(timestamp:string,completed:number,milliseconds:number)=>{
  const d=day({kind:'instant',timestamp})!;
  for(const b of buckets){
   if(d>b.until||!d.startsWith(b.year+'-'))continue;
   b.yearlyCompleted+=completed;b.yearlyMilliseconds+=milliseconds;
   if(d.startsWith(b.month+'-')){b.monthlyCompleted+=completed;b.monthlyMilliseconds+=milliseconds}
   if(!Number.isSafeInteger(b.yearlyMilliseconds)||!Number.isSafeInteger(b.yearlyCompleted))throw Error('goal progress overflow');
  }
 };
 return {
  task(row:TaskRow){if(row.status==='completed'&&row.completedAt!==null)add(row.completedAt,1,0)},
  focus(row:FocusRow){if(row.cycle?.phase==='break')return;if(row.status==='finished'&&row.endedAt!==null)add(row.startedAt,0,focusActiveMs(row))},
  result():GoalProgressMap{return Object.fromEntries(buckets.map(b=>[b.until,{month:b.month,monthlyCompleted:b.monthlyCompleted,yearlyCompleted:b.yearlyCompleted,monthlyFocus:Math.round(b.monthlyMilliseconds/60000),yearlyFocus:Math.round(b.yearlyMilliseconds/60000)}]))}
 };
}
