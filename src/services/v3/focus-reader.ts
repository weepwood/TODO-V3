import {counter,habitCanRecord,HABIT_JOURNAL_LIMIT,uuid,validFocusHabitBinding} from '../../core/v3/contracts.ts';
import type {Command,Cursor,DeviceId,EntityId,EntityRow,FocusRow,HabitRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {focusCycleDue,focusNextStage} from '../../core/v3/life-domain.ts';
import {lookupEntity,entityUnlocked,confirmedUnlocked} from './entity-record.ts';
import {get} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {shiftDay} from '../../core/v3/planning.ts';
import {viewIndex} from './view-projection.ts';
import {readAtVersion,type ReportRows,type WorkspaceRead,type ViewMeta} from './workspace-read.ts';

type Advance=Extract<Command,{type:'focus.advance'}>;
type CycleTimer=FocusRow&Required<Pick<FocusRow,'cycle'|'targetMinutes'>>;

export async function runningFocus(t:RecordTransaction,space:WorkspaceId){
 const id=await get<EntityId>(t,'view-business:focus:running');
 if(id===undefined)return null;
 const row=await lookupEntity(t,id,space);
 if(row?.kind!=='focus'||row.status!=='running')throw Error('invalid focus index');
 return row;
}

function ownedCycle(row:FocusRow|null,device:DeviceId):row is CycleTimer{
 return !!row?.cycle&&!!row.targetMinutes&&row.ownerDeviceId===device;
}

// Shared prerequisites have a single value and lock check in this read.
// Never reuse this map across transactions, even for the same clock tick.
async function queueTasks(t:RecordTransaction,row:CycleTimer){
 const related=new Map<EntityId,EntityRow|undefined>();
 async function load(id:EntityId){
  if(related.has(id))return true;
  if(!await entityUnlocked(t,id))return false;
  related.set(id,await lookupEntity(t,id,row.workspaceId));
  return true;
 }
 const ids=new Set<EntityId>();
 if(row.taskId)ids.add(row.taskId);
 if(row.queuePlan&&row.cycle.round<row.cycle.rounds)ids.add(row.queuePlan.members[row.cycle.round].taskId);
 for(const id of ids){
  if(!await load(id))return null;
  const task=related.get(id);
  if(row.queuePlan&&task?.kind==='task'){
   for(const dep of task.dependsOn)if(!await load(dep))return null;
  }
 }
 return related;
}

async function dailyCheckin(t:RecordTransaction,space:WorkspaceId,habitId:EntityId,day:string){
 const id=await get<EntityId>(t,'view-business:checkin:'+habitId+':'+day);
 if(id===undefined)return null;
 const record=await lookupEntity(t,id,space);
 if(record?.kind!=='checkin'||record.habitId!==habitId||record.day!==day)throw Error('invalid focus habit checkin');
 return record;
}

function minuteHabit(row:EntityRow|undefined,day:string):row is HabitRow{
 return row?.kind==='habit'&&row.mode==='quantity'&&row.unit==='分钟'&&habitCanRecord(row,day);
}

async function habitChoice(t:RecordTransaction,habit:HabitRow,day:string){
 const checkin=await dailyCheckin(t,habit.workspaceId,habit.id,day);
 const ready=await entityUnlocked(t,habit.id)&&(!checkin||await entityUnlocked(t,checkin.id));
 return {habit,checkin,ready};
}

async function cycleCredit(t:RecordTransaction,row:CycleTimer):Promise<Advance['credit']|null>{
 if(!row.habitBinding||row.cycle.phase!=='focus')return undefined;
 const {habitId,day}=row.habitBinding;
 const h=await lookupEntity(t,habitId,row.workspaceId);
 if(!minuteHabit(h,day)||!await entityUnlocked(t,habitId))return null;
 const r=await dailyCheckin(t,row.workspaceId,habitId,day);
 if(r&&(r.amount>1000000000-row.targetMinutes||(r.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT||!await entityUnlocked(t,r.id)))return null;
 return {habitId,day,habitRevision:h.revision,checkinId:r?.id??uuid(crypto.randomUUID(),'entity'),checkinRevision:r?.revision??null};
}

export function createFocusReader(space:WorkspaceId,device:DeviceId,read:WorkspaceRead,meta:ViewMeta,reportRows:ReportRows){
 // The timer banner and its controls need one fenced lookup, not an entire
 // page of focus history, its task catalog and the points ledger.
 const focusStatus=(expected:Cursor,selection:EntityId|null=null,signal?:AbortSignal)=>{
  counter(expected,'cursor');
  if(selection!==null)uuid(selection,'entity');
  return readAtVersion(read,meta,expected,signal)(async t=>{
   const timer=await runningFocus(t,space);
   const taskId=timer?timer.taskId:selection;
   const row=taskId?await lookupEntity(t,taskId,space):null;
   const bindable=row?.kind==='task'&&(timer?row.status!=='deleted':row.status==='pending');
   const task=bindable?{id:row.id,title:row.title}:null;
   return {viewVersion:expected,timer,task,own:timer?.ownerDeviceId===device};
  });
 };

 const focusClockState=()=>read(async t=>{
  const row=await runningFocus(t,space);
  if(!ownedCycle(row,device))return null;
  const due=focusCycleDue(row);
  return due===null?null:{id:row.id,revision:row.revision,due};
 });

 const focusCycleCandidate=(now:number,nextId:EntityId)=>read(async t=>{
  if(!Number.isSafeInteger(now)||!Number.isFinite(new Date(now).getTime()))throw Error('invalid focus clock');
  uuid(nextId,'entity');
  const {viewVersion}=await meta(t),row=await runningFocus(t,space);
  if(!ownedCycle(row,device)||focusCycleDue(row,now)===null)return null;
  if(!await confirmedUnlocked(t,row))return null;
  const related=await queueTasks(t,row);
  if(!related)return null;
  const next=focusNextStage(row,id=>related.get(id)),stamp=new Date(now).toISOString();
  if(stamp.length!==24||next&&row.habitBinding&&!validFocusHabitBinding(row.habitBinding,stamp))return null;
  const credit=await cycleCredit(t,row);
  if(credit===null)return null;
  const command:Advance={type:'focus.advance',id:row.id,baseRevision:row.revision,at:stamp,nextId:next?nextId:null,...(credit?{credit}:{})};
  return {viewVersion,command};
 });

 async function focusHabitOptions(focusId:EntityId|null,day:string,expected:Cursor,text:string,signal?:AbortSignal){
  if(focusId!==null)uuid(focusId,'entity');
  counter(expected,'cursor');
  if(!civilDay(day)||typeof text!=='string'||text.length>200)throw Error('invalid focus habit query');
  const needle=text.trim().normalize('NFC').toLocaleLowerCase();
  const matches=(h:HabitRow)=>minuteHabit(h,day)&&h.name.normalize('NFC').toLocaleLowerCase().includes(needle);
  const load=readAtVersion(read,meta,expected,signal);
  const {fence,bound}=await load(async t=>{
   const timer=await runningFocus(t,space);
   if(focusId===null)return {fence:!timer,bound:null};
   if(!timer||timer.id!==focusId||timer.ownerDeviceId!==device||timer.cycle)throw Error('当前计时不可联动习惯');
   const start=timer.startedAt.slice(0,10);
   if(timer.habitBinding&&day!==timer.habitBinding.day||day<shiftDay(start,-1)||day>shiftDay(start,1))throw Error('invalid focus habit day');
   const fence=await entityUnlocked(t,timer.id),habitId=timer.habitBinding?.habitId;
   if(!habitId)return {fence,bound:null};

   // A binding is exclusive. Check its directory entry and record together
   // with the running timer, even when the search would hide this habit.
   const habit=await lookupEntity(t,habitId,space);
   const index=habit?.kind==='habit'?viewIndex(habit):null;
   if(habit?.kind!=='habit'||!index||await get<EntityId>(t,index)!==habitId)throw Error('invalid bound habit index');
   return {fence,bound:matches(habit)?[await habitChoice(t,habit,day)]:[]};
  });
  if(bound!==null)return {viewVersion:expected,day,fence,rows:bound,matched:bound.length};

  const selected:HabitRow[]=[];
  let scanned=0,matched=0;
  for await(const h of reportRows('view-kind:habit:',expected,signal)){
   if(++scanned>10000)throw Error('习惯选择超过10000项预算');
   if(h.kind!=='habit')throw Error('invalid habit index');
   if(!matches(h))continue;
   matched++;
   if(selected.length<100)selected.push(h);
  }

  // Count all matches but only load check-ins for the visible options.
  const rows:Awaited<ReturnType<typeof habitChoice>>[]=[];
  for(let i=0;i<selected.length;i+=25){
   const page=selected.slice(i,i+25);
   await load(async t=>{
    for(const habit of page)rows.push(await habitChoice(t,habit,day));
   });
  }
  await load(async()=>{});
  return {viewVersion:expected,day,fence,rows,matched};
 }
 return {focusStatus,focusClockState,focusCycleCandidate,focusHabitOptions};
}
