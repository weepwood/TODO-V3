import {localDate,uniqueWallInstant} from '../wall-time.ts';
import {habitCanRecord,habitRest,habitRecordTarget} from './contracts.ts';
import type {HabitRow,CheckinRow} from './contracts.ts';
import type {ReminderRow,TaskRow,ReminderWhen} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {canonical} from './contracts.ts';
export const REMINDER_WINDOW=24*60*60*1000;
// Date-only has no notification time. Floating time follows the current
// device wall clock; nonexistent DST minutes are not silently normalized.
export function reminderInstant(value:TemporalValue):number|null{
 if(value.kind==='date')return null;
 if(value.kind==='instant'||value.kind==='zoned')return Date.parse(value.timestamp);
 const [y,m,d,h,min]=value.dateTime.split(/[-T:]/).map(Number),at=new Date(y,m-1,d,h,min,0,0);
 return at.getFullYear()===y&&at.getMonth()===m-1&&at.getDate()===d&&at.getHours()===h&&at.getMinutes()===min?at.getTime():null;
}
export function resolveReminder(when:ReminderWhen,task:TaskRow):number|null{
 if(when.kind!=='relative')return reminderInstant(when);
 const anchor=task[when.anchor];if(!anchor||anchor.kind==='date')return null;
 const at=anchor.kind==='floating'?uniqueWallInstant(anchor.dateTime.slice(0,10),anchor.dateTime.slice(11)):Date.parse(anchor.timestamp);
 return at===null||!Number.isFinite(at)?null:at-when.beforeMinutes*60000;
}
export function dueReminder(row:ReminderRow,task:TaskRow,now:number){
 const at=resolveReminder(row.when,task);
 return row.enabled&&task.status==='pending'&&at!==null&&at<=now&&at>=now-REMINDER_WINDOW;
}
// Relative delivery is deduplicated by rule and resolved instant. An unrelated
// task edit never creates another notification, and stale candidates fail closed.
export function reminderIdentity(row:ReminderRow,task?:TaskRow){
 if(row.when.kind!=='relative')return canonical([row.id,row.when]);
 const at=task?resolveReminder(row.when,task):null;
 return canonical([row.id,row.when,at]);
}

// Daily reminder follows device civil date, not the UTC date. Once per habit
// per local day even if time is edited; no catch-up for yesterday.
export function dueHabitReminder(h:HabitRow,checkin:CheckinRow|null,now:number){
 const day=localDate(new Date(now));
 if(!h.reminderTime||!habitCanRecord(h,day)||habitRest(h,day)||(checkin?.amount??0)>=habitRecordTarget(h,day,checkin))return null;
 const at=uniqueWallInstant(day,h.reminderTime);
 return at!==null&&at<=now?{habit:h,day,identity:canonical([h.id,'habit',day])}:null;
}

// One notification on the local follow-up day; overdue holds remain visible
// in the Today action queue, not repeated daily as notifications.
export function dueFollowup(task:TaskRow,now:number){
 const day=localDate(new Date(now)),hold=task.executionHold;
 if(task.status!=='pending'||hold?.kind!=='waiting'||hold.date!==day)return null;
 const at=uniqueWallInstant(day,'09:00');
 return at!==null&&at<=now?{task,day,identity:canonical([task.id,'followup',day])}:null;
}
export type DeliveryRecord={kind:'task'|'habit'|'followup';id:string;title:string;identity:string;submittedAt:string};
