import {searchReady} from './search-prefilter.ts';
import {browseReady} from './browse-index.ts';
import {planningReady} from './planning-index.ts';
import {statisticsReady} from './statistics-index.ts';
import {reviewReady} from './review-index.ts';
import {evidencePrefix} from './statistics-evidence.ts';
import {listAggregatePrefix} from './list-statistics-aggregate.ts';
import {key,get,put} from './record-json.ts';
import {confirmedReferenceReader} from './confirmed-references.ts';
import {writeView,restoreConfirmedViews} from './view-projection.ts';
import {canonical,counter,exact,uuid,validateCommand,validateOperation,validateRow,instant,retiredKind} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow,Operation,OperationId,Receipt,TaskFields} from '../../core/v3/contracts.ts';
import {commandTargets,multiEntityCommand} from '../../core/v3/task-domain.ts';
import type {RecordTransaction} from './record-store.ts';
import type {Scope as Identity} from './transport.ts';
import {planCommand} from './command-planning.ts';

type Prediction=Pick<EntityRow,'id'|'kind'|'revision'>;
export type Pending={operation:Operation;at:string;receipt:Receipt|null;blocked:string|null;predicted:Prediction[];beforeEdit:Partial<TaskFields>|null};
export type History={operation:Operation;at:string;receipt:Receipt|null;outcome:'confirmed'|'conflict';reason:string|null;beforeEdit:Partial<TaskFields>|null};
export type Tail={operationId:OperationId;entityRevision:EntityRow['revision']};

type ReplayMeta={cursor:Cursor;pendingCount:number};

export function checkReceipt(r:unknown,op:Operation):asserts r is Receipt{
 if(!exact(r,['workspaceId','deviceId','generation','operationId','status','cursor','reason','entityRevision'])||r.workspaceId!==op.workspaceId||r.deviceId!==op.deviceId||r.generation!==op.generation||r.operationId!==op.operationId||typeof r.status!=='string'||!['accepted','conflict','rejected'].includes(r.status)||(r.status==='accepted'?r.reason!==null:typeof r.reason!=='string'||!r.reason))throw Error('invalid receipt');
 counter(r.cursor,'cursor');
 if(r.status==='accepted')counter(r.entityRevision,'revision');else if(r.entityRevision!==null)throw Error('invalid rejection revision');
}
export function validateBeforeEdit(operation:Operation,value:unknown):asserts value is Partial<TaskFields>|null{
 if(value===null)return;
 const c=operation.command;if(c.type!=='task.edit')throw Error('invalid edit history');
 validateCommand({type:'task.edit',id:c.id,baseRevision:c.baseRevision,patch:value});
 if(!exact(value,Object.keys(value as Record<string,unknown>))||Object.keys(value as Record<string,unknown>).some(k=>!Object.hasOwn(c.patch,k)||(value as Record<string,unknown>)[k]===c.patch[k as keyof TaskFields]))throw Error('invalid edit history');
}
export function checkPending(k:string,p:Pending,identity:Identity){
  if(!/^outbox:[0-9]{19}$/.test(k)||!exact(p,['operation','at','receipt','blocked','predicted','beforeEdit'])||!instant(p.at)||!Array.isArray(p.predicted)||p.blocked!==null&&typeof p.blocked!=='string')throw Error('invalid outbox record');
  validateOperation(p.operation);validateBeforeEdit(p.operation,p.beforeEdit);
  if(p.operation.workspaceId!==identity.workspaceId||p.operation.deviceId!==identity.deviceId||p.operation.generation!==identity.generation)throw Error('outbox scope mismatch');
  if(p.receipt!==null)checkReceipt(p.receipt,p.operation);
  const targets=new Set(commandTargets(p.operation.command)),seen=new Set<EntityId>();
  if(p.predicted.length>1000)throw Error('invalid prediction count');
  for(const row of p.predicted){
   if(!exact(row,['id','kind','revision'])||typeof row.kind!=='string')throw Error('invalid prediction identity');
   uuid(row.id,'entity');counter(row.revision,'revision');
   if(!targets.has(row.id)||seen.has(row.id))throw Error('invalid prediction target');seen.add(row.id);
  }
}
async function pendingRecords(t:RecordTransaction,m:ReplayMeta){
 const rows=await t.scan('outbox:');
 if(rows.length!==m.pendingCount)throw Error('outbox count mismatch');
 return rows;
}
function decodePending(k:string,raw:string,identity:Identity){
 const p=JSON.parse(raw) as Pending;
 checkPending(k,p,identity);
 return p;
}
export async function checkedPending(t:RecordTransaction,identity:Identity,m:ReplayMeta){
 const rows=await pendingRecords(t,m);
 return rows.map(([k,raw])=>[k,decodePending(k,raw,identity)] as const);
}
export async function firstPending(t:RecordTransaction,identity:Identity,m:ReplayMeta){
 const pair=(await t.scan('outbox:',1))[0];
 if(!pair){if(m.pendingCount!==0)throw Error('outbox count mismatch');return null}
 if(m.pendingCount===0)throw Error('outbox count mismatch');
 return decodePending(pair[0],pair[1],identity);
}
export const predictionKey=(operationId:OperationId,id:EntityId)=>'prediction:'+operationId+':'+id;
export async function readPrediction(t:RecordTransaction,p:Pending,r:Prediction):Promise<EntityRow>{
 const row=await get<EntityRow>(t,predictionKey(p.operation.operationId,r.id));
 validateRow(row,p.operation.workspaceId);
 if(row.id!==r.id||row.kind!==r.kind||row.revision!==r.revision)throw Error('prediction evidence mismatch');
 return row;
}

