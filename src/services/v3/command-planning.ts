import {lookupEntity} from './entity-record.ts';
import {get} from './record-json.ts';
import {listIndex,childIndex,lifecycleIndex,wallet,writeView} from './view-projection.ts';
import {invalidStatusBinding} from '../../core/v3/task-status.ts';
import type {StatusConfig} from '../../core/v3/contracts.ts';
import {uuid} from '../../core/v3/contracts.ts';
import type {Command,DeviceId,EntityId,EntityRow,WorkspaceId,TaskRow} from '../../core/v3/contracts.ts';
import {businessKey,requestedBusinessKey} from '../../core/v3/life-domain.ts';
import {decide,commandTargets} from '../../core/v3/task-domain.ts';
import type {RecordTransaction} from './record-store.ts';

// Commands and their replay must read the same validated dependencies from
// the caller's transaction. Member writes stay inside an overlay until the
// domain accepts the entire transaction.
export async function affectedStatusTasks(t:RecordTransaction,space:WorkspaceId,listId:EntityId,config:StatusConfig){
  const prefix='view-list:'+listId+':',affected:TaskRow[]=[];let after:string|undefined,examined=0;
  for(;;){
   const keys=await t.scan(prefix,201,after);
   for(const [k,raw] of keys.slice(0,200)){
    if(++examined>10000)return null;
    const row=await lookupEntity(t,uuid(JSON.parse(raw),'entity'),space);
    if(row?.kind!=='task'||listIndex(row)!==k)throw Error('invalid status list index');
    if(invalidStatusBinding(row,config)){affected.push(row);if(affected.length>100)return null}
   }
   if(keys.length<=200)return affected;after=keys[199][0];
  }
 }
