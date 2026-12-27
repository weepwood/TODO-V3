import {updateReviewPartitions} from './review-partitions.ts';
import {updateStatisticsEvidence} from './statistics-evidence.ts';
import {canonical} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {businessKey,walletContribution} from '../../core/v3/life-domain.ts';
import type {RecordTransaction} from './record-store.ts';
import {lookupEntity} from './entity-record.ts';
import {key,get,put} from './record-json.ts';
import {searchKey,searchDocument} from './search-prefilter.ts';
import {browseKey,browseDocument} from './browse-index.ts';
import {planningKeys} from './planning-index.ts';
import {statisticsRecord} from './statistics-index.ts';
import {reviewRecord} from './review-index.ts';
import {updateStatisticsPartitions} from './statistics-partitions.ts';
import {updateListStatisticsAggregate} from './list-statistics-aggregate.ts';
import {updateStatisticsAggregate} from './statistics-aggregate.ts';

// Projection operations use the caller's transaction (including candidate images
// and speculative overlays). They must not open, commit or retry transactions.
export const listIndex=(row:EntityRow)=>row.kind==='task'?'view-list:'+row.listId+':'+row.sortKey+':'+row.id:null;
export const childIndex=(row:EntityRow)=>row.kind==='checklist'?'view-child:'+row.taskId+':checklist:'+row.sortKey+':'+row.id:row.kind==='reminder'||row.kind==='field-value'||row.kind==='attachment'?'view-child:'+row.taskId+':'+row.kind+':'+row.id:null;
const catalogs=['list','folder','tag','section','habit','focus','series','reward','redemption','calendar','template','field','smart-list'] as const;
export type CatalogKind=typeof catalogs[number];
const catalogKinds:ReadonlySet<string>=new Set(catalogs);
export const isCatalogKind=(kind:string):kind is CatalogKind=>catalogKinds.has(kind);
const catalogIndex=(row:EntityRow)=>isCatalogKind(row.kind)?'view-kind:'+row.kind+':'+row.id:row.kind==='checkin'?'view-checkin:'+row.habitId+':'+row.day+':'+row.id:null;
export const lifecycleIndex=(row:EntityRow)=>row.kind==='task'?(row.status==='deleted'?'view-trash:'+row.deletedAt+':'+row.id:'view-active:'+row.listId+':'+row.sortKey+':'+row.id):null;
export const autoSeriesIndex=(r:EntityRow)=>r.kind==='series'&&!r.archived&&r.options?.automatic?'view-auto-series:'+r.id:null;
export const viewIndex=(row:EntityRow)=>listIndex(row)??childIndex(row)??catalogIndex(row);
// Inverse UTC milliseconds gives newest-first ordering with stable UUID ties.
export const focusTimeIndex=(row:EntityRow)=>row.kind==='focus'?'view-focus:'+String(999999999999999-Date.parse(row.startedAt)).padStart(16,'0')+':'+row.id:null;

// Additive local index of saved effective focus by task. The value is only
// an entity ID; the authoritative visible row is validated on reads.
export const taskFocusPrefix='view-task-focus:',taskFocusReady='view-task-focus-ready',taskFocusProgress='view-task-focus-progress';
export const taskFocusIndex=(r:EntityRow)=>r.kind==='focus'&&r.taskId&&r.status==='finished'&&r.endedAt&&r.cycle?.phase!=='break'?taskFocusPrefix+r.taskId+':'+r.id:null;

// Session directory is time ordered; phase references are scoped by root ID.
export const sessionRootPrefix='view-session-root:',sessionPhasePrefix='view-session-phase:',sessionReady='view-session-ready',sessionProgress='view-session-progress';
export const sessionRootIndex=(r:EntityRow)=>r.kind==='focus'&&r.queuePlan?.sessionId===r.id?sessionRootPrefix+focusTimeIndex(r)!.slice('view-focus:'.length):null;
export const sessionPhaseIndex=(r:EntityRow)=>r.kind==='focus'&&r.queuePlan?sessionPhasePrefix+r.queuePlan.sessionId+':'+r.id:null;
export const sessionKeys=(r:EntityRow)=>[sessionRootIndex(r),sessionPhaseIndex(r)].filter((k):k is string=>k!==null);

