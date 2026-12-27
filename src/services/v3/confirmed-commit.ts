import {canonical,nextCounter,nextFocusCycle,retiredKind,validateCommit} from '../../core/v3/contracts.ts';
import type {Commit,Cursor,EntityId,EntityRow,ListRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {invalidStatusBinding} from '../../core/v3/task-status.ts';
import {entityReferences,relationshipError} from '../../core/v3/task-domain.ts';
import {checkImmutable,checkOccurrenceChain} from './entity-continuity.ts';
import {checkEntityRecord,lookupEntity} from './entity-record.ts';
import {observeTaskChange} from './observed-task-activity.ts';
import {key,put} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {updateBusiness} from './view-projection.ts';

type Prior=(id:EntityId)=>Promise<EntityRow|undefined>;
type Changes=ReadonlyMap<EntityId,EntityRow>;

async function checkRevision(row:EntityRow,old:EntityRow|undefined,rows:Changes,prior:Prior){
 if(row.kind==='task-tombstone'){
  if(old?.kind!=='task'||old.status!=='deleted'||old.occurrence!==null||row.revision!==nextCounter(old.revision,'revision'))throw Error('invalid task retirement');
 }else if(retiredKind(row.kind)){
  if(!old||retiredKind(row.kind)!==old.kind||row.revision!==nextCounter(old.revision,'revision'))throw Error('invalid child retirement');
  if(old.kind==='attachment'&&!old.archived)throw Error('attachment retirement requires archive');
  if(old.kind==='checklist'||old.kind==='reminder'||old.kind==='field-value'){
   const parent=await prior(old.taskId);
   const independent=old.kind==='checklist'&&parent?.kind==='task'&&parent.status!=='deleted';
   const withParent=parent?.kind==='task'&&parent.status==='deleted'&&rows.get(old.taskId)?.kind==='task-tombstone';
   if(!independent&&!withParent)throw Error('child retirement requires parent retirement');
  }
 }else if(old&&(old.kind!==row.kind||row.revision!==nextCounter(old.revision,'revision'))||!old&&row.revision!=='1')throw Error('invalid entity revision');
 if(old)checkImmutable(old,row);
}

async function checkFocusAndHabit(row:EntityRow,old:EntityRow|undefined,rows:Changes,prior:Prior,commit:Commit){
 if(!old&&row.kind==='focus'&&row.cycle&&(row.cycle.round!==1||row.cycle.phase!=='focus')){
  const previous=commit.changes.find(r=>r.kind==='focus'&&r.status==='finished'&&r.cycle&&r.habitBinding);
  if(row.habitBinding||previous){
   if(previous?.kind!=='focus'||!previous.cycle
    ||canonical(nextFocusCycle(previous.cycle))!==canonical(row.cycle)
    ||canonical(previous.habitBinding??null)!==canonical(row.habitBinding??null)
    ||row.startedAt<previous.endedAt!
    ||previous.cycle.phase==='focus'&&!previous.habitCredit
    ||!row.queuePlan&&row.taskId!==previous.taskId)throw Error('invalid atomic bound focus stage');
  }
 }
 if(!old&&row.kind==='focus'&&row.queuePlan&&row.id!==row.queuePlan.sessionId){
  const previous=commit.changes.find(r=>r.kind==='focus'&&r.status==='finished'&&r.queuePlan?.sessionId===row.queuePlan!.sessionId);
  if(previous?.kind!=='focus'||!previous.cycle
   ||canonical(previous.queuePlan)!==canonical(row.queuePlan)
   ||canonical(nextFocusCycle(previous.cycle))!==canonical(row.cycle)
   ||row.startedAt<previous.endedAt!)throw Error('invalid atomic focus queue stage');
 }
 if(row.kind==='checkin'&&row.journal){
  const latest=row.journal.entries.at(-1)!;
  if(latest.kind==='focus'){
   const source=rows.get(latest.source as EntityId);
   if(source?.kind!=='focus'||source.habitCredit?.checkinId!==row.id)throw Error('invalid atomic habit journal source');
  }
 }
 if(row.kind==='focus'&&row.habitCredit){
  const credit=row.habitCredit,record=rows.get(credit.checkinId),previous=await prior(credit.checkinId);
  if(old?.kind!=='focus'||old.status!=='running'||record?.kind!=='checkin'
   ||record.amount!==(previous?.kind==='checkin'?previous.amount:0)+credit.minutes
   ||record.journal&&(record.journal.entries.at(-1)?.kind!=='focus'||record.journal.entries.at(-1)?.source!==row.id)){
   throw Error('invalid atomic focus credit');
  }
 }
}

// Check existing rows against the proposed replacements in one bounded pass.
// A task may be reassigned in the very frame that retires its former section.
async function checkExistingRows(t:RecordTransaction,space:WorkspaceId,rows:Changes,changedConfigs:Map<EntityId,ListRow>,retired:Set<EntityId>){
 if(!changedConfigs.size&&!retired.size)return;
 const pageSize=32;
 let after:string|undefined;
 for(;;){
  const page=await t.scan('confirmed:',pageSize,after);
  if(page.length>pageSize)throw Error('invalid confirmed page');
  for(const [k,raw] of page){
   if(after!==undefined&&k<=after)throw Error('invalid confirmed row order');
   const old=checkEntityRecord(JSON.parse(raw),k,space,'confirmed:');
   const row=rows.get(old.id)??old;
   if(row.kind==='task'&&changedConfigs.has(row.listId)&&invalidStatusBinding(row,changedConfigs.get(row.listId)!.statusConfig))throw Error('status migration leaves invalid task binding');
   if(retired.size){
    const refs=row.kind==='task'?[row.sectionId,row.parentId,...row.dependsOn,row.occurrence?.previousId]
     :row.kind==='checklist'||row.kind==='reminder'||row.kind==='field-value'||row.kind==='attachment'||row.kind==='focus'?[row.taskId]:[];
    if(refs.some(id=>id!=null&&retired.has(id)))throw Error('retirement leaves live reference');
   }
   after=k;
  }
  if(page.length<pageSize)break;
 }
}

// Only confirmed records are written here. Replay, cursor publication and
// fragment cleanup must stay in the same caller-owned transaction.
export async function applyConfirmedCommit(t:RecordTransaction,space:WorkspaceId,cursor:Cursor,commit:Commit){
 validateCommit(commit,space,cursor);
 const rows=new Map(commit.changes.map(r=>[r.id,r]));
 const changedConfigs=new Map<EntityId,ListRow>(),retired=new Set<EntityId>(),chainDone=new Set<EntityId>();
 const prior:Prior=id=>lookupEntity(t,id,space,'confirmed:');
 for(const row of commit.changes){
  const old=await prior(row.id);
  await checkRevision(row,old,rows,prior);
  await checkFocusAndHabit(row,old,rows,prior,commit);
  if(row.kind==='list'&&old?.kind==='list'&&canonical(old.statusConfig??null)!==canonical(row.statusConfig??null))changedConfigs.set(row.id,row);
  if(row.kind==='task-tombstone'||row.kind==='section-tombstone')retired.add(row.id);
  const context=new Map(rows);
  const queue=entityReferences(row),seen=new Set<EntityId>([row.id]);
  for(let i=0;i<queue.length;i++){
   const id=queue[i];if(seen.has(id))continue;seen.add(id);
   const target=context.get(id)??await prior(id);
   if(target){context.set(id,target);queue.push(...entityReferences(target))}
  }
  checkOccurrenceChain(row,id=>context.get(id),chainDone);
  const issue=relationshipError(row,id=>context.get(id));if(issue)throw Error(issue);
 }
 await checkExistingRows(t,space,rows,changedConfigs,retired);
 for(const row of commit.changes){
  const old=await prior(row.id);
  await observeTaskChange(t,old,row,commit.to);
  await updateBusiness(t,'confirmed-business:',old,row);
  await put(t,key('confirmed:',row.id),row);
 }
}