export async function checklistTail(t:RecordTransaction,id:EntityId,space:WorkspaceId):Promise<string|null|undefined>{
 const prefix='view-child:'+id+':checklist:';let after:string|undefined,examined=0,last:readonly [string,string]|undefined;
 for(;;){
  const page=await t.scan(prefix,201,after);
  for(const pair of page.slice(0,200)){if(++examined>10000)return undefined;last=pair}
  if(page.length<=200)break;after=page[199][0];
 }
 if(!last)return null;
 const row=await lookupEntity(t,uuid(JSON.parse(last[1]),'entity'),space);
 if(row?.kind!=='checklist'||row.taskId!==id||childIndex(row)!==last[0])throw Error('invalid checklist tail');
 return row.sortKey;
}
// Includes completed and deleted rows; never infer membership from a page.
export async function sectionMembers(t:RecordTransaction,space:WorkspaceId,listId:EntityId,sectionId:EntityId,limit:number){
 const prefix='view-list:'+listId+':',members:TaskRow[]=[];
 let after:string|undefined,examined=0;
 for(;;){
  const page=await t.scan(prefix,201,after);
  for(const [k,raw] of page.slice(0,200)){
   if(++examined>10000)return undefined;
   const id=uuid(JSON.parse(raw),'entity'),r=await lookupEntity(t,id,space);
   if(r?.kind!=='task'||listIndex(r)!==k)throw Error('invalid list index');
   if(r.sectionId===sectionId){members.push(r);if(members.length>=limit)return members}
  }
  if(page.length<=200)return members;
  after=page[199][0];
 }
}
async function commandContext(t:RecordTransaction,c:Command,space:WorkspaceId){
 const found=new Map<EntityId,EntityRow>();
 const load=async(id:EntityId)=>{
  if(found.has(id))return found.get(id);
  const row=await lookupEntity(t,id,space);
  if(row)found.set(id,row);
  return row;
 };
 for(const id of commandTargets(c))await load(id);
 if(c.type==='template.create'||c.type==='template.edit'||c.type==='field.create')await load(c.listId);
 if(c.type==='template.create'||c.type==='template.edit'){const row=found.get(c.id),content=c.content===undefined&&row?.kind==='template'?row.content:c.content;for(const id of content?.tagIds??[])await load(id)}
 if(c.type==='template.instantiate'){const r=await load(c.templateId);if(r?.kind==='template'){await load(c.instance?.listId??r.listId);for(const id of r.content?.tagIds??[])await load(id)}}
 if(c.type==='field-value.create'){await load(c.fieldId);await load(c.taskId)}
 if(c.type==='field-value.edit'){const r=found.get(c.id);if(r?.kind==='field-value'){await load(r.fieldId);await load(r.taskId)}}
 if(c.type==='smart-list.create'||c.type==='smart-list.edit'){if(c.filter.listId)await load(c.filter.listId);if(c.filter.tagId)await load(c.filter.tagId)}
 if(c.type==='attachment.create')await load(c.taskId);
 if(c.type==='attachment.archive'){const r=found.get(c.id);if(r?.kind==='attachment')await load(r.taskId)}
 if(c.type==='task.create'||c.type==='section.create'||c.type==='series.create'||c.type==='series.edit')await load(c.listId);
 if(c.type==='task.create'&&c.parent)await load(c.parent.id);
 if(c.type==='task.create'&&c.initial?.sectionId)await load(c.initial.sectionId);
 if(c.type==='task.create')for(const id of [...(c.initial?.tagIds??[]),...(c.initial?.dependsOn??[])])await load(id);
 if(c.type==='habit.checkin')await load(c.habitId);
 if(c.type==='habit.correct'||c.type==='habit.increment'||c.type==='habit.logAdjust'){const r=found.get(c.id);if(r?.kind==='checkin')await load(r.habitId)}
 const loadFocusTask=async(id:EntityId)=>{const row=await load(id);if(row?.kind==='task')for(const dep of row.dependsOn)await load(dep)};
 if(c.type==='focus.start'){if(c.habitBinding)await load(c.habitBinding.habitId);if(c.taskId)await loadFocusTask(c.taskId);for(const m of c.queuePlan?.members??[])await loadFocusTask(m.taskId)}
 if(c.type==='focus.advance'){const row=found.get(c.id);if(row?.kind==='focus'&&row.taskId)await loadFocusTask(row.taskId);if(row?.kind==='focus'&&row.queuePlan&&row.cycle&&row.cycle.round<row.cycle.rounds)await loadFocusTask(row.queuePlan.members[row.cycle.round].taskId)}

 if(c.type==='series.materialize'){const r=await load(c.seriesId);if(r?.kind==='series')await load(r.listId)}
 if(c.type==='series.advance'){const task=found.get(c.id);if(task?.kind==='task'&&task.occurrence){const r=await load(task.occurrence.seriesId);if(r?.kind==='series')await load(r.listId);for(const id of task.dependsOn)await load(id)}}
 if(c.type==='reward.redeem')await load(c.rewardId);
 if(c.type==='list.organize'&&c.folderId)await load(c.folderId);
 if(c.type==='checklist.append'||c.type==='checklist.delete'||c.type==='checklist.create'||c.type==='reminder.create')await load(c.taskId);
 if(c.type==='checklist.edit'||c.type==='reminder.edit'){const r=found.get(c.id);if(r?.kind==='checklist'||r?.kind==='reminder')await load(r.taskId)}
 if(c.type==='task.complete'||c.type==='task.completeBatch')for(const id of commandTargets(c)){
  const r=found.get(id);if(r?.kind==='task')for(const d of r.dependsOn)await load(d);
 }
 if(c.type==='task.stage'){const r=found.get(c.id);if(r?.kind==='task')await load(r.listId)}
 if(c.type==='task.organize'){
  for(const id of [c.listId,...(c.sectionId?[c.sectionId]:[]),...c.tagIds])await load(id);
  const queue=[...(c.parentId?[c.parentId]:[]),...c.dependsOn],seen=new Set<EntityId>([c.id]);
  for(let i=0;i<queue.length;i++){const id=queue[i];if(seen.has(id))continue;seen.add(id);const r=await load(id);if(r?.kind==='task')queue.push(...(r.parentId?[r.parentId]:[]),...r.dependsOn)}
 }
 const business=new Map<string,EntityRow>(),k=c.type==='focus.advance'&&c.credit?'checkin:'+c.credit.habitId+':'+c.credit.day:c.type==='focus.finishHabit'?'checkin:'+c.habitId+':'+c.day:requestedBusinessKey(c,id=>found.get(id));
 if(k){
  const id=await get<EntityId>(t,'view-business:'+k);
  if(id!==undefined){
   const r=await load(id);
   if(!r||businessKey(r)!==k)throw Error('invalid business index');
   business.set(k,r);
  }
 }
 let listMembers:EntityId[]|undefined;
 if(c.type==='section.delete'||c.type==='section.migrateDelete'){
  const section=found.get(c.id);
  if(section?.kind==='section')listMembers=(await sectionMembers(t,space,section.listId,section.id,c.type==='section.delete'?1:101))?.map(r=>r.id);
 }
 if(c.type==='list.statusConfig'){listMembers=(await affectedStatusTasks(t,space,c.id,c.config))?.map(r=>r.id)}
 if(c.type==='checklist.reorderWindow'){
  const prefix='view-child:'+c.id+':checklist:',left=c.left?found.get(c.left.id):null;
  const after=left?childIndex(left):undefined;
  if(!c.left||after?.startsWith(prefix)){
   if(after&&await get(t,after)!==c.left?.id)throw Error('invalid checklist left boundary');
   const scanned=await t.scan(prefix,51,after??undefined);
   const right=c.right?found.get(c.right.id):null;
   const rightKey=right?childIndex(right):null;
   const boundary=scanned.findIndex(([k])=>k===rightKey);
   if(boundary>=0&&JSON.parse(scanned[boundary][1])!==c.right?.id)throw Error('invalid checklist right boundary');
   if(c.right?boundary>=0:scanned.length<=50){
    listMembers=[];
    for(const [k,raw] of c.right?scanned.slice(0,boundary):scanned){
     const id=uuid(JSON.parse(raw),'entity'),r=await load(id);if(!r||childIndex(r)!==k)throw Error('invalid checklist window index');listMembers.push(id);
    }
   }
  }
 }
 if(c.type==='list.reorder'){
  const prefix='view-active:'+c.id+':';
  listMembers=[];
  for(const [k,raw] of await t.scan(prefix,101)){
   const id=uuid(JSON.parse(raw),'entity'),r=await load(id);
   if(!r||lifecycleIndex(r)!==k)throw Error('invalid active index');listMembers.push(id);
  }
 }
 return {found,business,listMembers,tailRank:c.type==='checklist.append'?await checklistTail(t,c.taskId,space):undefined,balance:c.type==='reward.redeem'?await wallet(t):0};
}
// Plan against a transaction-local overlay. Nothing is written to the
// durable projection until every member has succeeded, including on replay.
export async function planCommand(t:RecordTransaction,c:Command,space:WorkspaceId,at:string,device:DeviceId){
 const leaf=async(tx:RecordTransaction,command:Command)=>{
  const {found,business,balance,listMembers,tailRank}=await commandContext(tx,command,space);
  return {decision:decide(command,space,id=>found.get(id),at,device,k=>business.get(k),balance,listMembers,tailRank),original:found.get(command.id)};
 };
 if(c.type!=='transaction.apply')return leaf(t,c);
 const writes=new Map<string,string|undefined>(),rows:EntityRow[]=[];
 const overlay:RecordTransaction={
  async get(k){return writes.has(k)?writes.get(k):t.get(k)},
  async put(k,v){writes.set(k,v)},
  async remove(k){writes.set(k,undefined)},
  async scan(){throw Error('unbounded transaction member')}
 };
 // The validated transaction is anchored to its first, unique member.
 let original:EntityRow|undefined;
 for(const member of c.commands){
  const {decision,original:before}=await leaf(overlay,member);
  if(member.id===c.id)original=before;
  if(decision.status!=='accepted')return {decision,original};
  for(const row of decision.rows){
   if(row.id!==member.id)throw Error('unexpected transaction target');
   await writeView(overlay,row);rows.push(row);
  }
 }
 return {decision:{status:'accepted' as const,rows},original};
}
