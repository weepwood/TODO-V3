import type {SchedulingFields,ScheduledTask,RecurrenceFacts} from './task-scheduling.types.ts';
import {validRelativeReminders} from './relative-reminders.ts';
import {COMPLEX_MONTHLY,validMonthlyRule,monthlyRuleLabel} from './monthly-recurrence.ts';
import {validDate,validTime} from './civil-date.ts';
const keys=['date','time','anchor','reminderAt','extraReminders','relativeReminders','repeat','monthlyRule','seriesStart','interval','weekdays','repeatUntil','repeatCount','miss','reset'] as const;
const rules=['repeat','monthlyRule','seriesStart','interval','weekdays','repeatUntil','repeatCount','miss','reset'] as const;
export const yearlyRepeat=(t:Pick<RecurrenceFacts,'repeat'|'interval'>):boolean=>t.repeat==='monthly'&&t.interval>=12&&t.interval%12===0;
export const repeatLabel=(t:Pick<RecurrenceFacts,'repeat'|'interval'|'monthlyRule'>):string=>t.repeat===COMPLEX_MONTHLY?monthlyRuleLabel(t.monthlyRule):yearlyRepeat(t)?'每年':({none:'不重复',daily:'每天',weekly:'每周',monthly:'每月',weekdays:'指定星期',workdays:'工作日',completion:'完成后按天'}[t.repeat]||'不重复');
const snapshotKeys=[...keys,'deadline','duration','planMinutes'] as const;
export type ScheduleSnapshot=Pick<SchedulingFields,typeof snapshotKeys[number]>;
export function scheduleSnapshot(t:SchedulingFields):ScheduleSnapshot{
 // Preserve original insertion order and present undefined fields for comparisons.
 return {date:t.date,time:t.time,anchor:t.anchor,reminderAt:t.reminderAt,extraReminders:t.extraReminders,
 relativeReminders:t.relativeReminders,repeat:t.repeat,monthlyRule:t.monthlyRule,seriesStart:t.seriesStart,
 interval:t.interval,weekdays:t.weekdays,repeatUntil:t.repeatUntil,repeatCount:t.repeatCount,miss:t.miss,
 reset:t.reset,deadline:t.deadline,duration:t.duration,planMinutes:t.planMinutes};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const validStamp=(s:unknown):s is string=>typeof s==='string'&&s.length===16&&s[10]==='T'&&validDate(s.slice(0,10))&&validTime(s.slice(11));
export {reminderBefore} from './civil-reminder.ts';
export type ScheduleChangeResult={error:string;fields?:never}|{error?:never;fields:Partial<ScheduleSnapshot>};
export function scheduleChanges(original:ScheduledTask,current:ScheduledTask|null|undefined,draft:ScheduleSnapshot,{locked=false,preserveDraftAnchor=false}={}):ScheduleChangeResult{
 if(!current||current.deletedAt||current.status!=='pending'||!same(scheduleSnapshot(original),scheduleSnapshot(current)))return {error:'任务安排已变化，请关闭后重新打开。'};
 const next={...draft};
 if(next.date&&!validDate(next.date)||next.time&&!validTime(next.time))return {error:'日期或时间无效。'};
 if(next.repeat===COMPLEX_MONTHLY?!validMonthlyRule(next.monthlyRule):next.monthlyRule!=null)return {error:'复杂月度规则无效。'};
 if(next.repeat!=='none'&&!next.date)return {error:'重复任务必须设置日期。'};
 if(original.repeat!=='none'&&!next.date)return {error:'已有重复任务不能直接清除日期，请先处理重复规则。'};
 if((locked||original.seriesHold)&&rules.some(k=>!same(next[k],original[k])))return {error:'系列暂停或存在冲突，不能修改重复规则。'};
 if(next.repeatUntil&&next.repeat!=='none'&&next.repeatUntil<next.date)return {error:'重复截止日期不能早于计划日期。'};
 if(!validRelativeReminders(next.relativeReminders))return {error:'相对提醒规则无效。'};
 if(next.reminderAt&&!validStamp(next.reminderAt)||!Array.isArray(next.extraReminders)||next.extraReminders.length>20||next.extraReminders.some(r=>!validStamp(r.at)))return {error:'提醒日期或时间无效。'};
 if(next.date!==original.date&&!preserveDraftAnchor)next.anchor=next.date?Number(next.date.slice(-2)):null;
 if(next.anchor!==null&&(!Number.isInteger(next.anchor)||next.anchor<1||next.anchor>31))return {error:'重复日期锚点无效。'};
 if(next.anchor!==original.anchor&&next.date===original.date&&(locked||original.seriesHold||original.planLocked))return {error:'锁定任务不能修改重复日期锚点。'};
 if(original.repeat==='none'&&next.repeat!=='none')next.seriesStart=next.date;
 const fields:Partial<ScheduleSnapshot>={};
 const copy=<K extends typeof keys[number]>(k:K)=>{if(!same(next[k],original[k]))fields[k]=next[k]};
 for(const k of keys)copy(k);
 return {fields};
}
