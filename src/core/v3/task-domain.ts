import {statusOptions,invalidStatusBinding} from './task-status.ts';
import {initialRanks} from '../data/record-order.ts';
import {counter,nextCounter,validateCommand,validateRow,instant,emptyOrganization,emptyTiming,canonical} from './contracts.ts';
import type {Command,EntityRow,EntityId,WorkspaceId,TaskRow,DeviceId} from './contracts.ts';
import {extensionDecision} from './extension-domain.ts';
import {validFieldValue} from './contracts.ts';
import {lifeDecision} from './life-domain.ts';
import type {BusinessLookup} from './life-domain.ts';
export type Decision={status:'accepted';rows:EntityRow[]}|{status:'conflict'|'rejected';reason:string};
export type Lookup=(id:EntityId)=>EntityRow|undefined;
const links=(r:TaskRow)=>r.parentId?[r.parentId,...r.dependsOn]:r.dependsOn;
export const commandTargets=(c:Command)=>c.type==='focus.advance'&&c.credit?[c.id,c.credit.checkinId,c.credit.habitId,...(c.nextId?[c.nextId]:[])]:c.type==='focus.finishHabit'?[c.id,c.checkinId,c.habitId]:c.type==='transaction.apply'?c.commands.map(m=>m.id):c.type==='template.instantiate'&&c.checklistIds?[c.id,...c.checklistIds]:c.type==='checklist.reorderWindow'?[c.id,...c.members.map(m=>m.id),...(c.left?[c.left.id]:[]),...(c.right?[c.right.id]:[])]:(c.type==='list.reorder'||c.type==='list.statusConfig'||c.type==='section.migrateDelete')?[c.id,...c.members.map(m=>m.id)]:c.type==='task.completeBatch'?[c.id,...c.others.map(m=>m.id)]:(c.type==='series.advance'||c.type==='focus.advance')&&c.nextId?[c.id,c.nextId]:[c.id];
export const multiEntityCommand=(c:Command)=>c.type==='template.instantiate'&&!!c.checklistIds||c.type==='transaction.apply'||c.type==='task.completeBatch'||c.type==='series.advance'||c.type==='focus.advance'||c.type==='focus.finishHabit'||c.type==='list.reorder'||c.type==='list.statusConfig'||c.type==='checklist.reorderWindow'||c.type==='section.migrateDelete';
/** Check references and both relation kinds together, including deleted rows.
 * Iterative traversal avoids call-stack overflow. Deleted targets remain
 * addressable; creating new links to a deleted task is prohibited separately.
 */
