import type {RecordStore} from './record-store.ts';
import {BACKUP_BYTES_LIMIT} from './backup-codec.ts';

export type CapacityEstimate=()=>Promise<{usage?:number;quota?:number}>;
export type CapacityOperation='backup'|'restore'|'overwrite'|'merge'|'rollback'|'inspect';
export type CapacityPlan={operation:CapacityOperation;incomingBytes:number;baseBytes:number;outputBytes:number;validationBytes:number;indexBytes:number;protectionBytes:number;spoolBytes:number;reserveBytes:number;requiredBytes:number};
const encoder=new TextEncoder();
export const utf8Bytes=(s:string)=>encoder.encode(s).byteLength;
const valid=(n:number)=>Number.isSafeInteger(n)&&n>=0;
// Small archives are calibrated on enforced logical record-byte quotas.
// Large restore keeps >=10x input: 10k SQLite physical peak was 6.32x,
// giving 1.58x margin. Transition is deliberately conservative; browser
// physical amplification at intermediate sizes is not yet measured.
const scale=(bytes:number)=>Math.max(0,Math.min(1,(bytes-256*1024)/(8*1024*1024-256*1024)));
const weighted=(bytes:number,small:number,large:number)=>Math.ceil(bytes*(small+(large-small)*scale(bytes)));
export function capacityPlan(operation:CapacityOperation,incomingBytes:number,baseBytes=0):CapacityPlan{
 if(!valid(incomingBytes)||!valid(baseBytes))throw Error('invalid backup capacity size');
 const combined=incomingBytes+baseBytes;
 const outputBytes=operation==='backup'?incomingBytes:0;
 const validationBytes=operation==='backup'?weighted(incomingBytes,.8,2):operation==='inspect'?weighted(incomingBytes,2,3):operation==='merge'?weighted(combined,2,6):weighted(incomingBytes,1.5,3);
 const indexBytes=operation==='merge'?weighted(combined,3,10):operation==='restore'||operation==='overwrite'?weighted(incomingBytes,2.5,7):0;
 const protectionBytes=operation==='overwrite'||operation==='rollback'?weighted(baseBytes,1.5,8):0;
 const spoolBytes=operation==='merge'?weighted(combined,3,8):operation==='overwrite'||operation==='rollback'?weighted(baseBytes,.5,3):0;
 const reserveBytes=8192;
 const requiredBytes=outputBytes+validationBytes+indexBytes+protectionBytes+spoolBytes+reserveBytes;
 if(!valid(requiredBytes))throw Error('backup capacity estimate overflow');
 return {operation,incomingBytes,baseBytes,outputBytes,validationBytes,indexBytes,protectionBytes,spoolBytes,reserveBytes,requiredBytes};
}
export class BackupCapacityError extends Error{
 readonly plan:CapacityPlan;readonly availableBytes:number;
 constructor(plan:CapacityPlan,availableBytes:number){
  super('backup capacity insufficient: '+plan.operation+' requires '+plan.requiredBytes+' bytes; available '+availableBytes+' bytes');this.name='BackupCapacityError';this.plan=plan;this.availableBytes=availableBytes;
 }
}
export async function checkBackupCapacity(plan:CapacityPlan,estimate:CapacityEstimate){
 let result:Awaited<ReturnType<CapacityEstimate>>;
 try{result=await estimate()}catch{return {plan,availableBytes:null,confidence:'unknown' as const}}
 const {usage,quota}=result??{};
 if(typeof usage!=='number'||typeof quota!=='number'||!valid(usage)||!valid(quota)||quota===0)return {plan,availableBytes:null,confidence:'unknown' as const};
 const availableBytes=Math.max(0,quota-usage);
 if(availableBytes<plan.requiredBytes)throw new BackupCapacityError(plan,availableBytes);
 return {plan,availableBytes,confidence:'estimate' as const};
}
export const browserCapacity:CapacityEstimate=async()=>globalThis.navigator?.storage?.estimate?.()??{};
// Conservative archive bound from physical records, including already encoded
// source attachments and nested archives. No writes or full materialization.
export async function estimateGenerationBytes(store:RecordStore,id:string,signal?:AbortSignal){
 let after:string|undefined,bytes=16384;
 for(;;){
  signal?.throwIfAborted();
  const page=await store.transact('backup-restore-generation:'+id,'readonly',t=>t.scan('',1,after));
  if(!page.length)return bytes;
  for(const [k,v] of page){bytes+=utf8Bytes(k)+utf8Bytes(v)+256;after=k}
  if(!valid(bytes))throw Error('backup capacity estimate overflow');
 }
}
export function backupBlobBytes(file:Blob){
 if(!valid(file.size)||file.size===0||file.size>BACKUP_BYTES_LIMIT)throw Error('invalid backup file size');
 return file.size;
}
export async function* capacityFileChunks(file:Blob,signal?:AbortSignal){
 for(let offset=0;offset<file.size;offset+=65536){signal?.throwIfAborted();yield new Uint8Array(await file.slice(offset,offset+65536).arrayBuffer())}
}
