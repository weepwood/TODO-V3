import {canonical,type Command,type EntityId,type ReminderRow,type ReminderWhen,type TaskRow} from '../../../core/v3/contracts.ts';
import {dayKey,shiftDay} from '../../../core/civil-date.ts';
import {resolveReminder} from '../../../core/v3/reminder-delivery.ts';
import {civilDateTime} from '../../../core/v3/temporal.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {reminderMinutes,suggestedRule} from '../../tasks/v3/reminder-rules.ts';

export type Schedule=Awaited<ReturnType<V3Application['taskSchedule']>>;
export type ReminderChange=Extract<Command,{type:'reminder.create'|'reminder.edit'}>;
export type ReminderDraft={mode:'fixed'|'start'|'deadline';date:string;time:string;minutes:string};

export function reminderDraft(task:TaskRow,row?:ReminderRow,now=new Date()):ReminderDraft{
 const today=dayKey(now),atNine=now.getHours()<9?today:shiftDay(today,1);
 const start=task.start;
 const defaultDay=start?.kind==='date'&&start.date>=atNine?start.date:atNine;
 const fixed=row?.when.kind==='floating'?row.when.dateTime:
  start?.kind==='floating'&&(resolveReminder(start,task)??0)>now.getTime()?start.dateTime:defaultDay+'T09:00';
 const relative=row?row.when.kind==='relative'?row.when:null:suggestedRule(task,now.getTime());
 return {mode:relative?.anchor??'fixed',minutes:String(relative?.beforeMinutes??15),date:fixed.slice(0,10),time:fixed.slice(11)};
}

export function draftReminder(draft:ReminderDraft,task:TaskRow):{when:ReminderWhen|null;error?:string}{
 if(draft.mode==='fixed'){
  const dateTime=draft.date+'T'+draft.time;
  if(!civilDateTime(dateTime))return {when:null,error:'请填写有效的日期和时间。'};
  const when={kind:'floating' as const,dateTime};
  if(resolveReminder(when,task)===null)return {when:null,error:'这个本地时刻不存在或对应两个时间，请换个时间。'};
  return {when};
 }
 const beforeMinutes=reminderMinutes(draft.minutes);
 return beforeMinutes===null?{when:null,error:'请输入 0 到 10080 之间的整数分钟。'}:
  {when:{kind:'relative',anchor:draft.mode,beforeMinutes}};
}

export function reminderPreview(when:ReminderWhen,task:TaskRow,now=Date.now()){
 const at=resolveReminder(when,task);
 if(at===null){
  if(when.kind==='relative'&&(!task[when.anchor]||task[when.anchor]?.kind==='date')){
   return '请为任务设置'+(when.anchor==='start'?'开始':'截止')+'时刻。此前只保存规则，不会提醒。';
  }
  return '本地时刻不存在或有歧义，暂不提醒。';
 }
 const date=new Date(at);
 return (at<=now?'时间已过 · ':'预计 ')+dayKey(date)+' '+[date.getHours(),date.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
}

export async function matchesReminder(app:V3Application,taskId:EntityId,change:ReminderChange){
 const row=await app.find(change.id);
 return row?.kind==='reminder'&&row.id===change.id&&row.taskId===taskId&&
  row.enabled===(change.type==='reminder.create'||change.enabled)&&canonical(row.when)===canonical(change.when);
}

export async function writeReminder(app:V3Application,taskId:EntityId,change:ReminderChange,version:Schedule['viewVersion']){
 try{await app.executeFromView(change,version);return true}
 catch(error){
  if(error instanceof Error&&error.message==='view-changed')return false;
  // A lost acknowledgement must never allocate a second reminder.
  if(await matchesReminder(app,taskId,change))return true;
  throw Error('reminder-unconfirmed');
 }
}
