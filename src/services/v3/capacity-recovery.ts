import {createIsolatedRecovery} from './backup-restore.ts';
import {createIsolatedOverwrite} from './isolated-overwrite.ts';
import {backupBlobBytes,capacityFileChunks,capacityPlan,checkBackupCapacity,estimateGenerationBytes,browserCapacity} from './backup-capacity.ts';
import type {CapacityEstimate} from './backup-capacity.ts';
import type {RecordStore} from './record-store.ts';
import type {Cursor} from '../../core/v3/contracts.ts';

type RecoveryOptions=Parameters<ReturnType<typeof createIsolatedRecovery>['restore']>[2];
type SlotOptions=Parameters<ReturnType<typeof createIsolatedOverwrite>['overwrite']>[4];
// Isolated, sized-input boundary. The raw streaming primitives remain
// internal protocol/fault-test building blocks, not product entry points.
export function createCapacityRecovery(store:RecordStore,estimate:CapacityEstimate=browserCapacity){
 const recovery=createIsolatedRecovery(store),slots=createIsolatedOverwrite(store);
 async function restore(file:Blob,options?:RecoveryOptions){
  const capacity=await checkBackupCapacity(capacityPlan('restore',backupBlobBytes(file)),estimate);
  const id=await recovery.reserve();
  try{return {capacity,root:await recovery.restore(id,capacityFileChunks(file,options?.signal),options)}}
  catch(e){if(e instanceof Error&&e.name==='QuotaExceededError'){
   if(!await recovery.open(id))await recovery.cleanup(id);
  }throw e}
 }
 async function slotPreflight(operation:'overwrite'|'merge'|'rollback',id:string,version:Cursor,inputBytes:number,signal?:AbortSignal,protection?:string){
  const current=await slots.open(id);
  if(current.slot.version!==version||current.slot.pending)throw Error('slot capacity fence changed');
  if(operation==='rollback'&&!current.slot.protections.some(p=>p.generation===protection))throw Error('unknown protection snapshot');
  const base=await estimateGenerationBytes(store,protection??current.slot.active,signal);
  return checkBackupCapacity(capacityPlan(operation,inputBytes,base),estimate);
 }
 async function overwrite(id:string,version:Cursor,file:Blob,at:string,options?:SlotOptions){
  const capacity=await slotPreflight('overwrite',id,version,backupBlobBytes(file),options?.signal);
  return {capacity,...await slots.overwrite(id,version,capacityFileChunks(file,options?.signal),at,options)}
 }
 async function merge(id:string,version:Cursor,file:Blob,at:string,options?:SlotOptions){
  const capacity=await slotPreflight('merge',id,version,backupBlobBytes(file),options?.signal);
  return {capacity,...await slots.merge(id,version,capacityFileChunks(file,options?.signal),at,options)}
 }
 async function rollback(id:string,version:Cursor,protection:string,at:string,options?:SlotOptions){
  const capacity=await slotPreflight('rollback',id,version,0,options?.signal,protection);
  return {capacity,...await slots.rollback(id,version,protection,at,options)}
 }
 async function backup(id:string,backupId:string,at:string,sink:(b:Uint8Array)=>Promise<void>,signal?:AbortSignal){
  const capacity=await checkBackupCapacity(capacityPlan('backup',await estimateGenerationBytes(store,id,signal)),estimate);
  const token=crypto.randomUUID();await recovery.pin(id,token);
  try{return {capacity,...await recovery.exportIsolated(id,token,backupId,at,sink,signal)}}
  finally{await recovery.release(id,token)}
 }
 return {restore,overwrite,merge,rollback,backup};
}