// A replay summary contains just the facts used to select independent
// commands. Only the current transaction may retain a parsed Pending. A
// reusable summary holds the exact original string instead of that object.
type ReplayEntry=Readonly<{
 key:string;operationId:OperationId;owner:EntityId;accepted:Cursor|null;
 independent:boolean;projects:boolean;body:Pending|string;
}>;
type CachedEntry=ReplayEntry&{readonly body:string};
function describe(k:string,p:Pending):ReplayEntry{
 const {operation,receipt,predicted}=p,c=operation.command;
 return {key:k,operationId:operation.operationId,owner:c.id,
  accepted:receipt?.status==='accepted'?receipt.cursor:null,
  independent:(c.type==='task.edit'||c.type==='task.schedule')&&predicted.every(r=>r.id===c.id),
  projects:predicted.length>0,body:p};
}
function materialize(entry:ReplayEntry):Pending{
 return typeof entry.body==='string'?JSON.parse(entry.body) as Pending:entry.body;
}

// Bound the per-repository cache both by entry count and by retained UTF-16
// payload. Never cache the head, large records, or cross-entity operations.
// Membership, order and bytes always come from a fresh transaction scan.
const cacheLimit=1024,cacheUnits=1024*1024,maxRecordUnits=4096;
export function createOutboxReplay(scope:Identity,incremental:boolean){
 const identity={...scope};
 let previous=new Map<string,CachedEntry>();
 const clear=()=>previous.clear();
 async function queue(t:RecordTransaction,m:ReplayMeta,allowReuse:boolean){
  const rows=await pendingRecords(t,m);
  const next=new Map<string,CachedEntry>();
  let units=0;
  const entries=rows.map(([k,raw],i)=>{
   const keep=allowReuse&&i>0&&raw.length<=maxRecordUnits&&next.size<cacheLimit&&units+raw.length<=cacheUnits;
   if(keep){
    const hit=previous.get(k);
    if(hit?.body===raw){
     next.set(k,hit);
     units+=raw.length;
     return hit;
    }
   }
   const entry=describe(k,decodePending(k,raw,identity));
   if(keep&&entry.independent){
    next.set(k,{...entry,body:raw});
    units+=raw.length;
   }
   return entry;
  });
  // A rollback cannot authorize different bytes on the next scan.
  previous=next;
  return entries;
 }
 return {
  clear,
  async rebuild(t:RecordTransaction,m:ReplayMeta,changed:EntityId[]=[],allowEdits=false){
   const partial=incremental&&allowEdits;
   await replayChecked(t,identity,m,await queue(t,m,partial),changed,partial);
   if(!m.pendingCount)clear();
  },
  async applyReceipt(t:RecordTransaction,m:ReplayMeta,receipt:Receipt){
   const entries=await queue(t,m,incremental);
   const applied=await applyHeadReceipt(t,identity,m,receipt,incremental,entries);
   if(!m.pendingCount)clear();
   return applied;
  }
 };
}