export const entityReferences=(r:EntityRow):EntityId[]=>r.kind==='task'?[r.listId,...(r.sectionId?[r.sectionId]:[]),...(r.parentId?[r.parentId]:[]),...r.tagIds,...r.dependsOn,...(r.occurrence?[r.occurrence.seriesId,...(r.occurrence.previousId?[r.occurrence.previousId]:[])]:[])]:r.kind==='smart-list'?[...(r.filter.listId?[r.filter.listId]:[]),...(r.filter.tagId?[r.filter.tagId]:[])]:r.kind==='list'?(r.folderId?[r.folderId]:[]):r.kind==='template'?[r.listId,...(r.content?.tagIds??[])]:r.kind==='section'||r.kind==='series'||r.kind==='field'?[r.listId]:r.kind==='field-value'?[r.taskId,r.fieldId]:r.kind==='checklist'||r.kind==='reminder'||r.kind==='attachment'?[r.taskId]:r.kind==='checkin'?[r.habitId,...(r.journal?.entries.filter(e=>e.kind==='focus').map(e=>e.source as EntityId)??[])]:r.kind==='focus'?[...(r.taskId?[r.taskId]:[]),...(r.habitCredit?[r.habitCredit.habitId,r.habitCredit.checkinId]:[]),...(r.queuePlan?[r.queuePlan.sessionId]:[]),...(r.habitBinding?[r.habitBinding.habitId]:[])]:r.kind==='redemption'?[r.rewardId]:[];
export function directRelationshipError(row:EntityRow,lookup:Lookup):string|null{
 const kind=(id:EntityId,k:EntityRow['kind'])=>{const r=lookup(id);return r?.kind===k&&r.workspaceId===row.workspaceId};
 if(row.kind==='smart-list')return row.filter.listId&&!kind(row.filter.listId,'list')?'list-not-found':row.filter.tagId&&!kind(row.filter.tagId,'tag')?'tag-not-found':null;
 if(row.kind==='template'||row.kind==='field')return !kind(row.listId,'list')?'list-not-found':row.kind==='template'&&row.content?.tagIds.some(id=>!kind(id,'tag'))?'tag-not-found':null;
 if(row.kind==='attachment')return !kind(row.taskId,'task')?'task-not-found':null;
 if(row.kind==='field-value'){const f=lookup(row.fieldId);return !kind(row.taskId,'task')||f?.kind!=='field'||f.workspaceId!==row.workspaceId||!validFieldValue(f,row.value)?'invalid-field-reference':null}
 if(row.kind==='series')return !kind(row.listId,'list')?'list-not-found':null;
 if(row.kind==='checkin'){
  const h=lookup(row.habitId);
  if(h?.kind!=='habit'||h.workspaceId!==row.workspaceId||h.mode==='binary'&&(row.amount>1||row.journal!==undefined||row.targetAtRecord!==undefined&&row.targetAtRecord!==1)||row.targetRevision!==undefined&&BigInt(row.targetRevision)>BigInt(h.revision))return 'invalid-habit-reference';
  for(const e of row.journal?.entries??[]){if(e.kind!=='focus')continue;const f=lookup(e.source as EntityId);if(f?.kind!=='focus'||f.workspaceId!==row.workspaceId||f.habitCredit?.checkinId!==row.id||f.habitCredit.habitId!==row.habitId||f.habitCredit.day!==row.day||f.habitCredit.minutes!==e.delta)return 'invalid-habit-journal-focus-reference'}
  return null;
 }
 if(row.kind==='focus'){
  if(row.taskId&&!kind(row.taskId,'task'))return 'task-not-found';
  if(row.queuePlan&&row.id!==row.queuePlan.sessionId){
   const root=lookup(row.queuePlan.sessionId);
   if(root?.kind!=='focus'||root.workspaceId!==row.workspaceId||root.status!=='finished'||canonical(root.queuePlan??null)!==canonical(row.queuePlan)||canonical(root.habitBinding??null)!==canonical(row.habitBinding??null)||!root.cycle||!row.cycle||canonical({...root.cycle,phase:'focus',round:1})!==canonical({...row.cycle,phase:'focus',round:1}))return 'invalid-focus-queue-root';
  }
  if(row.habitBinding){const h=lookup(row.habitBinding.habitId);if(h?.kind!=='habit'||h.workspaceId!==row.workspaceId||h.mode!=='quantity'||h.unit!=='分钟')return 'invalid-focus-habit-binding'}
  if(row.habitCredit){const h=lookup(row.habitCredit.habitId),c=lookup(row.habitCredit.checkinId);if(h?.kind!=='habit'||h.workspaceId!==row.workspaceId||h.mode!=='quantity'||h.unit!=='分钟'||c?.kind!=='checkin'||c.workspaceId!==row.workspaceId||c.habitId!==h.id||c.day!==row.habitCredit.day)return 'invalid-focus-habit-reference'}
  return null;
 }
 if(row.kind==='redemption')return !kind(row.rewardId,'reward')?'reward-not-found':null;
 if(row.kind==='list')return row.folderId&&!kind(row.folderId,'folder')?'folder-not-found':null;
 if(row.kind==='section')return !kind(row.listId,'list')?'list-not-found':null;
 if(row.kind==='checklist'||row.kind==='reminder')return !kind(row.taskId,'task')?'task-not-found':null;
 if(row.kind!=='task')return null;
 const list=lookup(row.listId);
 if(list?.kind!=='list'||list.workspaceId!==row.workspaceId)return 'list-not-found';
 if(invalidStatusBinding(row,list.statusConfig))return 'invalid custom status binding';
 if(row.occurrence){const series=lookup(row.occurrence.seriesId);if(series?.kind!=='series'||series.workspaceId!==row.workspaceId||BigInt(series.revision)<BigInt(row.occurrence.ruleRevision))return 'invalid-occurrence-reference';if((series.frequency==='completion')!==(row.occurrence.mode==='completion'))return 'invalid-occurrence-mode';if(row.occurrence.previousId){const prev=lookup(row.occurrence.previousId);if(prev?.kind!=='task'||prev.workspaceId!==row.workspaceId||prev.occurrence?.seriesId!==row.occurrence.seriesId||prev.occurrence.mode!=='completion'||prev.occurrence.completedOn===null)return 'invalid-occurrence-predecessor'}}
 if(row.sectionId){const section=lookup(row.sectionId);if(section?.kind!=='section'||section.listId!==row.listId||section.workspaceId!==row.workspaceId)return 'section-not-found'}
 if(row.tagIds.some(id=>!kind(id,'tag')))return 'tag-not-found';
 return null;
}
export function relationshipError(row:EntityRow,lookup:Lookup,visited=new Set<EntityId>()):string|null{
 const issue=directRelationshipError(row,lookup);if(issue||row.kind!=='task')return issue;
 // A visited task still needs its own direct checks: earlier graph walks
 // only established the transitive parent/dependency invariant.
 if(visited.has(row.id))return null;
 if(!row.parentId&&!row.dependsOn.length){visited.add(row.id);return null}
 const active=new Set<EntityId>();
 // Rows enter a DFS branch; string IDs mark exits. Avoid one tuple per
 // edge and preserve parent-first validation / last-dependency-first DFS.
 const stack:(TaskRow|EntityId)[]=[row];
 while(stack.length){
  const r=stack.pop()!;
  if(typeof r==='string'){active.delete(r);visited.add(r);continue}
  if(active.has(r.id))return 'relationship-cycle';
  if(visited.has(r.id))continue;
  active.add(r.id);stack.push(r.id);
  for(const id of links(r)){
   const target=id===row.id?row:lookup(id);
   if(target?.kind!=='task'||target.workspaceId!==row.workspaceId)return 'task-link-not-found';
   stack.push(target);
  }
 }
 return null;
}
export function decide(command:Command,space:WorkspaceId,lookup:Lookup,at:string,device:DeviceId,business:BusinessLookup,balance:number,listMembers?:readonly EntityId[],checklistTail?:string|null):Decision{
 validateCommand(command);if(command.type==='transaction.apply')throw Error('transaction requires repository orchestration');if(!instant(at))throw Error('invalid clock');
 const c=command,row=lookup(c.id),one=counter('1','revision');
 const accepted=(...rows:EntityRow[]):Decision=>{for(const r of rows)validateRow(r,space);return {status:'accepted',rows}};
 const rejected=(reason:string):Decision=>({status:'rejected',reason});
 const conflict=(reason:string):Decision=>({status:'conflict',reason});
 const get=(id:EntityId)=>{const r=lookup(id);return r?.workspaceId===space?r:undefined};
 const extension=extensionDecision(c,space,get,at,business);if(extension)return extension.status==='accepted'?accepted(...extension.rows):extension;
 const special=lifeDecision(c,space,get,at,device,business,balance);if(special)return special.status==='accepted'?accepted(...special.rows):special;
 const next=(r:TaskRow)=>({...r,updatedAt:at<r.updatedAt?r.updatedAt:at,revision:nextCounter(r.revision,'revision')});
 const base={id:c.id,workspaceId:space,revision:one};
 const dependenciesDone=(r:TaskRow,completing=new Set<EntityId>())=>r.dependsOn.every(id=>{const d=get(id);return d?.kind==='task'&&(d.status==='completed'||completing.has(id)&&d.status==='pending')});
 switch(c.type){
 case 'section.migrateDelete':{
  if(row?.kind!=='section')return rejected('section-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const ids=new Set(c.members.map(m=>m.id));
  if(!listMembers||listMembers.length!==ids.size||listMembers.some(id=>!ids.has(id)))return conflict('section-membership-conflict');
  const rows:EntityRow[]=[];
  for(const m of c.members){const r=get(m.id);if(r?.kind!=='task'||r.sectionId!==row.id||r.listId!==row.listId||r.revision!==m.baseRevision)return conflict('section-membership-conflict');rows.push({...next(r),sectionId:null})}
  return accepted({kind:'section-tombstone',id:row.id,workspaceId:space,revision:nextCounter(row.revision,'revision')},...rows);
 }
 case 'section.delete':
  if(row?.kind!=='section')return rejected('section-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if(!listMembers)return rejected('section-read-budget');
  if(listMembers.length)return rejected('section-not-empty');
  return accepted({kind:'section-tombstone',id:row.id,workspaceId:space,revision:nextCounter(row.revision,'revision')});
 case 'list.statusConfig':{
  if(row?.kind!=='list')return rejected('list-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const ids=new Set(c.members.map(m=>m.id));
  if(!listMembers||listMembers.length!==ids.size||listMembers.some(id=>!ids.has(id)))return conflict('status-membership-conflict');
  const rows:EntityRow[]=[];
  for(const m of c.members){
   const r=get(m.id);
   if(r?.kind!=='task'||r.listId!==row.id||!invalidStatusBinding(r,c.config)||r.revision!==m.baseRevision)return conflict('status-membership-conflict');
   const n=next(r);delete n.customStage;rows.push(n);
  }
  if(canonical(row.statusConfig??{rows:[],defaultId:null})!==canonical(c.config)){
   const n={...row,revision:nextCounter(row.revision,'revision')};if(c.config.rows.length)n.statusConfig=c.config;else delete n.statusConfig;rows.unshift(n);
  }
  return accepted(...rows);
 }
 case 'task.plan':{
  if(row?.kind!=='task')return rejected('task-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if(row.status!=='pending')return conflict('lifecycle-conflict');
  if(row.plan?.locked&&(c.plan===null||canonical({...row.plan,locked:false})!==canonical({...c.plan,locked:false})||c.start!==undefined&&canonical(c.start)!==canonical(row.start)))return conflict('plan-locked');
  if(canonical(row.plan??null)===canonical(c.plan)&&(c.start===undefined||canonical(c.start)===canonical(row.start)))return accepted();
  const n=next(row);if(c.plan===null)delete n.plan;else n.plan=c.plan;if(c.start!==undefined)n.start=c.start;
  return accepted(n);
 }
 case 'task.stage':{
  if(row?.kind!=='task')return rejected('task-not-found');
  if(row.status!=='pending'||row.revision!==c.baseRevision)return conflict('revision-conflict');
  const list=get(row.listId);
  if(list?.kind!=='list'||list.revision!==c.listRevision)return conflict('status-config-conflict');
  const option=statusOptions(list).find(r=>r.id===c.value);
  if(!option)return rejected('invalid-task-stage');
  const n=next(row);
  if(option.stage==='doing')n.stage='doing';else delete n.stage;
  if(option.id.startsWith('custom:'))n.customStage={listId:row.listId,id:option.id};else delete n.customStage;
  return canonical(row.customStage??null)===canonical(n.customStage??null)&&row.stage===n.stage?accepted():accepted(n);
 }
 case 'checklist.reorderWindow':{
  if(row?.kind!=='task'||row.status==='deleted'||row.revision!==c.baseRevision)return conflict('checklist-window-conflict');
  const ids=new Set(c.members.map(m=>m.id));
  if(!listMembers||listMembers.length!==ids.size||listMembers.some(id=>!ids.has(id)))return conflict('checklist-window-conflict');
  for(const m of [c.left,c.right])if(m){const r=get(m.id);if(r?.kind!=='checklist'||r.taskId!==c.id||r.revision!==m.baseRevision||r.sortKey!==m.sortKey)return conflict('checklist-window-conflict')}
  const changes:EntityRow[]=[];
  for(const m of c.members){const r=get(m.id);if(r?.kind!=='checklist'||r.taskId!==c.id||r.revision!==m.baseRevision)return conflict('checklist-window-conflict');if(r.sortKey!==m.sortKey)changes.push({...r,sortKey:m.sortKey,revision:nextCounter(r.revision,'revision')})}
  return accepted(...changes);
 }
 case 'list.reorder':{
  if(row?.kind!=='list')return rejected('list-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const ids=new Set(c.members.map(m=>m.id));
  if(!listMembers||listMembers.length!==ids.size||listMembers.some(id=>!ids.has(id)))return conflict('list-membership-conflict');
  const ranks=initialRanks(c.members.length),rows:TaskRow[]=[];
  for(const [i,m] of c.members.entries()){
   const r=get(m.id);
   if(r?.kind!=='task'||r.listId!==c.id||r.status==='deleted')return conflict('list-membership-conflict');
   if(r.revision!==m.baseRevision)return conflict('revision-conflict');
   if(r.sortKey!==ranks[i])rows.push({...next(r),sortKey:ranks[i]});
  }
  return accepted(...rows);
 }
 case 'folder.create':case 'tag.create':case 'list.create':case 'section.create':case 'checklist.append':case 'checklist.create':case 'reminder.create':case 'task.create':{
  if(row)return conflict('identity-reserved');
  if(c.type==='folder.create'||c.type==='tag.create')return accepted({...base,kind:c.type==='folder.create'?'folder':'tag',name:c.name,...(c.color?{color:c.color}:{})});
  if(c.type==='list.create')return accepted({...base,kind:'list',name:c.name,folderId:null,...c.appearance});
  if(c.type==='reminder.create'){
   const t=get(c.taskId);if(t?.kind!=='task'||t.status==='deleted')return rejected('task-not-active');
   return accepted({...base,kind:'reminder',taskId:c.taskId,when:c.when,enabled:true});
  }
  if(c.type==='checklist.create'||c.type==='checklist.append'){
   const t=get(c.taskId);if(t?.kind!=='task'||t.status==='deleted')return rejected('task-not-active');
   if(c.type==='checklist.append'&&(checklistTail===undefined||checklistTail!==null&&c.sortKey<=checklistTail))return conflict('checklist-append-conflict');
   return accepted({...base,kind:'checklist',taskId:c.taskId,text:c.text,sortKey:c.sortKey,done:false});
  }
  if(c.type==='section.create'||c.type==='task.create'){
   if(get(c.listId)?.kind!=='list')return rejected('list-not-found');
   if(c.type==='section.create')return accepted({...base,kind:'section',listId:c.listId,name:c.name});
   const parent=c.parent?get(c.parent.id):undefined;
   if(c.initial?.sectionId){const section=get(c.initial.sectionId);if(section?.kind!=='section'||section.listId!==c.listId)return rejected('section-not-found')}
   if(c.initial?.tagIds?.some(id=>get(id)?.kind!=='tag'))return rejected('tag-not-found');
   if(c.initial?.dependsOn?.some(id=>{const r=get(id);return r?.kind!=='task'||r.status==='deleted'}))return rejected('task-link-not-active');
   if(c.parent&&(parent?.kind!=='task'||parent.status!=='pending'||parent.listId!==c.listId||parent.revision!==c.parent.revision))return conflict('parent-conflict');
   return accepted({...base,kind:'task',...emptyOrganization(c.listId),...(parent?.kind==='task'?{parentId:parent.id,sectionId:parent.sectionId}:{}),...emptyTiming,points:0,...(c.initial?{durationMinutes:c.initial.durationMinutes,points:c.initial.points,start:c.initial.start??(c.initial.startDate?{kind:'date' as const,date:c.initial.startDate}:null),...(c.initial.tagIds?{tagIds:[...c.initial.tagIds].sort()}:{}),...(c.initial.dependsOn?{dependsOn:[...c.initial.dependsOn].sort()}:{}),...(c.initial.deadlineDate?{deadline:{kind:'date' as const,date:c.initial.deadlineDate}}:{}),...(c.initial.sectionId!==undefined?{sectionId:c.initial.sectionId}:{})}:{}),occurrence:null,title:c.title,notes:c.notes,priority:c.priority,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
  }
  return rejected('unsupported command');
 }
 case 'checklist.delete':{
  if(row?.kind!=='checklist'||row.taskId!==c.taskId)return rejected('checklist-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const parent=get(c.taskId);if(parent?.kind!=='task'||parent.status==='deleted')return rejected('task-not-active');
  return accepted({kind:'checklist-tombstone',id:row.id,workspaceId:space,revision:nextCounter(row.revision,'revision')});
 }
 case 'catalog.rename':case 'list.organize':case 'list.appearance':case 'catalog.color':case 'checklist.edit':case 'reminder.edit':{
  if(!row||row.workspaceId!==space)return rejected('entity-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const revision=nextCounter(row.revision,'revision');
  if(c.type==='catalog.rename'){
   if(row.kind!=='list'&&row.kind!=='folder'&&row.kind!=='tag'&&row.kind!=='section')return rejected('invalid catalog');
   return row.name===c.name?accepted():accepted({...row,name:c.name,revision});
  }
  if(c.type==='catalog.color'){
   if(row.kind!=='folder'&&row.kind!=='tag')return rejected('invalid catalog');
   if((row.color??null)===c.color)return accepted();
   const {color,...rest}=row;
   return accepted({...rest,...(c.color===null?{}:{color:c.color}),revision});
  }
  if(c.type==='list.appearance'){
   if(row.kind!=='list')return rejected('list-not-found');
   const current=row.color===undefined?null:{color:row.color,icon:row.icon};
   if(canonical(current)===canonical(c.appearance))return accepted();
   const {color,icon,...rest}=row;
   return accepted({...rest,...c.appearance,revision});
  }
  if(c.type==='list.organize'){
   if(row.kind!=='list')return rejected('list-not-found');
   if(c.folderId&&get(c.folderId)?.kind!=='folder')return rejected('folder-not-found');
   return row.folderId===c.folderId?accepted():accepted({...row,folderId:c.folderId,revision});
  }
  if(c.type==='reminder.edit'){
   if(row.kind!=='reminder')return rejected('reminder-not-found');
   const t=get(row.taskId);if(t?.kind!=='task'||t.status==='deleted')return rejected('task-not-active');
   return canonical(row.when)===canonical(c.when)&&row.enabled===c.enabled?accepted():accepted({...row,when:c.when,enabled:c.enabled,revision});
  }
  if(row.kind!=='checklist')return rejected('checklist-not-found');
  const t=get(row.taskId);if(t?.kind!=='task'||t.status==='deleted')return rejected('task-not-active');
  return row.text===c.text&&row.done===c.done&&row.sortKey===c.sortKey?accepted():accepted({...row,text:c.text,done:c.done,sortKey:c.sortKey,revision});
 }
 case 'task.completeBatch':{
  const members=[{id:c.id,baseRevision:c.baseRevision},...c.others],completing=new Set(members.map(m=>m.id)),rows:TaskRow[]=[];
  for(const member of members){
   const r=get(member.id);if(r?.kind!=='task')return rejected('task-not-found');
   if(r.revision!==member.baseRevision)return conflict('revision-conflict');
   if(r.status!=='pending')return conflict('lifecycle-conflict');
   if(r.occurrence?.mode==='completion')return rejected('series-advance-required');
   if(!dependenciesDone(r,completing))return rejected('dependency-blocked');
   const n=next(r);n.status='completed';n.completedAt=n.updatedAt;rows.push(n);
  }
  return accepted(...rows);
 }
 }
 if(c.type!=='task.patch'&&c.type!=='task.edit'&&c.type!=='task.undoEdit'&&c.type!=='task.organize'&&c.type!=='task.schedule'&&c.type!=='task.complete'&&c.type!=='task.reopen'&&c.type!=='task.delete'&&c.type!=='task.restore')return rejected('unsupported command');
 if(!row||row.kind!=='task'||row.workspaceId!==space)return rejected('task-not-found');
 if(row.revision!==c.baseRevision)return conflict('revision-conflict');
 if(row.occurrence?.mode==='completion'&&(c.type==='task.complete'||c.type==='task.reopen'))return rejected('series-advance-required');
 if((c.type==='task.patch'||c.type==='task.edit'||c.type==='task.undoEdit'||c.type==='task.organize'||c.type==='task.schedule')&&row.status==='deleted')return conflict('lifecycle-conflict');
 if(c.type==='task.complete'&&row.status==='completed'||c.type==='task.delete'&&row.status==='deleted'||c.type==='task.reopen'&&row.status==='pending')return accepted();
 if(c.type==='task.complete'&&row.status!=='pending'||c.type==='task.reopen'&&row.status!=='completed'||c.type==='task.restore'&&row.status!=='deleted')return conflict('lifecycle-conflict');
 const n=next(row);
 switch(c.type){
 case 'task.patch':{
  if(row.plan?.locked&&c.patch.start!==undefined&&canonical(c.patch.start)!==canonical(row.start))return conflict('plan-locked');
  const {manualProgress,taskPeriod,executionHold,...fields}=c.patch;
  if((manualProgress!==undefined||taskPeriod!==undefined||executionHold!==undefined)&&row.status!=='pending')return conflict('lifecycle-conflict');
  if(Object.entries(fields).every(([k,v])=>canonical(row[k as keyof TaskRow])===canonical(v))&&(manualProgress===undefined||(row.manualProgress??null)===manualProgress)&&(taskPeriod===undefined||canonical(row.taskPeriod??null)===canonical(taskPeriod))&&(executionHold===undefined||canonical(row.executionHold??null)===canonical(executionHold)))return accepted();
  Object.assign(n,fields);
  if(executionHold===null)delete n.executionHold;else if(executionHold!==undefined)n.executionHold=structuredClone(executionHold);
  if(taskPeriod===null)delete n.taskPeriod;else if(taskPeriod!==undefined)n.taskPeriod=structuredClone(taskPeriod);
  if(manualProgress===null)delete n.manualProgress;else if(manualProgress!==undefined)n.manualProgress=manualProgress;
  break;
 }
 case 'task.edit':case 'task.undoEdit':
  if(Object.entries(c.patch).every(([k,v])=>row[k as keyof typeof row]===v))return accepted();
  Object.assign(n,c.patch);break;
 case 'task.schedule':{
  if(row.plan?.locked&&canonical(c.start)!==canonical(row.start))return conflict('plan-locked');
  const fields={start:c.start,deadline:c.deadline,durationMinutes:c.durationMinutes};
  if(Object.entries(fields).every(([k,v])=>canonical(row[k as keyof TaskRow])===canonical(v)))return accepted();
  Object.assign(n,fields);break;
 }
 case 'task.organize':{
  const {listId,sectionId,parentId,tagIds,dependsOn,sortKey}=c;
  for(const id of [...(parentId?[parentId]:[]),...dependsOn]){
   const target=get(id);if(target?.kind!=='task'||target.status==='deleted')return rejected('task-link-not-active');
  }
  const fields={listId,sectionId,parentId,tagIds:[...tagIds].sort(),dependsOn:[...dependsOn].sort(),sortKey};
  if(Object.entries(fields).every(([k,v])=>canonical(row[k as keyof TaskRow])===canonical(v)))return accepted();
  Object.assign(n,fields);if(row.listId!==listId)delete n.customStage;const issue=relationshipError(n,get);if(issue)return rejected(issue);break;
 }
 case 'task.complete':if(!dependenciesDone(row))return rejected('dependency-blocked');n.status='completed';n.completedAt=n.updatedAt;break;
 case 'task.reopen':n.status='pending';n.completedAt=null;break;
 case 'task.delete':n.status='deleted';n.deletedAt=n.updatedAt;break;
 case 'task.restore':n.status=row.completedAt?'completed':'pending';n.deletedAt=null;break;
 }
 return accepted(n);
}