export async function updateBusiness(t:RecordTransaction,prefix:string,old:EntityRow|undefined,row:EntityRow|undefined){
 const a=old?businessKey(old):null,b=row?businessKey(row):null;
 if(a){const owner=await get<string>(t,prefix+a);if(owner!==old!.id)throw Error('invalid business index');if(a!==b)await t.remove(prefix+a)}
 if(b&&a!==b){const existing=await get<string>(t,prefix+b);if(existing!==undefined&&existing!==row!.id)throw Error('duplicate business identity');await put(t,prefix+b,row!.id)}
}
export async function wallet(t:RecordTransaction){
 const n=await get<number>(t,'wallet:balance');if(typeof n!=='number'||!Number.isSafeInteger(n))throw Error('invalid wallet balance');return n;
}
function applyWalletDelta(balance:number,delta:number){
 const n=balance+delta;
 if(!Number.isSafeInteger(n))throw Error('wallet overflow');
 return n;
}
async function updateWallet(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 const delta=(row?walletContribution(row):0)-(old?walletContribution(old):0);
 if(delta!==0)await put(t,'wallet:balance',applyWalletDelta(await wallet(t),delta));
}
export async function writeView(t:RecordTransaction,row:EntityRow,baseOnly=false){
 const old=await lookupEntity(t,row.id,row.workspaceId);
 await projectView(t,old,row,baseOnly?'base':'incremental');
}

// Only for unique, validated rows in an empty image range. The importer
// owns aggregate construction and publishes the balance before replay.
export async function insertImageBatch(t:RecordTransaction,rows:readonly EntityRow[],balance:number){
 for(const row of rows){
  const raw=canonical(row);
  await t.put(key('confirmed:',row.id),raw);
  await updateBusiness(t,'confirmed-business:',undefined,row);
  await projectView(t,undefined,row,{initialBody:raw});
  balance=applyWalletDelta(balance,walletContribution(row));
 }
 return balance;
}

