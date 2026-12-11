import {sha256Bytes,readAttachmentBytes} from './attachment-binary.ts';
import {ATTACHMENT_LIMIT,validAttachmentName,validAttachmentHash,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {AttachmentRow,EntityId,WorkspaceId} from '../../core/v3/contracts.ts';

const DB='todo-v3-attachment-cache',STORE='blobs';
const SCOPE_LIMIT=50*1024*1024,TASK_LIMIT=20;
type Cached={scope:string;id:EntityId;taskId:EntityId;sha256:string;size:number;bytes:ArrayBuffer};
export type AttachmentAvailability='missing'|'local-verified';
const request=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('attachment cache request failed'))});
function completion(tx:IDBTransaction){
 return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('attachment cache transaction aborted'));tx.onerror=()=>{}});
}
/** Binary bytes never enter business records or the Outbox. A synced manifest
 * is NOT evidence that bytes exist on the current device or in cloud storage.
 * The authenticated host must resolve the manifest before calling this cache. */
export async function openV3AttachmentCache(owner:string,workspaceId:WorkspaceId,factory:IDBFactory=globalThis.indexedDB){
 if(owner!=='guest')uuid(owner,'account');uuid(workspaceId,'workspace');
 const scope=JSON.stringify([owner,workspaceId]);
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const r=factory.open(DB,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:['scope','id']});s.createIndex('scope','scope')};
  let blocked=false;r.onblocked=()=>{blocked=true;reject(Error('attachment cache blocked'))};r.onerror=()=>reject(r.error);r.onsuccess=()=>{if(blocked)r.result.close();else resolve(r.result)};
 });
 db.onversionchange=()=>db.close();
 async function transaction<T>(mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>Promise<T>){
  const tx=db.transaction(STORE,mode),done=completion(tx);done.catch(()=>{});
  try{const result=await fn(tx.objectStore(STORE));await done;return result}
  catch(e){try{tx.abort()}catch{}await done.catch(()=>{});throw e}
 }
 const manifest=(row:AttachmentRow)=>{
  validateRow(row,workspaceId);
  if(row.kind!=='attachment'||row.archived)throw Error('attachment unavailable');
 };
 async function put(row:AttachmentRow,blob:Blob){
  manifest(row);const bytes=await readAttachmentBytes(blob);if(bytes.byteLength!==row.size||await sha256Bytes(bytes)!==row.sha256)throw Error('attachment integrity mismatch');
  // Digest outside IDB transaction. Quota and immutable ID are checked within
  // the serialized readwrite transaction across windows.
  await transaction('readwrite',async s=>{
   let total=0,count=0;
   const cursor=s.index('scope').openCursor(IDBKeyRange.only(scope));
   for(let entry=await request(cursor);entry;entry=await request(cursor)){
    const r=entry.value as Cached;
    if(r.scope!==scope||!validAttachmentHash(r.sha256)||!Number.isSafeInteger(r.size)||r.size<1||r.size>ATTACHMENT_LIMIT||!(r.bytes instanceof ArrayBuffer)||r.bytes.byteLength!==r.size)throw Error('corrupt attachment cache');
    if(r.id===row.id){if(r.sha256!==row.sha256||r.size!==row.size||r.taskId!==row.taskId)throw Error('immutable attachment identity');entry.continue();continue}
    total+=r.size;if(r.taskId===row.taskId)count++;entry.continue();
   }
   if(total+row.size>SCOPE_LIMIT||count>=TASK_LIMIT)throw Error('attachment cache quota exceeded');
   await request(s.put({scope,id:row.id,taskId:row.taskId,sha256:row.sha256,size:row.size,bytes} satisfies Cached));
  });
 }
 async function read(row:AttachmentRow):Promise<Blob|undefined>{
  manifest(row);
  const r=await transaction('readonly',s=>request(s.get([scope,row.id]))) as Cached|undefined;
  if(!r)return undefined;
  if(r.scope!==scope||r.id!==row.id||r.taskId!==row.taskId||r.size!==row.size||r.sha256!==row.sha256||!(r.bytes instanceof ArrayBuffer)||r.bytes.byteLength!==row.size||await sha256Bytes(r.bytes)!==row.sha256)throw Error('attachment integrity mismatch');
  return new Blob([r.bytes],{type:'application/octet-stream'});
 }
 async function readForBackup(row:AttachmentRow):Promise<Blob|undefined>{
  validateRow(row,workspaceId);
  if(row.kind!=='attachment')throw Error('invalid attachment manifest');
  const r=await transaction('readonly',s=>request(s.get([scope,row.id]))) as Cached|undefined;
  if(!r)return undefined;
  if(r.scope!==scope||r.id!==row.id||r.taskId!==row.taskId||r.size!==row.size||r.sha256!==row.sha256||!(r.bytes instanceof ArrayBuffer)||r.bytes.byteLength!==row.size)throw Error('attachment cache identity mismatch: '+row.id);
  // IDB's legacy ArrayBuffer value materializes one <=10MiB file; callers
  // slice and hash in bounded chunks. No whole cache is loaded.
  return new Blob([r.bytes],{type:'application/octet-stream'});
 }
 return {put,read,readForBackup,async availability(row:AttachmentRow):Promise<AttachmentAvailability>{return await read(row)?'local-verified':'missing'},
  async evict(id:EntityId){uuid(id,'entity');await transaction('readwrite',s=>request(s.delete([scope,id])))},
  close(){db.close()}};
}
export async function describeV3Attachment(name:string,blob:Blob){
 if(!validAttachmentName(name))throw Error('invalid attachment name');
 const bytes=await readAttachmentBytes(blob);return {name,size:bytes.byteLength,sha256:await sha256Bytes(bytes)};
}
