import type {UiPreferences} from './ui-preferences.ts';
import type {EntityId,Priority,TaskInitial,Command,LeafCommand} from '../../../core/v3/contracts.ts';
import {uuid,pointsValue,transactionCommand} from '../../../core/v3/contracts.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import {shiftDay,uniqueWallInstant} from '../../../core/v3/planning.ts';
export const TASK_DEFAULTS_KEY='todo-v3-task-defaults-v1';
export type CaptureDefaults={duration:number;priority:Priority;points:number;date:'none'|'today'|'tomorrow';sectionId?:EntityId;reminderTime?:string};
export function normalizeCaptureDefaults(value:unknown):CaptureDefaults{
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 return {duration:typeof v.duration==='number'&&Number.isInteger(v.duration)&&v.duration>=1&&v.duration<=1440?v.duration:30,priority:v.priority===1||v.priority===2||v.priority===3?v.priority:0,points:pointsValue(v.points)?v.points:0,date:v.date==='today'||v.date==='tomorrow'?v.date:'none',...(typeof v.sectionId==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.sectionId)?{sectionId:uuid(v.sectionId,'entity')}:{}),...(typeof v.reminderTime==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v.reminderTime)?{reminderTime:v.reminderTime}:{})};
}
export function readCaptureDefaults(storage:UiPreferences):Record<string,CaptureDefaults>{
 const rows:Record<string,CaptureDefaults>=Object.create(null);
 try{const v=JSON.parse(storage.getItem(TASK_DEFAULTS_KEY)??'{}');if(!v||typeof v!=='object'||Array.isArray(v))return rows;for(const [key,value] of Object.entries(v).slice(0,10000)){try{uuid(key,'entity');rows[key]=normalizeCaptureDefaults(value)}catch{}}}catch{}
 return rows;
}
export function saveCaptureDefaults(storage:UiPreferences,listId:EntityId,value:unknown){
 uuid(listId,'entity');const rows=readCaptureDefaults(storage);if(value===null)delete rows[listId];else{if(!rows[listId]&&Object.keys(rows).length>=10000)throw Error('清单默认设置超过10000项');rows[listId]=normalizeCaptureDefaults(value)}storage.setItem(TASK_DEFAULTS_KEY,JSON.stringify(rows));return rows;
}
export function captureDefaultFields(storage:UiPreferences,listId:EntityId,today:string):{priority:Priority;initial?:TaskInitial}{
 const v=readCaptureDefaults(storage)[listId];if(!v)return {priority:0};
 if(!civilDay(today))throw Error('无效录入日期');const date=v.date==='none'?null:v.date==='today'?today:shiftDay(today,1);
 if(date!==null&&!civilDay(date))throw Error('默认日期超出支持范围');
 return {priority:v.priority,initial:{durationMinutes:v.duration,points:v.points,startDate:date,...(v.sectionId?{sectionId:v.sectionId}:{})}};
}

export function captureTaskCommand(storage:UiPreferences,listId:EntityId,today:string,id:EntityId,title:string,newId:()=>EntityId,now=Date.now()):Command{
 const task:LeafCommand={type:'task.create',id,listId,title,notes:'',...captureDefaultFields(storage,listId,today)};
 const pref=readCaptureDefaults(storage)[listId],date=task.initial?.startDate,time=pref?.reminderTime;
 if(!date||!time)return task;
 const stamp=uniqueWallInstant(date,time);
 // Ambiguous/nonexistent or already past reminders are not silently guessed.
 if(stamp===null||stamp<=now)return task;
 return transactionCommand([task,{type:'reminder.create',id:newId(),taskId:id,when:{kind:'instant',timestamp:new Date(stamp).toISOString()}}]);
}
