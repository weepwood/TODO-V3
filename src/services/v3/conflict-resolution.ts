import {sha256} from '@noble/hashes/sha2.js';
import {canonical,uuid,validateOperation,validateRow} from '../../core/v3/contracts.ts';
import type {DeviceId,OperationId,EntityRow} from '../../core/v3/contracts.ts';
import {validateConflictResolution,validateConflictAudit,matchConflictAudit} from '../../core/v3/conflict-resolution.ts';
import type {ConflictAudit,ConflictResolution} from '../../core/v3/conflict-resolution.ts';
import {get} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';

export const conflictResolutionKey=(id:string)=>'conflict-resolution:'+uuid(id,'operation');
export const conflictAuditKey=(id:string)=>'conflict-audit:'+uuid(id,'decision');
export function conflictEvidenceDigest(evidence:unknown,predictions:readonly unknown[]){
 const h=sha256.create(),enc=new TextEncoder();
 // Length-independent framing: canonical JSON per line, in original prediction order.
 h.update(enc.encode(canonical(evidence)+'\n'));
 for(const row of predictions)h.update(enc.encode(canonical(row)+'\n'));
 return Array.from(h.digest(),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function readConflictResolution(t:RecordTransaction,id:OperationId,device:DeviceId){
 const state=await get<ConflictResolution>(t,conflictResolutionKey(id));
 if(state===undefined)return {status:'unresolved' as const,audit:null};
 validateConflictResolution(state);if(state.operationId!==id)throw Error('conflict resolution identity mismatch');
 const audit=await get<ConflictAudit>(t,conflictAuditKey(state.eventId));validateConflictAudit(audit);matchConflictAudit(state,audit,device);
 const evidence=await get<{operation:unknown;predicted:Pick<EntityRow,'id'|'kind'|'revision'>[]}>(t,'conflict:'+id);
 if(!evidence)throw Error('conflict evidence missing');validateOperation(evidence.operation);
 if(evidence.operation.operationId!==id||evidence.operation.deviceId!==device||!Array.isArray(evidence.predicted))throw Error('invalid conflict evidence identity');
 const predictions=[];for(const r of evidence.predicted){
  const row=await get<EntityRow>(t,'prediction:'+id+':'+r.id);validateRow(row,evidence.operation.workspaceId);
  if(row.id!==r.id||row.kind!==r.kind||row.revision!==r.revision)throw Error('conflict prediction mismatch');predictions.push(row);
 }
 if(conflictEvidenceDigest(evidence,predictions)!==audit.evidenceSha256)throw Error('conflict evidence checksum mismatch');
 if(audit.confirmedOperationId){
  const receipt=await get<{status:string;operationId:string;deviceId:string;workspaceId:string;generation:string}>(t,'finished:'+audit.confirmedOperationId);
  if(receipt?.status!=='accepted'||receipt.operationId!==audit.confirmedOperationId||receipt.deviceId!==device||receipt.workspaceId!==evidence.operation.workspaceId||receipt.generation!==evidence.operation.generation||await t.get('identity:'+audit.confirmedOperationId)===undefined)throw Error('conflict resolution proof missing');
 }
 return {status:state.status,audit};
}
// Bounded scan pages; an old evidence record without explicit status is open.
// Missing or malformed resolution/audit fails closed, never silently unblocks.
export async function hasUnresolvedConflicts(t:RecordTransaction,device:DeviceId){
 let after:string|undefined;
 for(;;){
  const page=await t.scan('conflict:',1,after);if(!page.length)return false;
  for(const [key] of page){
   const id=uuid(key.slice('conflict:'.length),'operation');
   if((await readConflictResolution(t,id,device)).status==='unresolved')return true;
  }
  after=page[page.length-1][0];
 }
}