async function hasFocusRepairRisk(t:RecordTransaction,ids:Set<EntityId>){
 // Empty marker families cost one bounded probe, not one read per edit.
 for(const prefix of [listAggregatePrefix+'seen:',evidencePrefix+'seen:',evidencePrefix+'sample-owner:']){
  if(ids.size>1&&!(await t.scan(prefix,1)).length)continue;
  for(const id of ids)if(await t.get(prefix+id)!==undefined)return true;
 }
 return false;
}

// Only a single ordinary edit or scheduling operation can retain a matching
// projection. A focus owner may need redistribution even when its task data
// is unchanged. Incomplete indexes and pending successors use full rebuilds.
async function retainableOwners(t:RecordTransaction,m:ReplayMeta,p:Pending,changed:EntityId[]){
 if(m.pendingCount!==1||p.blocked!==null||p.receipt&&p.receipt.status!=='accepted')return;
 const command=p.operation.command;
 const members=command.type==='transaction.apply'?command.commands:[command];
 if(!members.every(c=>c.type==='task.edit'||c.type==='task.schedule'))return;
 const settled=p.receipt!==null&&BigInt(p.receipt.cursor)<=BigInt(m.cursor);
 const arrived=new Set(changed);
 const owners=new Set(p.predicted.filter(r=>r.kind==='task'&&(settled||arrived.has(r.id))).map(r=>r.id));
 if(!owners.size)return;
 for(const flag of [searchReady,browseReady,planningReady,statisticsReady,reviewReady]){
  if(await t.get(flag)!=='1')return;
 }
 if(!await hasFocusRepairRisk(t,owners))return owners;
}

// Reconstruct the selected operations from this transaction's scan.
async function replayChecked(t:RecordTransaction,identity:Identity,m:ReplayMeta,all:ReplayEntry[],changed:EntityId[],incremental:boolean,receiptTarget?:EntityId){
 const selected=await selectReplay(t,all,m.cursor,changed,incremental,receiptTarget);
 const pending=selected.map(entry=>[entry.key,materialize(entry)] as const);

 // Only the affected entities are reconstructed, not the entire workspace.
 const affected=new Set<EntityId>(changed);
 for(const [,p] of pending)for(const row of p.predicted)affected.add(row.id);
 // Confirmed rows are stable for the rest of this transaction. The bounded
 // reader also serves the receipt checks after optimistic views are restored.
 const confirmed=confirmedReferenceReader(t,identity.workspaceId);
 const retain=incremental&&pending.length===1?await retainableOwners(t,m,pending[0][1],changed):undefined;
 await restoreConfirmedViews(t,identity.workspaceId,affected,confirmed,retain);
 const blocked=new Set<EntityId>(),unavailable=new Set<EntityId>();
 for(const [k,p] of pending){
  const o=p.operation,c=o.command;
  if(p.receipt?.status==='accepted'&&BigInt(p.receipt.cursor)<=BigInt(m.cursor)){
   await settle(t,m,k,p,confirmed);
   continue;
  }
  if(p.receipt&&p.receipt.status!=='accepted'||p.blocked!==null||commandTargets(c).some(id=>blocked.has(id))||c.type==='task.create'&&blocked.has(c.listId)){
   p.blocked=p.blocked??p.receipt?.reason??'predecessor-conflict';for(const id of commandTargets(c))blocked.add(id);await put(t,k,p);continue;
  }
  if(commandTargets(c).some(id=>unavailable.has(id))||c.type==='task.create'&&unavailable.has(c.listId)){for(const id of commandTargets(c))unavailable.add(id);continue}
  // Already committed but not yet confirmed: keep the original optimistic intent.
  const {decision:d}=await planCommand(t,c,identity.workspaceId,p.at,identity.deviceId);
  // Do not block a sent request merely because its corresponding frame arrived
  // before its receipt. Keep immutable operation available for idempotent retry.
  if(d.status!=='accepted'){for(const id of commandTargets(c))unavailable.add(id);continue}
  for(const r of d.rows)await writeView(t,r);
 }
}

