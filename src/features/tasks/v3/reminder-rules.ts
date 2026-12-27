import type {RelativeReminder,ReminderWhen,TaskRow} from '../../../core/v3/contracts.ts';
import {resolveReminder} from '../../../core/v3/reminder-delivery.ts';
import {temporalLabel} from './task-intents.ts';

export function reminderMinutes(text:string):number|null{
 if(!/^\d+$/.test(text))return null;
 const n=Number(text);
 return Number.isInteger(n)&&n<=10080?n:null;
}
export const reminderLabel=(when:ReminderWhen)=>when.kind==='relative'?(when.anchor==='start'?'计划开始':'截止时间')+(when.beforeMinutes?'前 '+when.beforeMinutes+' 分钟':'准时'):temporalLabel(when);
// Use the same wall-clock resolver as delivery. Date-only or ambiguous times
// never produce a shortcut, and an imminent start falls back to on-time.
export function suggestedRule(task:TaskRow,now:number):RelativeReminder|null{
 for(const anchor of ['start','deadline'] as const){
  const at=resolveReminder({kind:'relative',anchor,beforeMinutes:0},task);
  if(at!==null&&at>now)return {kind:'relative',anchor,beforeMinutes:at-now>15*60000?15:0};
 }
 return null;
}
export function ruleDescription(when:ReminderWhen){
 if(when.kind!=='relative')return temporalLabel(when)+' 提醒';
 const label=when.anchor==='start'?'开始':'截止';
 return label+(when.beforeMinutes?'前 '+when.beforeMinutes+' 分钟':'时')+'提醒';
}