type ProjectionMode='incremental'|'base'|{initialBody:string};
async function projectView(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow,mode:ProjectionMode='incremental'){
 const baseOnly=mode==='base';
 const oldIndex=old?viewIndex(old):null,index=viewIndex(row);
 // Recovery builds only fresh base rows; the 12 deferred families must
 // subsequently pass normal maintenance readiness before publication.
 if(baseOnly&&old)throw Error('base-only projection requires a fresh row');
 const priorAuto=old?autoSeriesIndex(old):null,auto=autoSeriesIndex(row);
 const priorFocus=old?focusTimeIndex(old):null,focus=focusTimeIndex(row);if(priorFocus&&priorFocus!==focus)await t.remove(priorFocus);if(focus&&priorFocus!==focus)await put(t,focus,row.id);
 if(!baseOnly){
  const priorTaskFocus=old?taskFocusIndex(old):null,nextTaskFocus=taskFocusIndex(row);if(priorTaskFocus&&priorTaskFocus!==nextTaskFocus)await t.remove(priorTaskFocus);if(nextTaskFocus&&priorTaskFocus!==nextTaskFocus)await put(t,nextTaskFocus,row.id);
  const priorSession=old?sessionKeys(old):[],nextSession=sessionKeys(row);
  for(const k of priorSession)if(!nextSession.includes(k))await t.remove(k);
  for(const k of nextSession)if(!priorSession.includes(k))await put(t,k,row.id);
 }
 if(priorAuto&&priorAuto!==auto)await t.remove(priorAuto);if(auto&&priorAuto!==auto)await put(t,auto,row.id);
 const priorLife=old?lifecycleIndex(old):null,life=lifecycleIndex(row);
 if(priorLife&&priorLife!==life)await t.remove(priorLife);if(life&&priorLife!==life)await put(t,life,row.id);
 await updateBusiness(t,'view-business:',old,row);
 if(typeof mode==='string')await updateWallet(t,old,row);
 if(oldIndex&&oldIndex!==index)await t.remove(oldIndex);
 if(index&&oldIndex!==index)await put(t,index,row.id);
 if(baseOnly){await put(t,key('view:',row.id),row);return}
 const oldSearch=old?.kind==='task'?searchKey(old):null,newSearch=row.kind==='task'?searchKey(row):null;
 if(oldSearch&&oldSearch!==newSearch)await t.remove(oldSearch);
 if(newSearch&&row.kind==='task'&&(oldSearch!==newSearch||old?.kind!=='task'||old.title!==row.title||old.notes!==row.notes||canonical(old.start)!==canonical(row.start)||canonical(old.tagIds)!==canonical(row.tagIds)))await put(t,newSearch,searchDocument(row));
 const oldBrowse=old?.kind==='task'?browseKey(old):null,newBrowse=row.kind==='task'?browseKey(row):null;
 if(oldBrowse&&oldBrowse!==newBrowse)await t.remove(oldBrowse);
 if(newBrowse&&row.kind==='task'&&(oldBrowse!==newBrowse||old?.kind!=='task'||canonical(browseDocument(old))!==canonical(browseDocument(row))))await put(t,newBrowse,browseDocument(row));
 const priorPlan=old?planningKeys(old):[],nextPlan=planningKeys(row);
 for(const k of priorPlan)if(!nextPlan.includes(k))await t.remove(k);
 for(const k of nextPlan)if(!priorPlan.includes(k))await put(t,k,row.id);
 const priorStat=old?statisticsRecord(old):null,nextStat=statisticsRecord(row);
 if(priorStat&&priorStat.key!==nextStat?.key)await t.remove(priorStat.key);
 if(nextStat&&(!priorStat||priorStat.key!==nextStat.key||canonical(priorStat.value)!==canonical(nextStat.value)))await put(t,nextStat.key,nextStat.value);
 const priorReview=old?reviewRecord(old):null,nextReview=reviewRecord(row);
 if(priorReview&&priorReview.key!==nextReview?.key)await t.remove(priorReview.key);
 if(nextReview&&(!priorReview||priorReview.key!==nextReview.key||canonical(priorReview.value)!==canonical(nextReview.value)))await put(t,nextReview.key,nextReview.value);
 if(typeof mode==='object'){
  await t.put(key('view:',row.id),mode.initialBody);
  return;
 }
 await updateStatisticsAggregate(t,old,row);
 await updateListStatisticsAggregate(t,old,row);
 await updateStatisticsPartitions(t,old,row);
 await updateStatisticsEvidence(t,old,row);
 await updateReviewPartitions(t,old,row);
 await put(t,key('view:',row.id),row);
}
export async function removeView(t:RecordTransaction,id:EntityId,space:WorkspaceId){
 const old=await lookupEntity(t,id,space);
 if(old)await removeProjection(t,old);
}
async function removeProjection(t:RecordTransaction,old:EntityRow){
 const id=old.id,index=viewIndex(old);
 await updateBusiness(t,'view-business:',old,undefined);await updateWallet(t,old,undefined);
 if(index)await t.remove(index);const focus=focusTimeIndex(old);if(focus)await t.remove(focus);const taskFocus=taskFocusIndex(old);if(taskFocus)await t.remove(taskFocus);
 for(const k of sessionKeys(old))await t.remove(k);
 const life=lifecycleIndex(old);if(life)await t.remove(life);const auto=autoSeriesIndex(old);if(auto)await t.remove(auto);
 if(old.kind==='task'){const search=searchKey(old),browse=browseKey(old);if(search)await t.remove(search);if(browse)await t.remove(browse)}
 for(const k of planningKeys(old))await t.remove(k);
 const stat=statisticsRecord(old);if(stat)await t.remove(stat.key);
 const review=reviewRecord(old);if(review)await t.remove(review.key);
 await updateStatisticsAggregate(t,old,undefined);
 await updateListStatisticsAggregate(t,old,undefined);
 await updateStatisticsPartitions(t,old,undefined);
 await updateStatisticsEvidence(t,old,undefined);
 await updateReviewPartitions(t,old,undefined);
 await t.remove(key('view:',id));
}

// Clear old owners before rebuilding any unique index. The transaction
// guarantees each cleared slot is empty until this second pass writes it.
export async function restoreConfirmedViews(
 t:RecordTransaction,space:WorkspaceId,affected:ReadonlySet<EntityId>,
 readConfirmed:(id:EntityId)=>Promise<EntityRow|undefined> = id=>lookupEntity(t,id,space,'confirmed:'),
 retain?:ReadonlySet<EntityId>,
){
 const kept=new Set<EntityId>();
 for(const id of affected){
  const old=await lookupEntity(t,id,space);
  if(!old)continue;
  if(retain?.has(id)&&old.kind==='task'&&old.status==='pending'&&!old.occurrence){
   const row=await readConfirmed(id);
   if(row?.kind==='task'&&canonical(row)===canonical(old)
    &&await get(t,listIndex(old)!)===id&&await get(t,lifecycleIndex(old)!)===id){
    kept.add(id);continue;
   }
  }
  await removeProjection(t,old);
 }
 for(const id of affected){
  if(kept.has(id))continue;
  const row=await readConfirmed(id);
  if(row)await projectView(t,undefined,row);
 }
}
