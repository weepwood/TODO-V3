import {shiftDay} from '../../../core/civil-date.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import {temporalLabel} from './task-intents.ts';

// V3 compact task surfaces: civil dates and floating times retain their
// calendar meaning; instants and zoned times project into the workspace
// display zone. Cross-year dates are always explicit; within the same year
// yesterday/today/tomorrow are relative, other dates use MM-DD.
// Exact source information (including original named zone) remains in title.
export function compactDateLabel(day:string,today:string):string{
 if(day.slice(0,4)!==today.slice(0,4))return day;
 if(day===today)return '今天';
 if(day===shiftDay(today,-1))return '昨天';
 if(day===shiftDay(today,1))return '明天';
 return day.slice(5);
}
export function taskDateLabel(value:TemporalValue|null,today:string,zone:string){
 if(!value)return null;
 let day:string,time='';
 if(value.kind==='date')day=value.date;
 else if(value.kind==='floating'){day=value.dateTime.slice(0,10);time=value.dateTime.slice(11)}
 else{
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(value.timestamp));
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  day=p.year+'-'+p.month+'-'+p.day;time=p.hour+':'+p.minute;
 }
 return {day,label:compactDateLabel(day,today)+(time?' '+time:''),exact:temporalLabel(value)};
}
