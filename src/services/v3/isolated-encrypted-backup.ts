// Explicit isolated import/export boundary. No production entry is wired.
import type {RecordStore} from './record-store.ts';
import {backupBlobBytes,capacityFileChunks,capacityPlan,checkBackupCapacity,browserCapacity} from './backup-capacity.ts';
import type {CapacityEstimate} from './backup-capacity.ts';
import {createIsolatedRecovery} from './backup-restore.ts';
import {decryptBackup,encryptBackup,encryptedBackupKind,ENCRYPTED_BACKUP_BYTES_LIMIT} from './backup-encryption.ts';
type Options=Parameters<ReturnType<typeof createIsolatedRecovery>['restore']>[2];
type Mode={kind:'encrypted';passphrase:string}|{kind:'plaintext';acknowledgeUnencrypted:true};
const plain=(mode:Mode)=>mode.kind==='plaintext'&&mode.acknowledgeUnencrypted===true;
export async function exportIsolatedBackupEnvelope<T>(mode:Mode,produce:(write:(chunk:Uint8Array)=>Promise<void>)=>Promise<T>,sink:(chunk:Uint8Array)=>Promise<void>,signal?:AbortSignal){
 if(mode.kind==='encrypted')return {kind:'encrypted' as const,...await encryptBackup(produce,sink,mode.passphrase,signal)};
 if(!plain(mode))throw Error('explicit plaintext acknowledgement required');
 signal?.throwIfAborted();
 return {kind:'plaintext' as const,result:await produce(sink)};
}
export async function restoreIsolatedBackupEnvelope(store:RecordStore,file:Blob,mode:Mode,estimate:CapacityEstimate=browserCapacity,options?:Options){
 const signal=options?.signal;signal?.throwIfAborted();
 // Freeze the explicitly selected interpretation before awaiting file/estimate IO.
 const selected=mode.kind==='encrypted'?{kind:'encrypted' as const,passphrase:mode.passphrase}:{kind:'plaintext' as const,acknowledged:plain(mode)};
 const kind=await encryptedBackupKind(file);
 if(selected.kind==='encrypted'&&kind!=='encrypted')throw Error('encrypted backup required; no plaintext fallback');
 if(selected.kind!=='encrypted'&&(!selected.acknowledged||kind==='encrypted'))throw Error('explicit plaintext acknowledgement required; encrypted backup requires passphrase');
 const size=selected.kind==='encrypted'?file.size:backupBlobBytes(file);
 if(!size||size>ENCRYPTED_BACKUP_BYTES_LIMIT)throw Error('invalid encrypted backup size');
 const capacity=await checkBackupCapacity(capacityPlan('restore',size),estimate);
 const recovery=createIsolatedRecovery(store);
 signal?.throwIfAborted();
 const iterator=selected.kind==='encrypted'?decryptBackup(file,selected.passphrase,signal):capacityFileChunks(file,signal);
 let id:string|undefined;
 try{
  // Authenticate the first segment before reserving any storage. Later
  // segments may be staged only behind the existing atomic root fence.
  const first=await iterator.next();if(first.done)throw Error('empty backup');
  signal?.throwIfAborted();
  id=await recovery.reserve();
  const chunks=async function*(){yield first.value;for await(const b of iterator)yield b};
  return {capacity,root:await recovery.restore(id,chunks(),options)};
 }catch(e){
  // Do not remove a root that was atomically published before an injected
  // failure. Cleanup is fenced, and interrupted cleanup remains discoverable.
  if(id&&!await recovery.open(id))await recovery.cleanup(id);
  throw e;
 }finally{await iterator.return?.(undefined)}
}
