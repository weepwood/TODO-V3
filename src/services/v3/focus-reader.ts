import {canonical,habitCanRecord,HABIT_JOURNAL_LIMIT,uuid,validFocusHabitBinding} from '../../core/v3/contracts.ts';
import type {Command,DeviceId,EntityId,EntityRow,FocusRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {focusCycleDue,focusNextStage} from '../../core/v3/life-domain.ts';
import {lookupEntity} from './entity-record.ts';
import {get} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import type {WorkspaceRead,ViewMeta} from './workspace-read.ts';

type Advance=Extract<Command,{type:'focus.advance'}>;
type CycleTimer=FocusRow&Required<Pick<FocusRow,'cycle'|'targetMinutes'>>;

async function unlocked(t:RecordTransaction,id:EntityId){
 return await t.get('tail:'+id)===undefined&&await t.get('batch-lock:'+id)===undefined;
}

async function runningFocus(t:RecordTransaction,space:WorkspaceId){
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
  if(!await unlocked(t,id))return false;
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

async function cycleCredit(t:RecordTransaction,row:CycleTimer):Promise<Advance['credit']|null>{
 if(!row.habitBinding||row.cycle.phase!=='focus')return undefined;
 const {habitId,day}=row.habitBinding;
 const h=await lookupEntity(t,habitId,row.workspaceId);
 if(h?.kind!=='habit'||h.mode!=='quantity'||h.unit!=='分钟'||!habitCanRecord(h,day)||!await unlocked(t,habitId))return null;
 const r=await dailyCheckin(t,row.workspaceId,habitId,day);
 if(r&&(r.amount>1000000000-row.targetMinutes||(r.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT||!await unlocked(t,r.id)))return null;
 return {habitId,day,habitRevision:h.revision,checkinId:r?.id??uuid(crypto.randomUUID(),'entity'),checkinRevision:r?.revision??null};
}

export function createFocusReader(space:WorkspaceId,device:DeviceId,read:WorkspaceRead,meta:ViewMeta){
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
  const confirmed=await lookupEntity(t,row.id,space,'confirmed:');
  if(!confirmed||canonical(confirmed)!==canonical(row)||!await unlocked(t,row.id))return null;
  const related=await queueTasks(t,row);
  if(!related)return null;
  const next=focusNextStage(row,id=>related.get(id)),stamp=new Date(now).toISOString();
  if(stamp.length!==24||next&&row.habitBinding&&!validFocusHabitBinding(row.habitBinding,stamp))return null;
  const credit=await cycleCredit(t,row);
  if(credit===null)return null;
  const command:Advance={type:'focus.advance',id:row.id,baseRevision:row.revision,at:stamp,nextId:next?nextId:null,...(credit?{credit}:{})};
  return {viewVersion,command};
 });
 return {focusClockState,focusCycleCandidate};
}
