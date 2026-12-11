// Isolated recovery drill only. The expected checksum must come from a
// separately trusted inventory; it is not a signature or proof of origin.
import {sha256} from '@noble/hashes/sha2.js';
import {exact} from '../../core/v3/contracts.ts';
import {capacityFileChunks,browserCapacity} from './backup-capacity.ts';
import type {CapacityEstimate} from './backup-capacity.ts';
import {encryptedBackupKind,ENCRYPTED_BACKUP_BYTES_LIMIT,ENCRYPTED_BACKUP_MIN_BYTES} from './backup-encryption.ts';
import {restoreIsolatedBackupEnvelope} from './isolated-encrypted-backup.ts';
import type {RecordStore} from './record-store.ts';

export const LOST_BACKUP_PASSPHRASE_MESSAGE='如果口令已遗失且没有可用的口令副本，此加密备份无法恢复。系统不保存恢复密钥，也不能重置口令解密旧备份。请保留原文件，查找独立保存的口令或其他可用备份。';
export type EncryptedCopyInventory={format:'todo-v3-encrypted-copy-v1';bytes:number;sha256:string};
type Credential={kind:'passphrase';passphrase:string}|{kind:'lost'};
function validateInventory(v:unknown):asserts v is EncryptedCopyInventory{
 if(!exact(v,['format','bytes','sha256'])||v.format!=='todo-v3-encrypted-copy-v1'||typeof v.bytes!=='number'||!Number.isSafeInteger(v.bytes)||v.bytes<ENCRYPTED_BACKUP_MIN_BYTES||v.bytes>ENCRYPTED_BACKUP_BYTES_LIMIT||typeof v.sha256!=='string'||!/^[a-f0-9]{64}$/.test(v.sha256))throw Error('invalid encrypted copy inventory');
}
export async function inventoryEncryptedCopy(file:Blob,signal?:AbortSignal):Promise<EncryptedCopyInventory>{
 signal?.throwIfAborted();
 if(!Number.isSafeInteger(file.size)||file.size<ENCRYPTED_BACKUP_MIN_BYTES||file.size>ENCRYPTED_BACKUP_BYTES_LIMIT||await encryptedBackupKind(file)!=='encrypted')throw Error('invalid encrypted disaster copy');
 const hash=sha256.create();for await(const b of capacityFileChunks(file,signal))hash.update(b);
 signal?.throwIfAborted();
 return {format:'todo-v3-encrypted-copy-v1',bytes:file.size,sha256:Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('')};
}
export async function verifyEncryptedCopy(file:Blob,expected:EncryptedCopyInventory,signal?:AbortSignal){
 validateInventory(expected);
 if(file.size!==expected.bytes)throw Error('disaster copy size mismatch');
 const actual=await inventoryEncryptedCopy(file,signal);
 if(actual.sha256!==expected.sha256)throw Error('disaster copy checksum mismatch');
 return actual;
}
export async function restoreDisasterCopy(store:RecordStore,file:Blob,expected:EncryptedCopyInventory,credential:Credential,estimate:CapacityEstimate=browserCapacity,signal?:AbortSignal){
 signal?.throwIfAborted();
 if(credential.kind==='lost')throw Error(LOST_BACKUP_PASSPHRASE_MESSAGE);
 if(credential.kind!=='passphrase')throw Error('explicit backup credential required');
 await verifyEncryptedCopy(file,expected,signal);
 return restoreIsolatedBackupEnvelope(store,file,{kind:'encrypted',passphrase:credential.passphrase},estimate,{signal});
}
