import {civilWeekday,shiftDay} from '../civil-date.ts';
import {LIST_SYMBOLS,LIST_EMOJIS} from '../list-appearance.ts';
import {civilDay,validRule} from './recurrence.ts';
import type {FixedRule} from './recurrence.ts';
import {exact,isRecord,instant} from './primitives.ts';
export {exact,isRecord,instant} from './primitives.ts';
import {nullableTemporal,validateTemporal,validateCalendarRange,civilDateTime} from './temporal.ts';
import type {TemporalValue} from './temporal.ts';
// Stable V3 wire contract. No dependency on the legacy workspace or a platform.
declare const brand:unique symbol;
type Brand<K extends string>=string&{readonly [brand]:K};
export type WorkspaceId=Brand<'workspace'>;
export type DeviceId=Brand<'device'>;
export type EntityId=Brand<'entity'>;
export type OperationId=Brand<'operation'>;
export type Revision=Brand<'revision'>;
export type Cursor=Brand<'cursor'>;
export const PROTOCOL=1 as const;
export const MAX_COUNTER=9223372036854775807n;
export function uuid<K extends string>(value:unknown,kind:K):Brand<K>{
 if(typeof value!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/).test(value))throw Error('invalid '+kind);
 return value as Brand<K>;
}
export function counter<K extends 'revision'|'cursor'>(v:unknown,k:K):Brand<K>{
 if(typeof v!=='string'||!(/^(0|[1-9][0-9]{0,18})$/).test(v)||BigInt(v)>MAX_COUNTER||k==='revision'&&v==='0')throw Error('invalid '+k);
 return v as Brand<K>;
}
export function nextCounter<K extends 'revision'|'cursor'>(v:Brand<K>,k:K):Brand<K>{return counter((BigInt(v)+1n).toString(),k)}
export type Priority=0|1|2|3;
export type PendingStage='todo'|'doing';
export const STATUS_COLORS=['#778396','#6784da','#9279bb','#c18f48','#47a58d','#c46f78'] as const;
export type StatusConfig={rows:{id:string;name:string;stage:PendingStage;color:string}[];defaultId:string|null};
export type CustomStage={listId:EntityId;id:string};
export const customStatusId=(v:unknown):v is string=>typeof v==='string'&&/^custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export function validateStatusConfig(v:unknown):asserts v is StatusConfig{
 if(!exact(v,['rows','defaultId'])||!Array.isArray(v.rows)||v.rows.length>12)throw Error('invalid status config');
 const ids=new Set<string>(),names=new Set<string>();
 for(const r of v.rows){
  if(!exact(r,['id','name','stage','color'])||!customStatusId(r.id)||!validText(r.name,30,true)||r.name.trim()!==r.name||['待处理','进行中','已完成','完成'].includes(r.name)||!['todo','doing'].includes(String(r.stage))||typeof r.stage!=='string'||!STATUS_COLORS.includes(r.color as typeof STATUS_COLORS[number])||ids.has(r.id)||names.has(r.name))throw Error('invalid custom status');
  ids.add(r.id);names.add(r.name);
 }
 if(v.defaultId!==null&&!v.rows.some(r=>r.id===v.defaultId&&r.stage==='todo'))throw Error('invalid default status');
}
export type TaskStatus='pending'|'completed'|'deleted';
export type TaskFields={title:string;notes:string;priority:Priority};
export type TaskOrganization={listId:EntityId;sectionId:EntityId|null;parentId:EntityId|null;tagIds:EntityId[];dependsOn:EntityId[];sortKey:string};
export type TaskTiming={start:TemporalValue|null;deadline:TemporalValue|null;durationMinutes:number};
export type PlanSegment={id:EntityId;dateTime:string;minutes:number};
export type TaskPlan={minutes:number|null;segments:PlanSegment[];locked:boolean};
export const planMinutes=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=1440;
export function validateTaskPlan(v:unknown):asserts v is TaskPlan{
 if(!exact(v,['minutes','segments','locked'])||v.minutes!==null&&!planMinutes(v.minutes)||typeof v.locked!=='boolean'||v.locked&&v.minutes===null||!Array.isArray(v.segments)||v.segments.length>30)throw Error('invalid task plan');
 const ids=new Set<EntityId>();
 for(const r of v.segments){
  if(!exact(r,['id','dateTime','minutes'])||!civilDateTime(r.dateTime)||!planMinutes(r.minutes))throw Error('invalid plan segment');
  const id=uuid(r.id,'entity');if(ids.has(id))throw Error('duplicate plan segment');ids.add(id);
 }
}
export type ExecutionPeriod={start:string;end:string};
export const validPeriodDays=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=3660;
const optionalPeriodDays=(v:Record<string,unknown>,clear:boolean)=>!Object.hasOwn(v,'periodDays')||validPeriodDays(v.periodDays)||clear&&v.periodDays===null;
export function validExecutionPeriod(v:unknown):v is ExecutionPeriod{
 return exact(v,['start','end'])&&civilDay(v.start)&&civilDay(v.end)&&v.start<=v.end&&(Date.parse(v.end+'T00:00:00Z')-Date.parse(v.start+'T00:00:00Z'))/86400000<3660;
}
export type ExecutionHold={kind:'waiting'|'snoozed';date:string;reason:string};
export function validExecutionHold(v:unknown):v is ExecutionHold{
 return exact(v,['kind','date','reason'])&&(v.kind==='waiting'||v.kind==='snoozed')&&civilDay(v.date)&&validText(v.reason,500,v.kind==='waiting');
}
export type TaskPatch=Partial<TaskFields&TaskTiming&{points:number;manualProgress:number|null;taskPeriod:ExecutionPeriod|null;executionHold:ExecutionHold|null}>;
export const emptyTiming:TaskTiming={start:null,deadline:null,durationMinutes:30};
const timing=(v:Record<string,unknown>)=>{nullableTemporal(v.start);nullableTemporal(v.deadline);if(!Number.isInteger(v.durationMinutes)||Number(v.durationMinutes)<1||Number(v.durationMinutes)>10080)throw Error('invalid duration')};
export type Occurrence={seriesId:EntityId;day:string;ruleRevision:Revision;mode:'fixed'|'completion';previousId:EntityId|null;completedOn:string|null};
export type TaskRow=TaskFields&TaskOrganization&TaskTiming&{occurrence:Occurrence|null;points:number;manualProgress?:number;taskPeriod?:ExecutionPeriod;executionHold?:ExecutionHold;plan?:TaskPlan;stage?:'doing';customStage?:CustomStage;kind:'task';id:EntityId;workspaceId:WorkspaceId;revision:Revision;status:TaskStatus;completedAt:string|null;deletedAt:string|null;createdAt:string;updatedAt:string};
type BaseRow={id:EntityId;workspaceId:WorkspaceId;revision:Revision};
export type ListAppearance={color:string;icon:string};
export const validCatalogColor=(v:unknown):v is string=>typeof v==='string'&&v.length===7&&/^#[0-9a-f]{6}$/.test(v);
export function validListAppearance(v:unknown):v is ListAppearance{
 return exact(v,['color','icon'])&&validCatalogColor(v.color)&&typeof v.icon==='string'&&(v.icon===''||LIST_SYMBOLS.some(s=>v.icon==='icon:'+s)||LIST_EMOJIS.some(e=>v.icon==='emoji:'+e));
}
export type ListRow=BaseRow&{kind:'list';name:string;folderId:EntityId|null;statusConfig?:StatusConfig;color?:string;icon?:string};
export type CatalogRow=BaseRow&({kind:'folder'|'tag';name:string;color?:string}|{kind:'section';listId:EntityId;name:string});
export type ChecklistRow=BaseRow&{kind:'checklist';taskId:EntityId;text:string;done:boolean;sortKey:string};
export type RelativeReminder={kind:'relative';anchor:'start'|'deadline';beforeMinutes:number};
export type ReminderWhen=TemporalValue|RelativeReminder;
export function validateReminderWhen(v:unknown):asserts v is ReminderWhen{
 if(isRecord(v)&&v.kind==='relative'){
  if(!exact(v,['kind','anchor','beforeMinutes'])||(v.anchor!=='start'&&v.anchor!=='deadline')||typeof v.beforeMinutes!=='number'||!Number.isInteger(v.beforeMinutes)||v.beforeMinutes<0||v.beforeMinutes>10080)throw Error('invalid relative reminder');
  return;
 }
 validateTemporal(v);if(v.kind==='date')throw Error('reminder requires time');
}
export type ReminderRow=BaseRow&{kind:'reminder';taskId:EntityId;when:ReminderWhen;enabled:boolean};
export type HabitStatus='active'|'paused'|'archived';
export type HabitLifecycle={initial:'active'|'archived';changes:{from:string;status:HabitStatus}[]};
export const validHabitStatus=(v:unknown):v is HabitStatus=>v==='active'||v==='paused'||v==='archived';
export function validHabitLifecycle(v:unknown,archived:boolean):v is HabitLifecycle{
 if(!exact(v,['initial','changes'])||(v.initial!=='active'&&v.initial!=='archived')||!Array.isArray(v.changes)||v.changes.length<1||v.changes.length>366)return false;
 let previous='';
 for(const r of v.changes){if(!exact(r,['from','status'])||!civilDay(r.from)||r.from<=previous||!validHabitStatus(r.status))return false;previous=r.from}
 return (v.changes.at(-1).status==='archived')===archived;
}
export function habitStatus(row:Pick<HabitRow,'archived'|'lifecycle'>,day?:string):HabitStatus{
 const l=row.lifecycle;if(!l)return row.archived?'archived':'active';
 if(day===undefined)return l.changes.at(-1)!.status;
 for(let i=l.changes.length-1;i>=0;i--)if(l.changes[i].from<=day)return l.changes[i].status;
 return l.initial;
}
export function habitCanRecord(row:Pick<HabitRow,'archived'|'lifecycle'>,day:string){return habitStatus(row)==='active'&&habitStatus(row,day)==='active'}
export type HabitRhythmVersion={from:string;days:number[];goal:number};
export type HabitPlanVersion={from:string;days:number[];enabled:boolean};
export function validHabitWeekdays(v:unknown):v is number[]{return Array.isArray(v)&&v.length>=1&&v.length<=7&&new Set(v).size===v.length&&v.every(d=>Number.isInteger(d)&&d>=0&&d<=6)}
function validHabitVersions(v:unknown,rhythm:boolean):boolean{
 if(!Array.isArray(v)||v.length<1||v.length>366)return false;
 let previous='';
 for(const r of v){
  if(!exact(r,rhythm?['from','days','goal']:['from','days','enabled'])||!civilDay(r.from)||r.from<=previous||!validHabitWeekdays(r.days)||rhythm&&(previous!==''&&civilWeekday(r.from)!==1||typeof r.goal!=='number'||!Number.isInteger(r.goal)||r.goal<1||r.goal>r.days.length)||!rhythm&&typeof r.enabled!=='boolean')return false;
  previous=r.from;
 }
 return true;
}
export const habitRhythmAt=(r:HabitRow,day:string)=>r.rhythm?.findLast(v=>v.from<=day)??null;
export const habitPlanAt=(r:HabitRow,day:string)=>r.planning?.findLast(v=>v.from<=day)??null;
export const habitPlanned=(r:HabitRow,day:string)=>{const p=habitPlanAt(r,day);return habitStatus(r,day)==='active'&&!!p?.enabled&&p.days.includes(civilWeekday(day))};
export const habitRest=(r:HabitRow,day:string)=>{const p=habitRhythmAt(r,day);return !!p&&!p.days.includes(civilWeekday(day))};
export const nextHabitMonday=(day:string)=>shiftDay(day,7-(civilWeekday(day)+6)%7);
export const validHabitReminderTime=(v:unknown):v is string=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export type HabitTargetVersion={from:string;target:number};
export function validHabitTargets(v:unknown):v is HabitTargetVersion[]{
 if(!Array.isArray(v)||v.length<1||v.length>366)return false;
 let previous='';
 for(const r of v){if(!exact(r,['from','target'])||!civilDay(r.from)||r.from<=previous||!quantityValue(r.target)||r.target===0)return false;previous=r.from}
 return true;
}
export const habitTargetAt=(r:HabitRow,day:string)=>r.targetVersions?.findLast(v=>v.from<=day)?.target??r.target;
export const habitRecordTarget=(r:HabitRow,day:string,c?:CheckinRow|null)=>c?c.targetAtRecord??r.target:habitTargetAt(r,day);
export type HabitRow=BaseRow&{kind:'habit';name:string;mode:'binary'|'quantity';target:number;unit:string;archived:boolean;lifecycle?:HabitLifecycle;rhythm?:HabitRhythmVersion[];planning?:HabitPlanVersion[];reminderTime?:string;targetVersions?:HabitTargetVersion[]};
export const HABIT_JOURNAL_LIMIT=256;
export type HabitEntry={revision:Revision;kind:'manual'|'correction'|'focus'|'adjust';delta:number;source?:string};
export type HabitJournal={base:number;entries:HabitEntry[]};
export function habitManualEntries(j:HabitJournal){
 const items=new Map<string,number>();
 for(const e of j.entries){if(e.kind==='manual')items.set(e.revision,e.delta);else if(e.kind==='adjust')items.set(e.source!,items.get(e.source!)!+e.delta)}
 return items;
}
function validHabitJournal(j:unknown,amount:number,revision:Revision):j is HabitJournal{
 if(!exact(j,['base','entries'])||!quantityValue(j.base)||!Array.isArray(j.entries)||!j.entries.length||j.entries.length>HABIT_JOURNAL_LIMIT)return false;
 let total=j.base,prior:bigint|null=null;const manual=new Map<string,number>(),focus=new Set<string>();
 for(const e of j.entries){
  if(!exact(e,['revision','kind','delta',...(e?.kind==='focus'||e?.kind==='adjust'?['source']:[])])||typeof e.kind!=='string'||!['manual','correction','focus','adjust'].includes(e.kind)||typeof e.delta!=='number'||!Number.isInteger(e.delta)||Math.abs(e.delta)>1000000000)return false;
  const revisionKey=counter(e.revision,'revision'),rev=BigInt(revisionKey);if(prior!==null&&rev!==prior+1n||prior===null&&rev===1n&&j.base!==0)return false;prior=rev;
  if(e.kind==='manual'){if(e.delta<=0)return false;manual.set(revisionKey,e.delta)}
  if(e.kind==='focus'){const source=uuid(e.source,'entity');if(e.delta<1||e.delta>1440||focus.has(source))return false;focus.add(source)}
  if(e.kind==='adjust'){const source=counter(e.source,'revision'),old=manual.get(source);if(!old||!e.delta||!quantityValue(old+e.delta))return false;manual.set(source,old+e.delta)}
  if(e.kind==='correction'&&e.delta===0&&rev!==1n)return false;
  total+=e.delta;if(!quantityValue(total))return false;
 }
 return total===amount&&prior===BigInt(revision);
}
export function appendHabitEntry(row:Pick<CheckinRow,'amount'|'journal'>,entry:HabitEntry):HabitJournal{
 return {base:row.journal?.base??row.amount,entries:[...(row.journal?.entries??[]),entry]};
}
export type CheckinRow=BaseRow&{kind:'checkin';habitId:EntityId;day:string;amount:number;targetAtRecord?:number;targetRevision?:Revision;journal?:HabitJournal};
export type FocusCycleConfig={focusMinutes:number;shortBreakMinutes:number;longBreakMinutes:number;longEvery:number;rounds:number};
export type FocusCycle=FocusCycleConfig&{phase:'focus'|'break';round:number};
const cycleKeys=['focusMinutes','shortBreakMinutes','longBreakMinutes','longEvery','rounds'] as const;
const bounded=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=lo&&v<=hi;
export function validFocusCycleConfig(v:unknown):v is FocusCycleConfig{
 return exact(v,cycleKeys)&&bounded(v.focusMinutes,1,180)&&bounded(v.shortBreakMinutes,1,60)&&bounded(v.longBreakMinutes,1,180)&&bounded(v.longEvery,2,10)&&bounded(v.rounds,1,20);
}
export function cycleTarget(c:FocusCycle){return c.phase==='focus'?c.focusMinutes:c.round%c.longEvery===0?c.longBreakMinutes:c.shortBreakMinutes}
export function nextFocusCycle(c:FocusCycle):FocusCycle|null{
 if(c.phase==='focus')return c.round<c.rounds?{...c,phase:'break'}:null;
 return c.round<c.rounds?{...c,phase:'focus',round:c.round+1}:null;
}
function validFocusCycle(v:unknown,target:unknown,queue?:unknown):v is FocusCycle{
 if(!exact(v,[...cycleKeys,'phase','round']))return false;
 const {phase,round,...config}=v;
 return validFocusCycleConfig(config)&&bounded(round,1,config.rounds)&&(phase==='focus'||phase==='break'&&round<config.rounds)&&(!queue||validFocusQueuePlan(queue,config.rounds,config.focusMinutes))&&target===focusStageTarget({...config,phase,round},queue as FocusQueuePlan|undefined);
}
export type FocusClock={pausedAt:string|null;pausedMs:number;changedAt:string};
export type FocusHabitCredit={habitId:EntityId;checkinId:EntityId;day:string;minutes:number};
export type FocusQueueMember={taskId:EntityId;revision:Revision;minutes?:number};
export type FocusQueuePlan={sessionId:EntityId;members:FocusQueueMember[];split?:true};
export function validFocusQueuePlan(v:unknown,rounds:number,maxMinutes=180):v is FocusQueuePlan{
 if(!exact(v,['sessionId','members',...(isRecord(v)&&Object.hasOwn(v,'split')?['split']:[])])||Object.hasOwn(v,'split')&&v.split!==true||!Array.isArray(v.members)||v.members.length!==rounds||rounds<2||rounds>20)return false;
 const session=uuid(v.sessionId,'entity'),seen=new Map<string,string>();
 const split=v.split===true,variable=v.members.some(m=>isRecord(m)&&Object.hasOwn(m,'minutes'));let previous:string|undefined;
 if(split&&!variable)return false;
 for(const m of v.members){
  if(!exact(m,['taskId','revision',...(variable?['minutes']:[])])||variable&&!bounded(m.minutes,1,maxMinutes))return false;
  const id=uuid(m.taskId,'entity'),revision=counter(m.revision,'revision');
  if(id===session||seen.has(id)&&(!split||previous!==id||seen.get(id)!==revision))return false;
  seen.set(id,revision);previous=id;
 }
 if(seen.size<2)return false;
 return true;
}
export function focusStageTarget(c:FocusCycle,q?:FocusQueuePlan){return c.phase==='focus'?(q?.members[c.round-1]?.minutes??c.focusMinutes):cycleTarget(c)}
export type FocusHabitBinding={habitId:EntityId;day:string};
export function validFocusHabitBinding(v:unknown,startedAt:string):v is FocusHabitBinding{
 return exact(v,['habitId','day'])&&!!uuid(v.habitId,'entity')&&civilDay(v.day)&&v.day>=shiftDay(startedAt.slice(0,10),-1)&&v.day<=shiftDay(startedAt.slice(0,10),1);
}
export type FocusRow=BaseRow&{kind:'focus';taskId:EntityId|null;ownerDeviceId:DeviceId;startedAt:string;endedAt:string|null;status:'running'|'finished'|'cancelled';clock?:FocusClock;targetMinutes?:number;cycle?:FocusCycle;habitCredit?:FocusHabitCredit;queuePlan?:FocusQueuePlan;habitBinding?:FocusHabitBinding};
export type SeriesRow=BaseRow&FixedRule&TaskFields&{kind:'series';listId:EntityId;archived:boolean;periodDays?:number};
export type RewardRow=BaseRow&{kind:'reward';name:string;cost:number;archived:boolean};
export type RedemptionRow=BaseRow&{kind:'redemption';rewardId:EntityId;name:string;cost:number;createdAt:string;refundedAt:string|null};
export type FieldType='text'|'number'|'select'|'multi'|'date'|'boolean'|'url';
export type FieldValue=string|number|boolean|string[]|null;
export const smartViews=['all','today','upcoming','overdue','someday','completed','recurring'] as const;
export type SmartFilter={view:typeof smartViews[number];text:string;priority:Priority|null;listId:EntityId|null;tagId:EntityId|null};
export function validateSmartFilter(v:unknown):asserts v is SmartFilter{
 if(!exact(v,['view','text','priority','listId','tagId'])||!smartViews.includes(v.view as SmartFilter['view'])||!validText(v.text,200)||v.priority!==null&&!validPriority(v.priority))throw Error('invalid smart filter');
 nullableId(v.listId);nullableId(v.tagId);
}
export type SmartListRow=BaseRow&{kind:'smart-list';name:string;filter:SmartFilter;archived:boolean};
export type CalendarRow=BaseRow&{kind:'calendar';title:string;start:TemporalValue;end:TemporalValue;archived:boolean};
export type TemplateContent={tagIds:EntityId[];checklist:string[]};
export type TemplateInstance={listId:EntityId;title:string;start:Extract<TemporalValue,{kind:'date'|'floating'}>|null;durationMinutes:number;priority:Priority;project:string};
export type TemplateRow=BaseRow&TaskFields&{kind:'template';name:string;listId:EntityId;durationMinutes:number;points:number;archived:boolean;periodDays?:number;content?:TemplateContent};
export type FieldRow=BaseRow&{kind:'field';listId:EntityId;name:string;fieldType:FieldType;options:string[];archived:boolean};
export type FieldValueRow=BaseRow&{kind:'field-value';taskId:EntityId;fieldId:EntityId;value:FieldValue};
export type AttachmentRow=BaseRow&{kind:'attachment';taskId:EntityId;name:string;size:number;sha256:string;archived:boolean};
export const ATTACHMENT_LIMIT=10*1024*1024;
export const validAttachmentName=(v:unknown):v is string=>validText(v,255,true)&&v!=='.'&&v!=='..'&&!/[\/\\\x00-\x1f\x7f]/.test(v);
export const validAttachmentHash=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const attachmentFields=(v:Record<string,unknown>)=>validAttachmentName(v.name)&&typeof v.size==='number'&&Number.isSafeInteger(v.size)&&v.size>0&&v.size<=ATTACHMENT_LIMIT&&validAttachmentHash(v.sha256);
const fieldTypes=['text','number','select','multi','date','boolean','url'];
const fieldOptions=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=30&&new Set(v).size===v.length&&v.every(x=>validText(x,60,true)&&x.trim()===x);
const fieldDefinition=(v:Record<string,unknown>)=>validText(v.name,40,true)&&typeof v.fieldType==='string'&&fieldTypes.includes(v.fieldType)&&fieldOptions(v.options)&&(['select','multi'].includes(v.fieldType)?v.options.length>0:v.options.length===0);
const rawFieldValue=(v:unknown):v is FieldValue=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12||validText(v,2048)||fieldOptions(v)&&v.length>0;
export function validFieldValue(field:FieldRow,v:FieldValue):boolean{
 if(v===null)return true;
 switch(field.fieldType){
 case 'text':return validText(v,500,true);
 case 'number':return typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12;
 case 'date':return civilDay(v);
 case 'boolean':return typeof v==='boolean';
 case 'select':return typeof v==='string'&&field.options.includes(v);
 case 'multi':return fieldOptions(v)&&v.length>0&&v.every(x=>field.options.includes(x));
 case 'url':return validText(v,2048,true)&&!v.includes(String.fromCharCode(92))&&/^https?:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:[/?#][^\s]*)?$/.test(v);
 }
}
const templateContent=(v:unknown):v is TemplateContent=>{
 if(!exact(v,['tagIds','checklist'])||!Array.isArray(v.checklist)||v.checklist.length>40||!v.checklist.every(t=>validText(t,1000,true)))return false;
 ids(v.tagIds);return true;
};
const templateInstance=(v:unknown):v is TemplateInstance=>{
 if(!exact(v,['listId','title','start','durationMinutes','priority','project'])||!validText(v.title,1000,true)||!validText(v.project,100)||!validPriority(v.priority)||typeof v.durationMinutes!=='number'||!Number.isInteger(v.durationMinutes)||v.durationMinutes<1||v.durationMinutes>10080)return false;
 uuid(v.listId,'entity');nullableTemporal(v.start);return v.start===null||isRecord(v.start)&&(v.start.kind==='date'||v.start.kind==='floating');
};
const templateFields=(v:Record<string,unknown>)=>validText(v.name,200,true)&&validText(v.title,1000,true)&&validText(v.notes,100000)&&validPriority(v.priority)&&Number.isInteger(v.durationMinutes)&&Number(v.durationMinutes)>=1&&Number(v.durationMinutes)<=10080&&pointsValue(v.points);
export type TaskTombstone=BaseRow&{kind:'task-tombstone'};
export const childTombstoneKinds=['checklist-tombstone','reminder-tombstone','field-value-tombstone','attachment-tombstone','section-tombstone'] as const;
export type ChildTombstone=BaseRow&{kind:typeof childTombstoneKinds[number]};
export const retiredKind=(kind:string):string|null=>kind==='task-tombstone'?'task':childTombstoneKinds.some(k=>k===kind)?kind.slice(0,-10):null;
export type EntityRow=SmartListRow|TaskTombstone|ChildTombstone|CalendarRow|TemplateRow|FieldRow|FieldValueRow|AttachmentRow|TaskRow|ListRow|CatalogRow|ChecklistRow|ReminderRow|HabitRow|CheckinRow|FocusRow|SeriesRow|RewardRow|RedemptionRow;
export const pointsValue=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&Math.abs(v)<=99999;
const positivePoints=(v:unknown):v is number=>pointsValue(v)&&v>0;
export const quantityValue=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
const habitFields=(v:Record<string,unknown>)=>validText(v.name,200,true)&&validText(v.unit,32)&&quantityValue(v.target)&&v.target>0&&(v.mode==='binary'?v.target===1&&v.unit==='':v.mode==='quantity'&&v.unit.trim().length>0);
const seriesFields=(v:Record<string,unknown>)=>validRule(v as unknown as FixedRule)&&validText(v.title,1000,true)&&validText(v.notes,100000)&&validPriority(v.priority);
const durationValid=(a:string,b:string)=>Date.parse(b)-Date.parse(a)>=60000&&Date.parse(b)-Date.parse(a)<=86400000;
export const focusDurationValid=durationValid;
export const focusTargetValid=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=1440;
export function focusActiveMs(row:Pick<FocusRow,'startedAt'|'endedAt'|'clock'>,now:number=Date.now()){
 const end=row.endedAt?Date.parse(row.endedAt):row.clock?.pausedAt?Date.parse(row.clock.pausedAt):Math.max(now,row.clock?Date.parse(row.clock.changedAt):Date.parse(row.startedAt));
 return Math.max(0,end-Date.parse(row.startedAt)-(row.clock?.pausedMs??0));
}
const validFocusClock=(clock:unknown,startedAt:string,endedAt:unknown,status:unknown):clock is FocusClock=>{
 if(!exact(clock,['pausedAt','pausedMs','changedAt'])||!instant(clock.changedAt)||!civilDay(clock.changedAt.slice(0,10))||clock.changedAt<startedAt||typeof clock.pausedMs!=='number'||!Number.isSafeInteger(clock.pausedMs)||clock.pausedMs<0||clock.pausedMs>Date.parse(clock.changedAt)-Date.parse(startedAt))return false;
 if(clock.pausedAt!==null&&(status!=='running'||clock.pausedAt!==clock.changedAt))return false;
 return endedAt===null||typeof endedAt==='string'&&endedAt>=clock.changedAt;
};
export const DEFAULT_RANK='7fffffffffffffff';
export const emptyOrganization=(listId:EntityId):TaskOrganization=>({listId,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:DEFAULT_RANK});
export const validRank=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{16}$/.test(v)&&v!=='0000000000000000'&&v!=='ffffffffffffffff';
const nullableId=(v:unknown)=>v===null?null:uuid(v,'entity');
function ids(v:unknown):EntityId[]{
 if(!Array.isArray(v)||v.length>100)throw Error('invalid entity links');
 const result=v.map(x=>uuid(x,'entity'));if(new Set(result).size!==result.length)throw Error('duplicate entity links');
 return result;
}
function organization(v:Record<string,unknown>){
 uuid(v.listId,'entity');nullableId(v.sectionId);nullableId(v.parentId);ids(v.tagIds);ids(v.dependsOn);
 if(!validRank(v.sortKey))throw Error('invalid rank');
}
export type BatchMember={id:EntityId;baseRevision:Revision};
export type ChecklistOrderMember=BatchMember&{sortKey:string};
export type ChecklistWindowCommand={type:'checklist.reorderWindow';id:EntityId;baseRevision:Revision;left:ChecklistOrderMember|null;right:ChecklistOrderMember|null;members:ChecklistOrderMember[]};
export type TaskInitial={durationMinutes:number;points:number;startDate:string|null;sectionId?:EntityId|null;start?:TemporalValue;tagIds?:EntityId[];dependsOn?:EntityId[];deadlineDate?:string};
export type LeafCommand=
 |ChecklistWindowCommand
 |{type:'list.reorder';id:EntityId;baseRevision:Revision;members:BatchMember[]}
 |{type:'smart-list.create';id:EntityId;name:string;filter:SmartFilter}
 |{type:'smart-list.edit';id:EntityId;baseRevision:Revision;name:string;filter:SmartFilter;archived:boolean}
 |{type:'calendar.create';id:EntityId;title:string;start:TemporalValue;end:TemporalValue}
 |{type:'calendar.edit';id:EntityId;baseRevision:Revision;title:string;start:TemporalValue;end:TemporalValue;archived:boolean}
 |({type:'template.create';id:EntityId;name:string;listId:EntityId;durationMinutes:number;points:number;periodDays?:number|null;content?:TemplateContent|null}&TaskFields)
 |({type:'template.edit';id:EntityId;baseRevision:Revision;name:string;listId:EntityId;durationMinutes:number;points:number;archived:boolean;periodDays?:number|null;content?:TemplateContent|null}&TaskFields)
 |{type:'template.instantiate';id:EntityId;templateId:EntityId;templateRevision:Revision;anchorDay?:string;instance?:TemplateInstance;checklistIds?:EntityId[]}
 |{type:'field.create';id:EntityId;listId:EntityId;name:string;fieldType:FieldType;options:string[]}
 |{type:'field.edit';id:EntityId;baseRevision:Revision;name:string;options:string[];archived:boolean}
 |{type:'field-value.create';id:EntityId;taskId:EntityId;fieldId:EntityId;fieldRevision:Revision;value:FieldValue}
 |{type:'field-value.edit';id:EntityId;baseRevision:Revision;fieldRevision:Revision;value:FieldValue}
 |{type:'attachment.create';id:EntityId;taskId:EntityId;name:string;size:number;sha256:string}
 |{type:'attachment.archive';id:EntityId;baseRevision:Revision;archived:boolean}
 |{type:'habit.create';id:EntityId;name:string;mode:'binary'|'quantity';target:number;unit:string}
 |{type:'habit.edit';id:EntityId;baseRevision:Revision;name:string;target:number;archived:boolean}
 |{type:'habit.target';id:EntityId;baseRevision:Revision;day:string;target:number}
 |{type:'habit.reminder';id:EntityId;baseRevision:Revision;time:string|null}
 |{type:'habit.rhythm';id:EntityId;baseRevision:Revision;day:string;days:number[];goal:number}
 |{type:'habit.plan';id:EntityId;baseRevision:Revision;day:string;days:number[];enabled:boolean}
 |{type:'habit.lifecycle';id:EntityId;baseRevision:Revision;day:string;status:HabitStatus}
 |{type:'habit.checkin';id:EntityId;habitId:EntityId;day:string;amount:number;habitRevision?:Revision}
 |{type:'habit.correct';id:EntityId;baseRevision:Revision;amount:number}
 |{type:'habit.logAdjust';id:EntityId;baseRevision:Revision;entryRevision:Revision;amount:number}
 |{type:'habit.increment';id:EntityId;baseRevision:Revision;delta:number}
 |{type:'focus.start';id:EntityId;taskId:EntityId|null;startedAt:string;targetMinutes?:number;cycle?:FocusCycleConfig;taskRevision?:Revision;queuePlan?:FocusQueuePlan;habitBinding?:FocusHabitBinding;habitRevision?:Revision}
 |{type:'focus.finishHabit';id:EntityId;baseRevision:Revision;endedAt:string;habitId:EntityId;habitRevision:Revision;day:string;checkinId:EntityId;checkinRevision:Revision|null}
 |{type:'focus.advance';id:EntityId;baseRevision:Revision;at:string;nextId:EntityId|null;credit?:{habitId:EntityId;habitRevision:Revision;day:string;checkinId:EntityId;checkinRevision:Revision|null}}
 |{type:'focus.pause'|'focus.resume';id:EntityId;baseRevision:Revision;at:string}
 |{type:'focus.finish'|'focus.cancel';id:EntityId;baseRevision:Revision;endedAt:string}
 |{type:'focus.takeover';id:EntityId;baseRevision:Revision}
 |({type:'series.create';id:EntityId;listId:EntityId;periodDays?:number|null}&FixedRule&TaskFields)
 |({type:'series.edit';id:EntityId;baseRevision:Revision;listId:EntityId;archived:boolean;periodDays?:number|null}&FixedRule&TaskFields)
 |{type:'series.advance';id:EntityId;baseRevision:Revision;seriesRevision:Revision;completedOn:string;nextId:EntityId|null}
 |{type:'series.materialize';id:EntityId;seriesId:EntityId;seriesRevision:Revision;day:string}
 |{type:'task.points';id:EntityId;baseRevision:Revision;points:number}
 |{type:'reward.create';id:EntityId;name:string;cost:number}
 |{type:'reward.edit';id:EntityId;baseRevision:Revision;name:string;cost:number;archived:boolean}
 |{type:'reward.redeem';id:EntityId;rewardId:EntityId;rewardRevision:Revision}
 |{type:'reward.refund';id:EntityId;baseRevision:Revision}
 |{type:'list.create';id:EntityId;name:string;appearance?:ListAppearance}
 |{type:'list.appearance';id:EntityId;baseRevision:Revision;appearance:ListAppearance|null}
 |{type:'folder.create'|'tag.create';id:EntityId;name:string;color?:string}
 |{type:'catalog.color';id:EntityId;baseRevision:Revision;color:string|null}
 |{type:'section.create';id:EntityId;listId:EntityId;name:string}
 |{type:'section.delete';id:EntityId;baseRevision:Revision}
 |{type:'section.migrateDelete';id:EntityId;baseRevision:Revision;members:BatchMember[]}
 |{type:'catalog.rename';id:EntityId;baseRevision:Revision;name:string}
 |{type:'list.statusConfig';id:EntityId;baseRevision:Revision;config:StatusConfig;members:BatchMember[]}
 |{type:'task.plan';id:EntityId;baseRevision:Revision;plan:TaskPlan|null;start?:Extract<TemporalValue,{kind:'floating'}>}
 |{type:'task.stage';id:EntityId;baseRevision:Revision;listRevision:Revision;value:string}
 |{type:'list.organize';id:EntityId;baseRevision:Revision;folderId:EntityId|null}
 |({type:'task.organize';id:EntityId;baseRevision:Revision}&TaskOrganization)
 |{type:'checklist.create';id:EntityId;taskId:EntityId;text:string;sortKey:string}
 |{type:'checklist.append';id:EntityId;taskId:EntityId;text:string;sortKey:string}
 |{type:'checklist.delete';id:EntityId;taskId:EntityId;baseRevision:Revision}
 |{type:'checklist.edit';id:EntityId;baseRevision:Revision;text:string;done:boolean;sortKey:string}
 |({type:'task.schedule';id:EntityId;baseRevision:Revision}&TaskTiming)
 |{type:'reminder.create';id:EntityId;taskId:EntityId;when:ReminderWhen}
 |{type:'reminder.edit';id:EntityId;baseRevision:Revision;when:ReminderWhen;enabled:boolean}
 |{type:'task.completeBatch';id:EntityId;baseRevision:Revision;others:BatchMember[]}

 |{type:'task.create';id:EntityId;listId:EntityId;title:string;notes:string;priority:Priority;parent?:{id:EntityId;revision:Revision};initial?:TaskInitial}
 |{type:'task.patch';id:EntityId;baseRevision:Revision;patch:TaskPatch}
 |{type:'task.edit';id:EntityId;baseRevision:Revision;patch:Partial<TaskFields>}
 |{type:'task.undoEdit';id:EntityId;baseRevision:Revision;originalOperationId:OperationId;patch:Partial<TaskFields>}
 |{type:'task.complete'|'task.delete'|'task.restore'|'task.reopen';id:EntityId;baseRevision:Revision};
export type TransactionMember=Exclude<LeafCommand,{type:'list.reorder'|'list.statusConfig'|'task.completeBatch'|'series.advance'|'focus.advance'|'focus.finishHabit'|'task.undoEdit'|'checklist.append'|'checklist.reorderWindow'|'section.delete'|'section.migrateDelete'}>;
export type TransactionCommand={type:'transaction.apply';id:EntityId;commands:TransactionMember[]};
export type Command=LeafCommand|TransactionCommand;
export const TRANSACTION_LIMIT=50,TRANSACTION_BYTES=384*1024;
export function transactionCommand(commands:TransactionMember[]):TransactionCommand{
 const c:TransactionCommand={type:'transaction.apply',id:commands[0]?.id,commands};validateCommand(c);return structuredClone(c);
}
export type Operation={protocolVersion:1;workspaceId:WorkspaceId;deviceId:DeviceId;generation:string;operationId:OperationId;predecessor:{operationId:OperationId;entityRevision:Revision}|null;command:Command};
export type Receipt={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string;operationId:OperationId;status:'accepted'|'conflict'|'rejected';cursor:Cursor;reason:string|null;entityRevision:Revision|null};
export type Commit={workspaceId:WorkspaceId;from:Cursor;to:Cursor;changes:EntityRow[]};
export type BootstrapPage={status:'restart';workspaceId:WorkspaceId;cursor:Cursor}|{status:'ok';workspaceId:WorkspaceId;cursor:Cursor;rows:EntityRow[];next:EntityId|null};
export type Bootstrap={workspaceId:WorkspaceId;cursor:Cursor;rows:EntityRow[]};
export const canonical=(v:unknown):string=>{
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
 if(isRecord(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
 throw Error('non-JSON value');
};
export const validText=(v:unknown,max:number,nonblank=false):v is string=>typeof v==='string'&&[...v].length<=max&&!v.includes('\0')&&(!nonblank||v.trim().length>0)&&!(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u).test(v);
export const validManualProgress=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=100;
export const validPriority=(v:unknown):v is Priority=>v===0||v===1||v===2||v===3;

export function validateCommand(value:unknown):asserts value is Command{
 if(!isRecord(value))throw Error('invalid command');
 const c=value;
 uuid(c.id,'entity');
 switch(c.type){
 case 'transaction.apply':{
  if(!exact(c,['type','id','commands'])||!Array.isArray(c.commands)||c.commands.length<2||c.commands.length>TRANSACTION_LIMIT)throw Error('invalid transaction');
  const seen=new Set<string>();
  for(const member of c.commands){
   if(!isRecord(member)||['transaction.apply','list.reorder','list.statusConfig','task.completeBatch','series.advance','focus.advance','focus.finishHabit','task.undoEdit','checklist.append','checklist.reorderWindow','section.delete','section.migrateDelete'].includes(String(member.type)))throw Error('unsupported transaction member');
   validateCommand(member);if(member.type==='template.instantiate'&&member.checklistIds)throw Error('unsupported transaction member');if(seen.has(member.id))throw Error('duplicate transaction target');seen.add(member.id);
  }
  if(c.commands[0].id!==c.id||new TextEncoder().encode(canonical(c)).length>TRANSACTION_BYTES)throw Error('invalid transaction budget or anchor');
  return;
 }
 case 'list.statusConfig':{
  if(!exact(c,['type','id','baseRevision','config','members'])||!Array.isArray(c.members)||c.members.length>100)throw Error('invalid status migration');
  counter(c.baseRevision,'revision');validateStatusConfig(c.config);const seen=new Set([c.id]);
  for(const m of c.members){if(!exact(m,['id','baseRevision']))throw Error('invalid status member');uuid(m.id,'entity');counter(m.baseRevision,'revision');if(seen.has(m.id))throw Error('duplicate status member');seen.add(m.id)}return;
 }
 case 'task.plan':
  if(!exact(c,['type','id','baseRevision','plan',...(Object.hasOwn(c,'start')?['start']:[])]))throw Error('invalid plan command');
  if(Object.hasOwn(c,'start')){validateTemporal(c.start);if(c.start.kind!=='floating'||c.plan===null)throw Error('invalid plan start')}
  counter(c.baseRevision,'revision');if(c.plan!==null)validateTaskPlan(c.plan);return;
 case 'task.stage':
  if(!exact(c,['type','id','baseRevision','listRevision','value'])||!['todo','doing'].includes(String(c.value))&&!customStatusId(c.value)||typeof c.value!=='string')throw Error('invalid task stage');
  counter(c.baseRevision,'revision');counter(c.listRevision,'revision');return;
 case 'checklist.reorderWindow':{
  if(!exact(c,['type','id','baseRevision','left','right','members'])||!Array.isArray(c.members)||c.members.length<1||c.members.length>50)throw Error('invalid checklist window');
  counter(c.baseRevision,'revision');const seen=new Set([c.id]);
  const member=(m:unknown)=>{if(!exact(m,['id','baseRevision','sortKey'])||!validRank(m.sortKey))throw Error('invalid checklist window member');const id=uuid(m.id,'entity');counter(m.baseRevision,'revision');if(seen.has(id))throw Error('duplicate checklist window member');seen.add(id);return m.sortKey as string};
  let rank=c.left===null?'0000000000000000':member(c.left);
  for(const m of c.members){const next=member(m);if(next<=rank)throw Error('invalid checklist window rank order');rank=next}
  if(c.right!==null&&member(c.right)<=rank)throw Error('invalid checklist window boundary');return;
 }
 case 'list.reorder':{
  if(!exact(c,['type','id','baseRevision','members'])||!Array.isArray(c.members)||c.members.length<1||c.members.length>100)throw Error('invalid reorder');
  counter(c.baseRevision,'revision');const seen=new Set([c.id]);
  for(const m of c.members){if(!exact(m,['id','baseRevision']))throw Error('invalid member');uuid(m.id,'entity');counter(m.baseRevision,'revision');if(seen.has(m.id))throw Error('duplicate reorder member');seen.add(m.id)}return;
 }
 case 'smart-list.create':case 'smart-list.edit':
  if(!exact(c,['type','id','name','filter',...(c.type==='smart-list.edit'?['baseRevision','archived']:[])])||!validText(c.name,200,true)||c.type==='smart-list.edit'&&typeof c.archived!=='boolean')throw Error('invalid smart list');
  validateSmartFilter(c.filter);if(c.type==='smart-list.edit')counter(c.baseRevision,'revision');return;
 case 'calendar.create':case 'calendar.edit':
  if(!exact(c,['type','id','title','start','end',...(c.type==='calendar.edit'?['baseRevision','archived']:[])])||!validText(c.title,1000,true)||c.type==='calendar.edit'&&typeof c.archived!=='boolean')throw Error('invalid calendar');
  validateCalendarRange(c.start,c.end);if(c.type==='calendar.edit')counter(c.baseRevision,'revision');return;
 case 'template.create':case 'template.edit':
  if(!exact(c,['type','id','name','listId','title','notes','priority','durationMinutes','points',...(Object.hasOwn(c,'periodDays')?['periodDays']:[]),...(Object.hasOwn(c,'content')?['content']:[]),...(c.type==='template.edit'?['baseRevision','archived']:[])])||!templateFields(c)||!optionalPeriodDays(c,true)||Object.hasOwn(c,'content')&&c.content!==null&&!templateContent(c.content)||c.type==='template.edit'&&typeof c.archived!=='boolean')throw Error('invalid template');
  uuid(c.listId,'entity');if(c.type==='template.edit')counter(c.baseRevision,'revision');return;
 case 'template.instantiate':
  if(!exact(c,['type','id','templateId','templateRevision',...(Object.hasOwn(c,'anchorDay')?['anchorDay']:[]),...(Object.hasOwn(c,'instance')?['instance']:[]),...(Object.hasOwn(c,'checklistIds')?['checklistIds']:[])])||Object.hasOwn(c,'anchorDay')&&!civilDay(c.anchorDay)||Object.hasOwn(c,'instance')&&!templateInstance(c.instance))throw Error('invalid template instance');uuid(c.templateId,'entity');counter(c.templateRevision,'revision');if(Object.hasOwn(c,'checklistIds')){const children=ids(c.checklistIds);if(!children.length||children.length>40||children.includes(c.id as EntityId))throw Error('invalid template checklist identities')}return;
 case 'field.create':
  if(!exact(c,['type','id','listId','name','fieldType','options'])||!fieldDefinition(c))throw Error('invalid field');uuid(c.listId,'entity');return;
 case 'field.edit':
  if(!exact(c,['type','id','baseRevision','name','options','archived'])||!validText(c.name,40,true)||!fieldOptions(c.options)||typeof c.archived!=='boolean')throw Error('invalid field edit');counter(c.baseRevision,'revision');return;
 case 'field-value.create':case 'field-value.edit':
  if(!exact(c,['type','id','fieldRevision','value',...(c.type==='field-value.create'?['taskId','fieldId']:['baseRevision'])])||!rawFieldValue(c.value))throw Error('invalid field value');
  counter(c.fieldRevision,'revision');if(c.type==='field-value.create'){uuid(c.taskId,'entity');uuid(c.fieldId,'entity')}else counter(c.baseRevision,'revision');return;
 case 'attachment.create':
  if(!exact(c,['type','id','taskId','name','size','sha256'])||!attachmentFields(c))throw Error('invalid attachment');uuid(c.taskId,'entity');return;
 case 'attachment.archive':
  if(!exact(c,['type','id','baseRevision','archived'])||typeof c.archived!=='boolean')throw Error('invalid attachment archive');counter(c.baseRevision,'revision');return;
 case 'habit.create':
  if(!exact(c,['type','id','name','mode','target','unit'])||!habitFields(c))throw Error('invalid habit');return;
 case 'habit.edit':
  if(!exact(c,['type','id','baseRevision','name','target','archived'])||!validText(c.name,200,true)||!quantityValue(c.target)||c.target===0||typeof c.archived!=='boolean')throw Error('invalid habit edit');counter(c.baseRevision,'revision');return;
 case 'habit.target':
  if(!exact(c,['type','id','baseRevision','day','target'])||!civilDay(c.day)||!quantityValue(c.target)||c.target===0)throw Error('invalid habit target');counter(c.baseRevision,'revision');return;
 case 'habit.reminder':
  if(!exact(c,['type','id','baseRevision','time'])||c.time!==null&&!validHabitReminderTime(c.time))throw Error('invalid habit reminder');counter(c.baseRevision,'revision');return;
 case 'habit.rhythm':case 'habit.plan':
  if(!exact(c,['type','id','baseRevision','day','days',c.type==='habit.rhythm'?'goal':'enabled'])||!civilDay(c.day)||!validHabitWeekdays(c.days)||c.type==='habit.rhythm'&&(typeof c.goal!=='number'||!Number.isInteger(c.goal)||c.goal<1||c.goal>c.days.length)||c.type==='habit.plan'&&typeof c.enabled!=='boolean')throw Error('invalid habit schedule');counter(c.baseRevision,'revision');return;
 case 'habit.lifecycle':
  if(!exact(c,['type','id','baseRevision','day','status'])||!civilDay(c.day)||!validHabitStatus(c.status))throw Error('invalid habit lifecycle');counter(c.baseRevision,'revision');return;
 case 'habit.checkin':
  if(!exact(c,['type','id','habitId','day','amount',...(Object.hasOwn(c,'habitRevision')?['habitRevision']:[])])||!civilDay(c.day)||!quantityValue(c.amount))throw Error('invalid checkin');uuid(c.habitId,'entity');if(Object.hasOwn(c,'habitRevision'))counter(c.habitRevision,'revision');return;
 case 'habit.logAdjust':
  if(!exact(c,['type','id','baseRevision','entryRevision','amount'])||!quantityValue(c.amount))throw Error('invalid habit log adjustment');counter(c.baseRevision,'revision');counter(c.entryRevision,'revision');return;
 case 'habit.increment':
  if(!exact(c,['type','id','baseRevision','delta'])||!quantityValue(c.delta)||c.delta===0)throw Error('invalid habit increment');counter(c.baseRevision,'revision');return;
 case 'habit.correct':
  if(!exact(c,['type','id','baseRevision','amount'])||!quantityValue(c.amount))throw Error('invalid correction');counter(c.baseRevision,'revision');return;
 case 'focus.start':
  if(!exact(c,['type','id','taskId','startedAt',...(Object.hasOwn(c,'targetMinutes')?['targetMinutes']:[]),...(Object.hasOwn(c,'cycle')?['cycle']:[]),...(Object.hasOwn(c,'taskRevision')?['taskRevision']:[]),...(Object.hasOwn(c,'queuePlan')?['queuePlan']:[]),...(Object.hasOwn(c,'habitBinding')?['habitBinding','habitRevision']:[])])||Object.hasOwn(c,'targetMinutes')&&!focusTargetValid(c.targetMinutes)||Object.hasOwn(c,'cycle')&&(!validFocusCycleConfig(c.cycle)||!Object.hasOwn(c,'queuePlan')&&c.targetMinutes!==c.cycle.focusMinutes)||!instant(c.startedAt)||!civilDay(c.startedAt.slice(0,10)))throw Error('invalid focus start');nullableId(c.taskId);
  if(Object.hasOwn(c,'taskRevision')){if(!c.taskId||c.queuePlan!==undefined)throw Error('invalid focus task fence');counter(c.taskRevision,'revision')}
  if(Object.hasOwn(c,'queuePlan')&&(!validFocusCycleConfig(c.cycle)||!validFocusQueuePlan(c.queuePlan,c.cycle.rounds,c.cycle.focusMinutes)||c.targetMinutes!==focusStageTarget({...c.cycle,phase:'focus',round:1},c.queuePlan)||c.queuePlan.sessionId!==c.id||c.queuePlan.members[0].taskId!==c.taskId))throw Error('invalid focus queue plan');
  if(Object.hasOwn(c,'habitBinding')){if(!validFocusHabitBinding(c.habitBinding,c.startedAt)||c.habitBinding.habitId===c.id)throw Error('invalid focus habit binding');counter(c.habitRevision,'revision')}return;
 case 'focus.finishHabit':
  if(!exact(c,['type','id','baseRevision','endedAt','habitId','habitRevision','day','checkinId','checkinRevision'])||!instant(c.endedAt)||!civilDay(c.endedAt.slice(0,10))||!civilDay(c.day)||new Set([c.id,c.habitId,c.checkinId]).size!==3)throw Error('invalid focus habit finish');
  uuid(c.habitId,'entity');uuid(c.checkinId,'entity');counter(c.baseRevision,'revision');counter(c.habitRevision,'revision');if(c.checkinRevision!==null)counter(c.checkinRevision,'revision');return;
 case 'focus.advance':
  if(!exact(c,['type','id','baseRevision','at','nextId',...(Object.hasOwn(c,'credit')?['credit']:[])])||!instant(c.at)||!civilDay(c.at.slice(0,10))||c.id===c.nextId)throw Error('invalid focus advance');counter(c.baseRevision,'revision');nullableId(c.nextId);
  if(Object.hasOwn(c,'credit')){const x=c.credit;if(!exact(x,['habitId','habitRevision','day','checkinId','checkinRevision'])||!civilDay(x.day)||new Set([c.id,x.habitId,x.checkinId,...(c.nextId?[c.nextId]:[])]).size!==(c.nextId?4:3))throw Error('invalid cycle credit');uuid(x.habitId,'entity');uuid(x.checkinId,'entity');counter(x.habitRevision,'revision');if(x.checkinRevision!==null)counter(x.checkinRevision,'revision')}return;
 case 'focus.pause':case 'focus.resume':
  if(!exact(c,['type','id','baseRevision','at'])||!instant(c.at)||!civilDay(c.at.slice(0,10)))throw Error('invalid focus transition');counter(c.baseRevision,'revision');return;
 case 'focus.finish':case 'focus.cancel':
  if(!exact(c,['type','id','baseRevision','endedAt'])||!instant(c.endedAt)||!civilDay(c.endedAt.slice(0,10)))throw Error('invalid focus end');counter(c.baseRevision,'revision');return;
 case 'focus.takeover':case 'reward.refund':
  if(!exact(c,['type','id','baseRevision']))throw Error('invalid command');counter(c.baseRevision,'revision');return;
 case 'series.create':case 'series.edit':
  if(!exact(c,['type','id','listId','frequency','interval','startsOn','endsOn','title','notes','priority',...(Object.hasOwn(c,'periodDays')?['periodDays']:[]),...(Object.hasOwn(c,'options')?['options']:[]),...(c.type==='series.edit'?['baseRevision','archived']:[])])||!seriesFields(c)||!optionalPeriodDays(c,true)||c.type==='series.edit'&&typeof c.archived!=='boolean')throw Error('invalid series');
  uuid(c.listId,'entity');if(c.type==='series.edit')counter(c.baseRevision,'revision');return;
 case 'series.advance':
  if(!exact(c,['type','id','baseRevision','seriesRevision','completedOn','nextId'])||!civilDay(c.completedOn)||c.nextId===c.id)throw Error('invalid advance');counter(c.baseRevision,'revision');counter(c.seriesRevision,'revision');nullableId(c.nextId);return;
 case 'series.materialize':
  if(!exact(c,['type','id','seriesId','seriesRevision','day'])||!civilDay(c.day))throw Error('invalid occurrence');uuid(c.seriesId,'entity');counter(c.seriesRevision,'revision');return;
 case 'task.points':
  if(!exact(c,['type','id','baseRevision','points'])||!pointsValue(c.points))throw Error('invalid points');counter(c.baseRevision,'revision');return;
 case 'reward.create':case 'reward.edit':
  if(!exact(c,['type','id','name','cost',...(c.type==='reward.edit'?['baseRevision','archived']:[])])||!validText(c.name,100,true)||!positivePoints(c.cost)||c.type==='reward.edit'&&typeof c.archived!=='boolean')throw Error('invalid reward');
  if(c.type==='reward.edit')counter(c.baseRevision,'revision');return;
 case 'reward.redeem':
  if(!exact(c,['type','id','rewardId','rewardRevision']))throw Error('invalid redemption');uuid(c.rewardId,'entity');counter(c.rewardRevision,'revision');return;
 case 'folder.create':case 'tag.create':case 'list.create':
  if(!exact(c,['type','id','name',...(c.type==='list.create'&&Object.hasOwn(c,'appearance')?['appearance']:[]),...(c.type!=='list.create'&&Object.hasOwn(c,'color')?['color']:[])])||!validText(c.name,200,true)||c.type==='list.create'&&Object.hasOwn(c,'appearance')&&!validListAppearance(c.appearance)||c.type!=='list.create'&&Object.hasOwn(c,'color')&&!validCatalogColor(c.color))throw Error('invalid list');return;
 case 'catalog.color':
  if(!exact(c,['type','id','baseRevision','color'])||c.color!==null&&!validCatalogColor(c.color))throw Error('invalid catalog color');counter(c.baseRevision,'revision');return;
 case 'list.appearance':
  if(!exact(c,['type','id','baseRevision','appearance'])||c.appearance!==null&&!validListAppearance(c.appearance))throw Error('invalid list appearance');counter(c.baseRevision,'revision');return;
 case 'section.migrateDelete':{
  if(!exact(c,['type','id','baseRevision','members'])||!Array.isArray(c.members)||c.members.length<1||c.members.length>100)throw Error('invalid section migration');
  counter(c.baseRevision,'revision');const seen=new Set([c.id]);
  for(const m of c.members){if(!exact(m,['id','baseRevision']))throw Error('invalid section member');uuid(m.id,'entity');counter(m.baseRevision,'revision');if(seen.has(m.id))throw Error('duplicate section member');seen.add(m.id)}return;
 }
 case 'section.delete':
  if(!exact(c,['type','id','baseRevision']))throw Error('invalid section delete');counter(c.baseRevision,'revision');return;
 case 'section.create':
  if(!exact(c,['type','id','listId','name'])||!validText(c.name,200,true))throw Error('invalid section');uuid(c.listId,'entity');return;
 case 'catalog.rename':
  if(!exact(c,['type','id','baseRevision','name'])||!validText(c.name,200,true))throw Error('invalid catalog rename');counter(c.baseRevision,'revision');return;
 case 'list.organize':
  if(!exact(c,['type','id','baseRevision','folderId']))throw Error('invalid list organization');counter(c.baseRevision,'revision');nullableId(c.folderId);return;
 case 'task.organize':
  if(!exact(c,['type','id','baseRevision','listId','sectionId','parentId','tagIds','dependsOn','sortKey']))throw Error('invalid task organization');
  counter(c.baseRevision,'revision');organization(c);return;
 case 'checklist.append':case 'checklist.create':
  if(!exact(c,['type','id','taskId','text','sortKey'])||!validText(c.text,1000,true)||!validRank(c.sortKey))throw Error('invalid checklist');
  uuid(c.taskId,'entity');return;
 case 'checklist.delete':
  if(!exact(c,['type','id','taskId','baseRevision']))throw Error('invalid checklist delete');uuid(c.taskId,'entity');counter(c.baseRevision,'revision');return;
 case 'checklist.edit':
  if(!exact(c,['type','id','baseRevision','text','done','sortKey'])||!validText(c.text,1000,true)||typeof c.done!=='boolean'||!validRank(c.sortKey))throw Error('invalid checklist edit');counter(c.baseRevision,'revision');return;
 case 'task.schedule':
  if(!exact(c,['type','id','baseRevision','start','deadline','durationMinutes']))throw Error('invalid task schedule');counter(c.baseRevision,'revision');timing(c);return;
 case 'reminder.create':
  if(!exact(c,['type','id','taskId','when']))throw Error('invalid reminder');uuid(c.taskId,'entity');validateReminderWhen(c.when);return;
 case 'reminder.edit':
  if(!exact(c,['type','id','baseRevision','when','enabled'])||typeof c.enabled!=='boolean')throw Error('invalid reminder');counter(c.baseRevision,'revision');validateReminderWhen(c.when);return;
 case 'task.completeBatch':{
  if(!exact(c,['type','id','baseRevision','others'])||!Array.isArray(c.others)||c.others.length<1||c.others.length>99)throw Error('invalid batch');
  counter(c.baseRevision,'revision');const seen=new Set([c.id]);for(const m of c.others){if(!exact(m,['id','baseRevision']))throw Error('invalid member');uuid(m.id,'entity');counter(m.baseRevision,'revision');if(seen.has(m.id))throw Error('duplicate batch member');seen.add(m.id)}return;
 }
 case 'task.create':
  if(!exact(c,['type','id','listId','title','notes','priority',...(Object.hasOwn(c,'parent')?['parent']:[]),...(Object.hasOwn(c,'initial')?['initial']:[])])||!validText(c.title,1000,true)||!validText(c.notes,100000)||!validPriority(c.priority))throw Error('invalid task');uuid(c.listId,'entity');if(Object.hasOwn(c,'initial')&&(!exact(c.initial,['durationMinutes','points','startDate',...(isRecord(c.initial)&&Object.hasOwn(c.initial,'sectionId')?['sectionId']:[]),...(isRecord(c.initial)&&Object.hasOwn(c.initial,'start')?['start']:[]),...(isRecord(c.initial)&&Object.hasOwn(c.initial,'tagIds')?['tagIds']:[]),...(isRecord(c.initial)&&Object.hasOwn(c.initial,'dependsOn')?['dependsOn']:[]),...(isRecord(c.initial)&&Object.hasOwn(c.initial,'deadlineDate')?['deadlineDate']:[])])||typeof c.initial.durationMinutes!=='number'||!Number.isInteger(c.initial.durationMinutes)||c.initial.durationMinutes<1||c.initial.durationMinutes>10080||!pointsValue(c.initial.points)||c.initial.startDate!==null&&!civilDay(c.initial.startDate)))throw Error('invalid initial task attributes');if(isRecord(c.initial)&&Object.hasOwn(c.initial,'start')){if(c.initial.startDate!==null)throw Error('ambiguous initial start');validateTemporal(c.initial.start)}if(isRecord(c.initial)&&Object.hasOwn(c.initial,'tagIds'))ids(c.initial.tagIds);if(isRecord(c.initial)&&Object.hasOwn(c.initial,'dependsOn')&&ids(c.initial.dependsOn).includes(c.id as EntityId))throw Error('invalid initial dependencies');if(isRecord(c.initial)&&Object.hasOwn(c.initial,'deadlineDate')&&!civilDay(c.initial.deadlineDate))throw Error('invalid initial deadline');if(isRecord(c.initial)&&Object.hasOwn(c.initial,'sectionId')){nullableId(c.initial.sectionId);if(Object.hasOwn(c,'parent'))throw Error('child inherits parent section')}if(Object.hasOwn(c,'parent')){if(!exact(c.parent,['id','revision'])||uuid(c.parent.id,'entity')===c.id)throw Error('invalid child parent');counter(c.parent.revision,'revision')}return;
 case 'task.patch':
  if(!exact(c,['type','id','baseRevision','patch'])||!isRecord(c.patch)||Object.keys(c.patch).length===0)throw Error('invalid task patch');
  counter(c.baseRevision,'revision');
  for(const [k,v] of Object.entries(c.patch)){
   switch(k){
    case 'title':if(!validText(v,1000,true))throw Error('invalid task patch title');break;
    case 'notes':if(!validText(v,100000))throw Error('invalid task patch notes');break;
    case 'priority':if(!validPriority(v))throw Error('invalid task patch priority');break;
    case 'start':case 'deadline':nullableTemporal(v);break;
    case 'durationMinutes':if(typeof v!=='number'||!Number.isInteger(v)||v<1||v>10080)throw Error('invalid task patch duration');break;
    case 'points':if(!pointsValue(v))throw Error('invalid task patch points');break;
    case 'executionHold':if(v!==null&&!validExecutionHold(v))throw Error('invalid execution hold');break;
    case 'taskPeriod':if(v!==null&&!validExecutionPeriod(v))throw Error('invalid execution period');break;
    case 'manualProgress':if(v!==null&&!validManualProgress(v))throw Error('invalid manual progress');break;
    default:throw Error('invalid task patch field');
   }
  }
  return;
 case 'task.edit':case 'task.undoEdit':
  if(!exact(c,['type','id','baseRevision','patch',...(c.type==='task.undoEdit'?['originalOperationId']:[])])||!isRecord(c.patch)||Object.keys(c.patch).length===0||Object.entries(c.patch).some(([k,v])=>k==='title'?!validText(v,1000,true):k==='notes'?!validText(v,100000):k==='priority'?!validPriority(v):true))throw Error('invalid edit');
  counter(c.baseRevision,'revision');if(c.type==='task.undoEdit')uuid(c.originalOperationId,'operation');return;
 case 'task.complete':case 'task.delete':case 'task.restore':case 'task.reopen':
  if(!exact(c,['type','id','baseRevision']))throw Error('invalid lifecycle command');counter(c.baseRevision,'revision');return;
 default:throw Error('unsupported command');
 }
}
export function validateOperation(v:unknown):asserts v is Operation{
 if(!exact(v,['protocolVersion','workspaceId','deviceId','generation','operationId','predecessor','command'])||v.protocolVersion!==PROTOCOL)throw Error('unsupported operation');
 uuid(v.workspaceId,'workspace');uuid(v.deviceId,'device');uuid(v.operationId,'operation');counter(v.generation,'revision');validateCommand(v.command);
 if(v.predecessor!==null){if(v.command.type==='template.instantiate'&&v.command.checklistIds||v.command.type==='transaction.apply'||v.command.type==='task.completeBatch'||v.command.type==='series.advance'||v.command.type==='focus.finishHabit'||v.command.type==='focus.advance'||v.command.type==='list.reorder'||v.command.type==='list.statusConfig'||v.command.type==='task.undoEdit'||v.command.type==='checklist.reorderWindow'||v.command.type==='section.migrateDelete')throw Error('batch requires confirmed inputs');if(!exact(v.predecessor,['operationId','entityRevision'])||v.predecessor.operationId===v.operationId)throw Error('invalid predecessor');uuid(v.predecessor.operationId,'operation');counter(v.predecessor.entityRevision,'revision');if(!('baseRevision' in v.command)||v.command.baseRevision!==v.predecessor.entityRevision)throw Error('predecessor revision mismatch')}
}
export function validateRow(v:unknown,space:WorkspaceId):asserts v is EntityRow{
 if(!isRecord(v)||v.workspaceId!==space)throw Error('row scope mismatch');
 uuid(v.id,'entity');counter(v.revision,'revision');
 if(typeof v.kind==='string'&&childTombstoneKinds.some(k=>k===v.kind)){if(!exact(v,['kind','id','workspaceId','revision'])||BigInt(v.revision as string)<2n)throw Error('invalid child tombstone');return}
 if(v.kind==='task-tombstone'){if(!exact(v,['kind','id','workspaceId','revision'])||BigInt(v.revision as string)<3n)throw Error('invalid task tombstone');return}
 if(v.kind==='smart-list'){
  if(!exact(v,['kind','id','workspaceId','revision','name','filter','archived'])||!validText(v.name,200,true)||typeof v.archived!=='boolean')throw Error('invalid smart list row');
  validateSmartFilter(v.filter);return;
 }
 if(v.kind==='calendar'){
  if(!exact(v,['kind','id','workspaceId','revision','title','start','end','archived'])||!validText(v.title,1000,true)||typeof v.archived!=='boolean')throw Error('invalid calendar row');validateCalendarRange(v.start,v.end);return;
 }
 if(v.kind==='template'){
  if(!exact(v,['kind','id','workspaceId','revision','name','listId','title','notes','priority','durationMinutes','points','archived',...(Object.hasOwn(v,'periodDays')?['periodDays']:[]),...(Object.hasOwn(v,'content')?['content']:[])])||!templateFields(v)||Object.hasOwn(v,'content')&&!templateContent(v.content)||!optionalPeriodDays(v,false)||typeof v.archived!=='boolean')throw Error('invalid template row');uuid(v.listId,'entity');return;
 }
 if(v.kind==='field'){
  if(!exact(v,['kind','id','workspaceId','revision','listId','name','fieldType','options','archived'])||!fieldDefinition(v)||typeof v.archived!=='boolean')throw Error('invalid field row');uuid(v.listId,'entity');return;
 }
 if(v.kind==='field-value'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','fieldId','value'])||!rawFieldValue(v.value))throw Error('invalid field value row');uuid(v.taskId,'entity');uuid(v.fieldId,'entity');return;
 }
 if(v.kind==='attachment'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','name','size','sha256','archived'])||!attachmentFields(v)||typeof v.archived!=='boolean')throw Error('invalid attachment row');uuid(v.taskId,'entity');return;
 }
 if(v.kind==='habit'){
  if(!exact(v,['kind','id','workspaceId','revision','name','mode','target','unit','archived',...(Object.hasOwn(v,'lifecycle')?['lifecycle']:[]),...(Object.hasOwn(v,'rhythm')?['rhythm']:[]),...(Object.hasOwn(v,'planning')?['planning']:[]),...(Object.hasOwn(v,'reminderTime')?['reminderTime']:[]),...(Object.hasOwn(v,'targetVersions')?['targetVersions']:[])])||!habitFields(v)||typeof v.archived!=='boolean'||Object.hasOwn(v,'lifecycle')&&!validHabitLifecycle(v.lifecycle,v.archived)||Object.hasOwn(v,'rhythm')&&!validHabitVersions(v.rhythm,true)||Object.hasOwn(v,'planning')&&!validHabitVersions(v.planning,false)||Object.hasOwn(v,'reminderTime')&&!validHabitReminderTime(v.reminderTime)||Object.hasOwn(v,'targetVersions')&&(v.mode!=='quantity'||!validHabitTargets(v.targetVersions)))throw Error('invalid habit row');return;
 }
 if(v.kind==='checkin'){
  if(!exact(v,['kind','id','workspaceId','revision','habitId','day','amount',...(Object.hasOwn(v,'targetAtRecord')?['targetAtRecord','targetRevision']:[]),...(Object.hasOwn(v,'journal')?['journal']:[])])||!civilDay(v.day)||!quantityValue(v.amount))throw Error('invalid checkin row');uuid(v.habitId,'entity');if(Object.hasOwn(v,'targetAtRecord')){if(!quantityValue(v.targetAtRecord)||v.targetAtRecord===0)throw Error('invalid historical habit target');counter(v.targetRevision,'revision')}if(Object.hasOwn(v,'journal')&&!validHabitJournal(v.journal,v.amount,counter(v.revision,'revision')))throw Error('invalid habit journal');return;
 }
 if(v.kind==='focus'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','ownerDeviceId','startedAt','endedAt','status',...(Object.hasOwn(v,'clock')?['clock']:[]),...(Object.hasOwn(v,'targetMinutes')?['targetMinutes']:[]),...(Object.hasOwn(v,'cycle')?['cycle']:[]),...(Object.hasOwn(v,'habitCredit')?['habitCredit']:[]),...(Object.hasOwn(v,'queuePlan')?['queuePlan']:[]),...(Object.hasOwn(v,'habitBinding')?['habitBinding']:[])])||Object.hasOwn(v,'targetMinutes')&&!focusTargetValid(v.targetMinutes)||Object.hasOwn(v,'cycle')&&!validFocusCycle(v.cycle,v.targetMinutes,v.queuePlan)||!instant(v.startedAt)||!civilDay(v.startedAt.slice(0,10))||typeof v.status!=='string'||!['running','finished','cancelled'].includes(v.status))throw Error('invalid focus row');
  nullableId(v.taskId);uuid(v.ownerDeviceId,'device');
  if(Object.hasOwn(v,'queuePlan')){if(!validFocusCycle(v.cycle,v.targetMinutes,v.queuePlan)||!validFocusQueuePlan(v.queuePlan,v.cycle.rounds,v.cycle.focusMinutes)||v.queuePlan.members[v.cycle.round-1].taskId!==v.taskId||(v.queuePlan.sessionId===v.id)!==(v.cycle.round===1&&v.cycle.phase==='focus'))throw Error('invalid focus queue row')}

  if(v.status==='running'?v.endedAt!==null:!instant(v.endedAt)||!civilDay(v.endedAt.slice(0,10))||v.endedAt<v.startedAt )throw Error('invalid focus duration');
  if(Object.hasOwn(v,'clock')&&!validFocusClock(v.clock,v.startedAt,v.endedAt,v.status))throw Error('invalid focus clock');
  if(v.status==='finished'){const ms=focusActiveMs(v as unknown as FocusRow);if(ms<60000||ms>86400000)throw Error('invalid focus duration')}
  if(Object.hasOwn(v,'habitBinding')&&(!validFocusHabitBinding(v.habitBinding,v.startedAt)||v.habitBinding.habitId===v.id))throw Error('invalid focus habit binding');
  if(Object.hasOwn(v,'habitCredit')){const c=v.habitCredit;if(v.status!=='finished'||v.cycle!==undefined&&(!validFocusCycle(v.cycle,v.targetMinutes,v.queuePlan)||v.cycle.phase!=='focus'||!Object.hasOwn(v,'habitBinding'))||!exact(c,['habitId','checkinId','day','minutes'])||!civilDay(c.day)||c.day<shiftDay(v.startedAt.slice(0,10),-1)||c.day>shiftDay(v.startedAt.slice(0,10),1)||!bounded(c.minutes,1,1440)||c.minutes!==Math.floor(focusActiveMs(v as unknown as FocusRow)/60000)||new Set([v.id,c.habitId,c.checkinId]).size!==3)throw Error('invalid focus habit credit');uuid(c.habitId,'entity');uuid(c.checkinId,'entity');if(validFocusHabitBinding(v.habitBinding,v.startedAt)&&(v.habitBinding.habitId!==c.habitId||v.habitBinding.day!==c.day))throw Error('invalid bound habit credit')}return;
 }
 if(v.kind==='series'){
  if(!exact(v,['kind','id','workspaceId','revision','listId','frequency','interval','startsOn','endsOn','title','notes','priority','archived',...(Object.hasOwn(v,'periodDays')?['periodDays']:[]),...(Object.hasOwn(v,'options')?['options']:[])])||!seriesFields(v)||!optionalPeriodDays(v,false)||typeof v.archived!=='boolean')throw Error('invalid series row');uuid(v.listId,'entity');return;
 }
 if(v.kind==='reward'){
  if(!exact(v,['kind','id','workspaceId','revision','name','cost','archived'])||!validText(v.name,100,true)||!positivePoints(v.cost)||typeof v.archived!=='boolean')throw Error('invalid reward row');return;
 }
 if(v.kind==='redemption'){
  if(!exact(v,['kind','id','workspaceId','revision','rewardId','name','cost','createdAt','refundedAt'])||!validText(v.name,100,true)||!positivePoints(v.cost)||!instant(v.createdAt)||v.refundedAt!==null&&(!instant(v.refundedAt)||v.refundedAt<v.createdAt))throw Error('invalid redemption row');uuid(v.rewardId,'entity');return;
 }
 if(v.kind==='folder'||v.kind==='tag'||v.kind==='list'||v.kind==='section'){
  const fields=['kind','id','workspaceId','revision','name',...(v.kind==='list'?['folderId',...(Object.hasOwn(v,'statusConfig')?['statusConfig']:[]),...(Object.hasOwn(v,'color')||Object.hasOwn(v,'icon')?['color','icon']:[])]:v.kind==='section'?['listId']:Object.hasOwn(v,'color')?['color']:[])];
  if(!exact(v,fields)||!validText(v.name,200,true))throw Error('invalid catalog row');
  if((v.kind==='folder'||v.kind==='tag')&&Object.hasOwn(v,'color')&&!validCatalogColor(v.color))throw Error('invalid catalog color');
  if(v.kind==='list'){if((Object.hasOwn(v,'color')||Object.hasOwn(v,'icon'))&&!validListAppearance({color:v.color,icon:v.icon}))throw Error('invalid list appearance');nullableId(v.folderId);if(Object.hasOwn(v,'statusConfig'))validateStatusConfig(v.statusConfig)}if(v.kind==='section')uuid(v.listId,'entity');return;
 }
 if(v.kind==='reminder'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','when','enabled'])||typeof v.enabled!=='boolean')throw Error('invalid reminder row');
  uuid(v.taskId,'entity');validateReminderWhen(v.when);return;
 }
 if(v.kind==='checklist'){
  if(!exact(v,['kind','id','workspaceId','revision','taskId','text','done','sortKey'])||!validText(v.text,1000,true)||typeof v.done!=='boolean'||!validRank(v.sortKey))throw Error('invalid checklist row');
  uuid(v.taskId,'entity');return;
 }
 if(v.kind!=='task'||!exact(v,['kind','id','workspaceId','revision','listId','sectionId','parentId','tagIds','dependsOn','sortKey','start','deadline','durationMinutes','occurrence','points','title','notes','priority','status','completedAt','deletedAt','createdAt','updatedAt',...(Object.hasOwn(v,'manualProgress')?['manualProgress']:[]),...(Object.hasOwn(v,'taskPeriod')?['taskPeriod']:[]),...(Object.hasOwn(v,'executionHold')?['executionHold']:[]),...(Object.hasOwn(v,'plan')?['plan']:[]),...(Object.hasOwn(v,'stage')?['stage']:[]),...(Object.hasOwn(v,'customStage')?['customStage']:[])])||Object.hasOwn(v,'manualProgress')&&!validManualProgress(v.manualProgress)||!validText(v.title,1000,true)||!validText(v.notes,100000)||!validPriority(v.priority)||!instant(v.createdAt)||!instant(v.updatedAt)||v.updatedAt<v.createdAt)throw Error('invalid task row');
 if(Object.hasOwn(v,'executionHold')&&!validExecutionHold(v.executionHold))throw Error('invalid execution hold');
 if(Object.hasOwn(v,'taskPeriod')&&!validExecutionPeriod(v.taskPeriod))throw Error('invalid execution period');
 if(Object.hasOwn(v,'plan'))validateTaskPlan(v.plan);
 if(Object.hasOwn(v,'stage')&&v.stage!=='doing')throw Error('invalid pending stage');
 if(Object.hasOwn(v,'customStage')&&(!exact(v.customStage,['listId','id'])||v.customStage.listId!==v.listId||!customStatusId(v.customStage.id)))throw Error('invalid custom binding');

 organization(v);timing(v);if(!pointsValue(v.points))throw Error('invalid task points');
 if(v.occurrence!==null){if(!exact(v.occurrence,['seriesId','day','ruleRevision','mode','previousId','completedOn'])||!civilDay(v.occurrence.day)||!['fixed','completion'].includes(String(v.occurrence.mode))||typeof v.occurrence.mode!=='string'||v.occurrence.mode==='fixed'&&(v.occurrence.previousId!==null||v.occurrence.completedOn!==null)||v.occurrence.completedOn!==null&&!civilDay(v.occurrence.completedOn)||v.occurrence.previousId===v.id)throw Error('invalid occurrence');uuid(v.occurrence.seriesId,'entity');nullableId(v.occurrence.previousId);counter(v.occurrence.ruleRevision,'revision');if(v.occurrence.mode==='completion'&&(v.status==='completed'&&v.occurrence.completedOn===null||v.status==='pending'&&v.occurrence.completedOn!==null))throw Error('invalid completion occurrence lifecycle')}
 if(v.status==='pending'?(v.completedAt!==null||v.deletedAt!==null):v.status==='completed'?(!instant(v.completedAt)||v.deletedAt!==null):v.status==='deleted'?(!instant(v.deletedAt)||v.completedAt!==null&&!instant(v.completedAt)):true)throw Error('invalid lifecycle');
 if(v.completedAt!==null&&((v.completedAt as string)<v.createdAt||(v.completedAt as string)>v.updatedAt)||v.deletedAt!==null&&((v.deletedAt as string)<v.createdAt||(v.deletedAt as string)>v.updatedAt))throw Error('invalid lifecycle timestamp');
}
export function validateCommit(v:unknown,space:WorkspaceId,from:Cursor):asserts v is Commit{
 if(!exact(v,['workspaceId','from','to','changes'])||v.workspaceId!==space||v.from!==from||counter(v.to,'cursor')!==nextCounter(from,'cursor')||!Array.isArray(v.changes)||v.changes.length===0||v.changes.length>1000)throw Error('invalid commit');
 const seen=new Set<string>();for(const row of v.changes){validateRow(row,space);if(seen.has(row.id))throw Error('duplicate change');seen.add(row.id)}
}
