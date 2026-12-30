import type {UiPreferences} from './ui-preferences.ts';
import type {EntityId,Priority,TaskInitial,Command,LeafCommand} from '../../../core/v3/contracts.ts';
import {uuid,pointsValue,transactionCommand,validateCommand,TRANSACTION_LIMIT,canonical} from '../../../core/v3/contracts.ts';
import type {TransactionMember} from '../../../core/v3/contracts.ts';
import {previewCapture,parseCaptureParts,type parseSingleCapture} from '../../../core/v3/capture.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import {shiftDay,uniqueWallInstant} from '../../../core/v3/planning.ts';
export const TASK_DEFAULTS_KEY='todo-v3-task-defaults-v1';
export type CaptureDefaults={duration:number;priority:Priority;points:number;date:'none'|'today'|'tomorrow';sectionId?:EntityId;reminderTime?:string};
export function normalizeCaptureDefaults(value:unknown):CaptureDefaults{
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 return {duration:typeof v.duration==='number'&&Number.isInteger(v.duration)&&v.duration>=1&&v.duration<=1440?v.duration:30,priority:v.priority===1||v.priority===2||v.priority===3?v.priority:0,points:pointsValue(v.points)?v.points:0,date:v.date==='today'||v.date==='tomorrow'?v.date:'none',...(typeof v.sectionId==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.sectionId)?{sectionId:uuid(v.sectionId,'entity')}:{}),...(typeof v.reminderTime==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v.reminderTime)?{reminderTime:v.reminderTime}:{})};
}
function storedDefaults(storage:UiPreferences):Record<string,unknown>{
 const raw=storage.getItem(TASK_DEFAULTS_KEY);
 if(raw===null)return {};
 let value:unknown;
 try{value=JSON.parse(raw)}catch{value=null}
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('清单默认属性损坏，未覆盖原设置');
 return value as Record<string,unknown>;
}
function normalizedDefaults(stored:Record<string,unknown>){
 const rows:Record<string,CaptureDefaults>=Object.create(null);
 for(const [key,value] of Object.entries(stored).slice(0,10000)){
  try{uuid(key,'entity');rows[key]=normalizeCaptureDefaults(value)}catch{}
 }
 return rows;
}
export function readCaptureDefaults(storage:UiPreferences):Record<string,CaptureDefaults>{
 try{return normalizedDefaults(storedDefaults(storage))}catch{return Object.create(null)}
}
export function saveCaptureDefaults(storage:UiPreferences,listId:EntityId,value:unknown,expected?:Record<string,CaptureDefaults>){
 uuid(listId,'entity');
 // Never write back the truncated, normalized view used by capture.
 const stored=storedDefaults(storage),count=Object.keys(stored).length;
 if(count>10000||count===10000&&value!==null&&!Object.hasOwn(stored,listId))throw Error('清单默认设置超过10000项');
 const rows=normalizedDefaults(stored);
 if(expected&&canonical(expected[listId]??null)!==canonical(rows[listId]??null))throw Error('默认属性已变化，请重新读取后核对');
 if(value===null){
  delete stored[listId];delete rows[listId];
 }else{
  const next=normalizeCaptureDefaults(value),old=stored[listId];
  // Clear optional fields explicitly while retaining unknown extension fields.
  stored[listId]={...(old&&typeof old==='object'&&!Array.isArray(old)?old:{}),...next,sectionId:next.sectionId,reminderTime:next.reminderTime};
  rows[listId]=next;
 }
 storage.setItem(TASK_DEFAULTS_KEY,JSON.stringify(stored));return rows;
}
export function captureDefaultFields(storage:UiPreferences,listId:EntityId,today:string):{priority:Priority;initial?:TaskInitial}{
 const v=readCaptureDefaults(storage)[listId];if(!v)return {priority:0};
 if(!civilDay(today))throw Error('无效录入日期');const date=v.date==='none'?null:v.date==='today'?today:shiftDay(today,1);
 if(date!==null&&!civilDay(date))throw Error('默认日期超出支持范围');
 return {priority:v.priority,initial:{durationMinutes:v.duration,points:v.points,startDate:date,...(v.sectionId?{sectionId:v.sectionId}:{})}};
}

export type CaptureContext={today?:boolean;startDate?:string|null;tagId?:EntityId;priority?:Priority};
// A calendar selection anchors untimed titles and bare clock times.
// Explicit or relative day words still use the actual day as their base.
function captureDay(today:string,context?:CaptureContext){
 const date=context?.startDate!==undefined?context.startDate:context?.today?today:undefined;
 if(date!==undefined&&date!==null&&!civilDay(date))throw Error('无效录入日期');
 return date;
}
export function captureTaskCommand(storage:UiPreferences,listId:EntityId,today:string,id:EntityId,title:string,newId:()=>EntityId,now=Date.now(),context?:CaptureContext):Command{
 const task:LeafCommand={type:'task.create',id,listId,title,notes:'',...captureDefaultFields(storage,listId,today)};
 const startDate=captureDay(today,context);
 if(startDate!==undefined||context?.tagId){
  task.initial={durationMinutes:30,points:0,startDate:null,...task.initial,...(startDate===undefined?{}:{startDate}),...(context?.tagId?{tagIds:[context.tagId]}:{})};
 }
 if(context?.priority!==undefined)task.priority=context.priority;
 const pref=readCaptureDefaults(storage)[listId],date=task.initial?.startDate,time=pref?.reminderTime;
 if(!date||!time)return task;
 const stamp=uniqueWallInstant(date,time);
 // Ambiguous/nonexistent or already past reminders are not silently guessed.
 if(stamp===null||stamp<=now)return task;
 return transactionCommand([task,{type:'reminder.create',id:newId(),taskId:id,when:{kind:'instant',timestamp:new Date(stamp).toISOString()}}]);
}

