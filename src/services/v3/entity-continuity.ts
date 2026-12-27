import {canonical,retiredKind} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow} from '../../core/v3/contracts.ts';
import type {Lookup} from '../../core/v3/task-domain.ts';
import {businessKey} from '../../core/v3/life-domain.ts';

// Validate immutable identity and history across confirmed images and commits.
export function checkImmutable(old:EntityRow,row:EntityRow,bootstrap=false){
 if(retiredKind(row.kind)===old.kind&&old.kind!=='task'){
  if(BigInt(row.revision)<=BigInt(old.revision)||old.kind==='attachment'&&!old.archived&&BigInt(row.revision)<BigInt(old.revision)+2n)throw Error('invalid child retirement');
  return;
 }
 if(retiredKind(old.kind)&&(row.kind!==old.kind||canonical(old)!==canonical(row)))throw Error('retired identity changed');
 // Only a deleted ordinary task may disappear from an incremental image.
 // Bootstrap can skip the intermediate delete, but cannot regress identity
 // or turn a permanent tombstone back into an entity.
 if(row.kind==='task-tombstone'&&old.kind==='task'){
  if(old.occurrence!==null||BigInt(row.revision)<BigInt(old.revision)+(old.status==='deleted'?1n:2n))throw Error('invalid task retirement');
  return;
 }
 if(old.kind==='task-tombstone'&&(row.kind!==old.kind||canonical(old)!==canonical(row)))throw Error('retired identity changed');
 if(old.kind!==row.kind||businessKey(old)!==businessKey(row)&&!(old.kind==='focus'&&row.kind==='focus'&&old.status==='running'&&row.status!=='running'))throw Error('immutable business identity changed');
 if(old.kind==='task'&&row.kind==='task'){
  const a=old.occurrence,b=row.occurrence;
  if((a===null)!==(b===null)||a&&b&&(a.seriesId!==b.seriesId||a.day!==b.day||a.ruleRevision!==b.ruleRevision||a.mode!==b.mode||a.previousId!==b.previousId||a.completedOn!==null&&a.completedOn!==b.completedOn))throw Error('immutable occurrence changed');
 }
 if(old.kind==='field'&&row.kind==='field'&&(old.listId!==row.listId||old.fieldType!==row.fieldType||old.options.some(o=>!row.options.includes(o))))throw Error('immutable field changed');
 if(old.kind==='attachment'&&row.kind==='attachment'&&(old.taskId!==row.taskId||old.name!==row.name||old.size!==row.size||old.sha256!==row.sha256))throw Error('immutable attachment changed');
 if(old.kind==='habit'&&row.kind==='habit'){
  if(old.mode!==row.mode||old.unit!==row.unit)throw Error('immutable habit mode');
  if(old.targetVersions&&(old.target!==row.target||!row.targetVersions))throw Error('immutable habit target baseline');
  if(!bootstrap&&!old.targetVersions&&row.targetVersions&&old.target!==row.target)throw Error('immutable habit target baseline');
  for(const key of ['rhythm','planning','targetVersions'] as const){
   const prior=old[key],next=row[key];
   if(prior&&(!next||next.length<prior.length||prior.some((r,i)=>r.from!==next[i].from||i<prior.length-1&&canonical(r)!==canonical(next[i]))))throw Error('immutable habit schedule changed');
  }
  if(old.lifecycle){
   const next=row.lifecycle,prior=old.lifecycle.changes;
   if(!next||next.initial!==old.lifecycle.initial||next.changes.length<prior.length||prior.some((r,i)=>r.from!==next.changes[i].from||i<prior.length-1&&r.status!==next.changes[i].status))throw Error('immutable habit lifecycle changed');
  }
 }
 if(old.kind==='checkin'&&row.kind==='checkin'&&(old.habitId!==row.habitId||old.day!==row.day||old.targetAtRecord!==row.targetAtRecord||old.targetRevision!==row.targetRevision))throw Error('immutable checkin changed');
 if(old.kind==='checkin'&&row.kind==='checkin'){
  const prior=old.journal,next=row.journal;
  if(prior&&(!next||prior.base!==next.base||next.entries.length<prior.entries.length||prior.entries.some((e,i)=>canonical(e)!==canonical(next.entries[i]))))throw Error('immutable habit journal');
  if(!bootstrap&&!prior&&next&&next.base!==old.amount)throw Error('invalid habit journal baseline');
 }
 if(old.kind==='series'&&row.kind==='series'&&(old.frequency==='completion')!==(row.frequency==='completion'))throw Error('immutable series mode changed');
 if(old.kind==='focus'&&row.kind==='focus'&&(old.taskId!==row.taskId||old.startedAt!==row.startedAt||old.targetMinutes!==row.targetMinutes||canonical(old.cycle??null)!==canonical(row.cycle??null)||canonical(old.queuePlan??null)!==canonical(row.queuePlan??null)||canonical(old.habitBinding??null)!==canonical(row.habitBinding??null)||old.clock!==undefined&&(row.clock===undefined||row.clock.changedAt<old.clock.changedAt||row.clock.pausedMs<old.clock.pausedMs)||old.status!=='running'&&canonical(old)!==canonical(row)))throw Error('immutable session changed');
 if(old.kind==='redemption'&&row.kind==='redemption'&&(old.rewardId!==row.rewardId||old.name!==row.name||old.cost!==row.cost||old.createdAt!==row.createdAt||old.refundedAt!==null&&old.refundedAt!==row.refundedAt))throw Error('immutable redemption changed');
}

// Completion-based recurrences have a predecessor chain distinct from the
// parent/dependency graph. Use the same rule for initial and incremental data.
export function checkOccurrenceChain(row:EntityRow,lookup:Lookup,done:Set<EntityId>){
 if(row.kind!=='task'||row.occurrence?.mode!=='completion'||done.has(row.id))return;
 const path=new Set<EntityId>();
 let current:EntityRow|undefined=row;
 while(current?.kind==='task'&&current.occurrence?.mode==='completion'&&!done.has(current.id)){
  if(path.has(current.id))throw Error('occurrence chain cycle');
  path.add(current.id);
  current=current.occurrence.previousId?lookup(current.occurrence.previousId):undefined;
 }
 for(const id of path)done.add(id);
}