async function settle(t:RecordTransaction,m:ReplayMeta,k:string,p:Pending,confirmed:ReturnType<typeof confirmedReferenceReader>){
 const o=p.operation,c=o.command,receipt=p.receipt;
 if(receipt?.status!=='accepted')throw Error('invalid confirmation');
 const row=await confirmed(c.id);
 if(!row||receipt.entityRevision===null||BigInt(row.revision)<BigInt(receipt.entityRevision))throw Error('receipt not represented in confirmed state');
 const anchor=p.predicted.find(r=>r.id===c.id);
 if(anchor&&row.kind!==anchor.kind&&retiredKind(row.kind)!==anchor.kind)throw Error('receipt entity kind mismatch');
 if(multiEntityCommand(c)){
  for(const r of p.predicted){
   const actual=r.id===c.id?row:await confirmed(r.id);
   if(!actual||(actual.kind!==r.kind&&retiredKind(actual.kind)!==r.kind)||BigInt(actual.revision)<BigInt(r.revision))throw Error('incomplete batch confirmation');
  }
  for(const id of commandTargets(c))await t.remove(key('batch-lock:',id));
 }
 for(const r of p.predicted){
  await readPrediction(t,p,r);
  await t.remove(predictionKey(o.operationId,r.id));
 }
 const tail=await get<Tail>(t,key('tail:',c.id));
 if(tail?.operationId===o.operationId)await t.remove(key('tail:',c.id));
 await t.remove(k);
 m.pendingCount--;
 await put(t,key('finished:',o.operationId),receipt);
 await put(t,'history:'+k.slice(7),{operation:o,at:p.at,receipt,outcome:'confirmed',reason:null,beforeEdit:p.beforeEdit} satisfies History);
}

// An edit or schedule depends only on its owner. Neither changes list
// membership, completion, relationships, or any shared business key.
// Include the entire chain for every selected owner, including no-ops.
// Any unproven command or focus frame must use full replay.
async function selectReplay(t:RecordTransaction,all:ReplayEntry[],cursor:Cursor,changed:EntityId[],incremental:boolean,receiptTarget?:EntityId){
 if(!incremental)return all;
 const owners=new Set(changed);
 if(receiptTarget!==undefined)owners.add(receiptTarget);
 for(const entry of all){
  if(!entry.independent)return all;
  if(entry.accepted!==null&&BigInt(entry.accepted)<=BigInt(cursor))owners.add(entry.owner);
 }
 // Full replay briefly removes predicted owners. P1/P3 can queue repairs
 // even during fill, before the task itself reaches the fill cursor.
 const omitted=new Set<EntityId>();
 for(const entry of all)if(entry.projects&&!owners.has(entry.owner))omitted.add(entry.owner);
 if(omitted.size&&await hasFocusRepairRisk(t,omitted))return all;
 return all.filter(entry=>owners.has(entry.owner));
}

// Consume only the head in causal order. A completed operation accepts
// identical retries even after it has left the queue.
async function applyHeadReceipt(t:RecordTransaction,identity:Identity,m:ReplayMeta,receipt:Receipt,incremental:boolean,pending:ReplayEntry[]){
 const pair=pending.find(entry=>entry.operationId===receipt.operationId);
 if(!pair){
  const old=await get<Receipt>(t,key('finished:',receipt.operationId));
  if(old&&canonical(old)===canonical(receipt))return false;
  throw Error('unknown receipt');
 }
 if(pair!==pending[0])throw Error('out-of-order receipt');
 const k=pair.key,p=materialize(pair);
 checkReceipt(receipt,p.operation);
 if(p.receipt&&canonical(p.receipt)!==canonical(receipt))throw Error('receipt changed');
 p.receipt=receipt;
 if(receipt.status!=='accepted')p.blocked=receipt.reason;
 const expected=canonical(p);
 await t.put(k,expected);
 // Re-read just the changed record. A valid-looking but different write
 // must not settle another revision or change the operation being replayed.
 const raw=await t.get(k);
 if(raw===undefined)throw Error('outbox count mismatch');
 const head=decodePending(k,raw,identity);
 if(raw!==expected)throw Error('outbox write mismatch');
 pending[0]=describe(k,head);
 await replayChecked(t,identity,m,pending,[],incremental,head.operation.command.id);
 return true;
}