function resolveParsedCapture(storage:UiPreferences,listId:EntityId,today:string,p:ReturnType<typeof parseSingleCapture>,now:number,context?:CaptureContext){
 const defaults=readCaptureDefaults(storage)[listId],base=captureDefaultFields(storage,listId,today);
 const selected=captureDay(today,context);
 const day=p.date||(selected===undefined?base.initial?.startDate:selected)||null;
 const stamp=day&&defaults?.reminderTime?uniqueWallInstant(day,defaults.reminderTime):null;
 const initial:TaskInitial={durationMinutes:base.initial?.durationMinutes??30,points:p.points??base.initial?.points??0,startDate:p.time?null:day,...(base.initial?.sectionId?{sectionId:base.initial.sectionId}:{}),...(context?.tagId?{tagIds:[context.tagId]}:{}),...(day&&p.time?{start:{kind:'floating',dateTime:day+'T'+p.time}}:{})};
 const reminder=stamp!==null&&stamp>now?new Date(stamp).toISOString():null;
 return {initial,priority:p.priority||(context?.priority??base.priority),reminder};
}
export function singleCapturePreview(storage:UiPreferences,listId:EntityId,today:string,text:string,now=Date.now(),context?:CaptureContext){
 const {parsed,usesClockDay}=parseCaptureParts(text,today,captureDay(today,context)??today);
 if(!parsed.date&&!parsed.time&&!parsed.priority&&parsed.points===undefined)return null;
 const resolved=resolveParsedCapture(storage,listId,today,parsed,now,context);
 return {parsed,usesClockDay,...resolved,error:!parsed.title||parsed.title.length>1000?'识别后标题为空或超出长度，请修改或按原文创建':parsed.date&&!civilDay(parsed.date)?'识别日期超出范围，请修改或按原文创建':''};
}
export function singleCaptureCommand(listId:EntityId,id:EntityId,preview:NonNullable<ReturnType<typeof singleCapturePreview>>,newId:()=>EntityId):Command{
 if(preview.error)throw Error(preview.error);
 const task:LeafCommand={type:'task.create',id,listId,title:preview.parsed.title,notes:'',priority:preview.priority,initial:preview.initial};
 validateCommand(task);
 return preview.reminder?transactionCommand([task,{type:'reminder.create',id:newId(),taskId:id,when:{kind:'instant',timestamp:preview.reminder}}]):task;
}
export function parsedCapturePreview(storage:UiPreferences,listId:EntityId,today:string,text:string,now=Date.now()){
 const rows=previewCapture(text,today).map(row=>({...row,...resolveParsedCapture(storage,listId,today,row.parsed,now)}));
 const count=rows.reduce((n,r)=>n+1+Number(r.reminder!==null),0);
 if(count>TRANSACTION_LIMIT)throw Error('每批最多50条记录（含默认提醒），请减少任务数量');
 return rows;
}
export function parsedCaptureCommand(storage:UiPreferences,listId:EntityId,today:string,text:string,newId:()=>EntityId,now=Date.now()):Command{
 const rows=parsedCapturePreview(storage,listId,today,text,now);
 if(!rows.length||rows.some(r=>r.error))throw Error('存在无效任务标题');
 const members:TransactionMember[]=[];
 for(const r of rows){
  const id=newId();
  members.push({type:'task.create',id,listId,title:r.parsed.title,notes:'',priority:r.priority,initial:r.initial});
  if(r.reminder)members.push({type:'reminder.create',id:newId(),taskId:id,when:{kind:'instant',timestamp:r.reminder}});
 }
 if(members.length>1)return transactionCommand(members);validateCommand(members[0]);return members[0];
}

// One deterministic intent for both entry points. Placeholder IDs are used
// only for comparison; actual requests always allocate fresh identities.
const intentTask=uuid('00000000-0000-4000-8000-000000000001','entity'),intentReminder=uuid('00000000-0000-4000-8000-000000000002','entity');
export function captureIntent(storage:UiPreferences,listId:EntityId,today:string,text:string,literal:boolean,now:number,context?:CaptureContext){
 const preview=singleCapturePreview(storage,listId,today,text,now,context);
 const build=(id:EntityId,newId:()=>EntityId)=>preview&&!literal?singleCaptureCommand(listId,id,preview,newId):captureTaskCommand(storage,listId,today,id,text.trim(),newId,now,context);
 const error=!literal&&preview?.error?preview.error:'';
 return {preview,error,fingerprint:error?null:canonical(build(intentTask,()=>intentReminder)),build};
}
export function makeCaptureRequest(intent:ReturnType<typeof captureIntent>){
 const id=uuid(crypto.randomUUID(),'entity');
 return {id,operationId:uuid(crypto.randomUUID(),'operation'),command:intent.build(id,()=>uuid(crypto.randomUUID(),'entity'))};
}
