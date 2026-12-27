import type {CapacityEstimate} from './backup-capacity.ts';
import {browserCapacity,capacityPlan,checkBackupCapacity,backupBlobBytes} from './backup-capacity.ts';
import {openV3IndexedDB} from './indexeddb.ts';
import {openV3AttachmentCache} from './attachment-cache.ts';
import {backupPreferences,exportLocalBackup,inspectFullBackup} from './backup-export.ts';
import {webBackupCaptureLease} from './backup-capture.ts';
import {createBackupValidationStage} from './backup-validation.ts';
import {isBackupPreference} from '../../core/v3/backup-registry.ts';
import type {BackupSource} from '../../core/v3/backup-registry.ts';

// Account-scoped legacy preferences are captured as such, never scan another
// account or V2 keys. All cooperating writers hold the owner shared lease.
function browserPreferences(owner:string,storage:Storage){
 const prefix='todo-v3-ui:'+owner+':';
 const draftKeys:string[]=[];
 for(let i=0;i<storage.length;i++){const k=storage.key(i);if(!k?.startsWith(prefix))continue;const key=k.slice(prefix.length);
  if(!isBackupPreference(key))throw Error('unregistered backup preference: '+key);
  if(key.startsWith('todo-note-draft-v1:'))draftKeys.push(key);
 }
 return backupPreferences(key=>storage.getItem(key==='theme'?'todo-v3-theme:'+owner:key==='todo-appearance-v1'?'todo-account:'+owner+':'+key:prefix+key),draftKeys);
}
const empty=async function*(){};
export async function exportBrowserBackup(owner:string,source:BackupSource,backupId:string,at:string,sink:(chunk:Uint8Array)=>Promise<void>,signal?:AbortSignal,estimate:CapacityEstimate=browserCapacity){
 const store=await openV3IndexedDB(owner),stage=createBackupValidationStage(store,crypto.randomUUID());
 let started=false;
 let cache:Awaited<ReturnType<typeof openV3AttachmentCache>>|undefined;
 try{
  return await exportLocalBackup(store,source,webBackupCaptureLease(owner,source),{preferences:()=>browserPreferences(owner,localStorage),attachmentMetadata:empty},backupId,at,async b=>{started=true;await sink(b)},signal,{stage,capacity:estimate,readAttachment:async row=>{cache??=await openV3AttachmentCache(owner,source.workspaceId);return cache.readForBackup(row)}});
 }finally{try{if(started)await stage.clear()}finally{cache?.close();store.close()}}
}
export async function* backupFileChunks(file:Blob,signal?:AbortSignal){
 for(let i=0;i<file.size;i+=65536){signal?.throwIfAborted();yield new Uint8Array(await file.slice(i,i+65536).arrayBuffer())}
}
export async function inspectBrowserBackup(owner:string,file:File,signal?:AbortSignal){
 await checkBackupCapacity(capacityPlan('inspect',backupBlobBytes(file)),browserCapacity);
 const store=await openV3IndexedDB(owner),stage=createBackupValidationStage(store,crypto.randomUUID());
 try{return await inspectFullBackup(backupFileChunks(file,signal),stage,signal)}
 finally{try{await stage.clear()}finally{store.close()}}
}

export {createBackupDownloadSink} from './backup-download.ts';
