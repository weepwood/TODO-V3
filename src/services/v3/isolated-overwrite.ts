import {canonical,uuid,counter,nextCounter} from '../../core/v3/contracts.ts';
import type {Cursor} from '../../core/v3/contracts.ts';
import {createBackupValidationStage} from './backup-validation.ts';
import {createIsolatedRecovery} from './backup-restore.ts';
import {get,put} from './record-json.ts';
import type {RecordStore} from './record-store.ts';

// Only independent recovered generations can be registered. Ordinary account
// scopes are not accepted. The slot record is the sole active-root authority.
const catalog='backup-overwrite-catalog:v1',slotKey=(id:string)=>'slot:'+uuid(id,'slot'),attemptKey=(id:string)=>'attempt:'+uuid(id,'attempt');
const ownerKey=(id:string)=>'owner:'+uuid(id,'restore');
const MAX_PROTECTIONS=3;
type Protection={generation:string;token:string;sha256:string;records:number;viewVersion:string;createdAt:string};
type Slot={id:string;active:string;version:Cursor;protections:Protection[];pending:string|null};
type Attempt={id:string;slot:string;kind:'overwrite'|'rollback';old:string;phase:'building'|'aborting'|'aborted'|'committed'|'done';candidate:string|null;protection:Protection|null;protectionId:string|null};
export type OverwriteCheckpoint='protection-write'|'protection-verified'|'candidate-verified'|'before-switch'|'switch-transaction'|'after-switch'|'rollback-transaction'|'rollback-after';
type Options={signal?:AbortSignal;checkpoint?:(p:OverwriteCheckpoint)=>void};
const bytes64=(b:Uint8Array)=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
const spoolScope=(id:string)=>'backup-overwrite-spool:'+id;
export function createIsolatedOverwrite(store:RecordStore){
 const recovery=createIsolatedRecovery(store);
 const readSlot=async(id:string)=>store.transact(catalog,'readonly',t=>get<Slot>(t,slotKey(id)));
 const attempt=async(id:string)=>store.transact(catalog,'readonly',t=>get<Attempt>(t,attemptKey(id)));
 async function create(generation:string){
  if(!await recovery.open(generation))throw Error('isolated generation unavailable');
  const id=crypto.randomUUID();
  await recovery.assertUnprotected(generation);
  await store.transact(catalog,'readwrite',async t=>{
   if(await t.get(ownerKey(generation))!==undefined)throw Error('generation already owned');
   const s:Slot={id,active:generation,version:counter('1','cursor'),protections:[],pending:null};
   await put(t,slotKey(id),s);await put(t,ownerKey(generation),id);
  });return id;
 }
 async function open(id:string){
  const s=await readSlot(id);if(!s)throw Error('isolated slot unavailable');
  const workspace=await recovery.open(s.active);if(!workspace)throw Error('active generation missing');
  return {slot:s,workspace};
 }
 async function begin(id:string,version:Cursor,kind:Attempt['kind'],protectionId?:string){
  return store.transact(catalog,'readwrite',async t=>{
   const s=await get<Slot>(t,slotKey(id));if(!s||s.version!==counter(version,'cursor'))throw Error('slot version changed');
   if(s.pending)throw Error('recover interrupted slot operation first');
   if(kind==='overwrite'&&s.protections.length>=MAX_PROTECTIONS)throw Error('protection retention limit; no automatic deletion');
   if(kind==='rollback'&&!s.protections.some(p=>p.generation===protectionId))throw Error('unknown protection snapshot');
   const a:Attempt={id:crypto.randomUUID(),slot:id,kind,old:s.active,phase:'building',candidate:null,protection:null,protectionId:null};
   await put(t,attemptKey(a.id),a);await put(t,slotKey(id),{...s,pending:a.id});return {s,a};
  });
 }
 async function update(id:string,patch:Partial<Pick<Attempt,'candidate'|'protection'|'protectionId'>>){
  return store.transact(catalog,'readwrite',async t=>{
   const a=await get<Attempt>(t,attemptKey(id));if(!a||a.phase!=='building')throw Error('slot operation fence changed');
   const s=await get<Slot>(t,slotKey(a.slot));if(s?.pending!==id||s.active!==a.old)throw Error('slot operation fence changed');
   const next={...a,...patch};
   if(patch.protection){
    const k=ownerKey(patch.protection.generation);if(await t.get(k)!==undefined)throw Error('protection generation already owned');
    await put(t,k,a.slot);
   }
   await put(t,attemptKey(id),next);return next;
  });
 }
 async function clearSpool(id:string){
  for(;;){const n=await store.transact(spoolScope(id),'readwrite',async t=>{const page=await t.scan('frame:',16);for(const [k] of page)await t.remove(k);return page.length});if(!n)return}
 }
 // Durable disk spool of bounded chunks; restore consumes the independent
 // byte stream, not the in-memory source workspace or unchecked copy.
 async function clone(generation:string,token:string,target:string,job:string,at:string,options:Options,protection=false){
  let frames=0;
  const result=await recovery.exportIsolated(generation,token,crypto.randomUUID(),at,async b=>{
   for(let i=0;i<b.length;i+=65536){options.signal?.throwIfAborted();
    if(protection)options.checkpoint?.('protection-write');
    const value=bytes64(b.subarray(i,i+65536)),key='frame:'+String(frames++).padStart(12,'0');
    await store.transact(spoolScope(job),'readwrite',t=>put(t,key,value));
   }
  },options.signal,job);
  async function* chunks(){
   let after:string|undefined,n=0;
   for(;;){const page=await store.transact(spoolScope(job),'readonly',t=>t.scan('frame:',1,after));if(!page.length)break;
    const [k,b]=page[0];if(k!=='frame:'+String(n++).padStart(12,'0'))throw Error('protection spool sequence mismatch');yield Uint8Array.from(atob(JSON.parse(b)),c=>c.charCodeAt(0));after=k}
   if(n!==frames)throw Error('protection spool truncated');
  }
  const root=await recovery.restore(target,chunks(),{signal:options.signal});
  if(root.sha256!==result.sha256||root.records!==result.count||root.visible!==result.visible||root.restoredVersion!==result.viewVersion)throw Error('protection snapshot verification failed');
  if(await recovery.pin(target,job)!==result.viewVersion)throw Error('protection snapshot changed');
  await clearSpool(job);
  return {generation:target,token:job,sha256:result.sha256,records:result.count,viewVersion:result.viewVersion,createdAt:at};
 }
 async function publish(a:Attempt,expected:Cursor,options:Options){
  options.signal?.throwIfAborted();options.checkpoint?.('before-switch');
  await store.transact(catalog,'readwrite',async t=>{
   const s=await get<Slot>(t,slotKey(a.slot)),j=await get<Attempt>(t,attemptKey(a.id));
   if(!s||s.pending!==a.id||s.active!==a.old||s.version!==expected||!j||j.phase!=='building'||canonical(j)!==canonical(a)||!a.candidate||a.kind==='overwrite'&&!a.protection)throw Error('slot publication fence changed');
   if(await t.get(ownerKey(a.candidate))!==undefined)throw Error('candidate already owned');
   const protections=a.kind==='overwrite'?[...s.protections,a.protection!]:s.protections;
   if(protections.length>MAX_PROTECTIONS)throw Error('protection retention limit');
   await put(t,slotKey(s.id),{...s,active:a.candidate,version:nextCounter(s.version,'cursor'),protections});
   await put(t,ownerKey(a.candidate),s.id);await put(t,attemptKey(a.id),{...a,phase:'committed'});
   options.checkpoint?.(a.kind==='rollback'?'rollback-transaction':'switch-transaction');
  });
  options.checkpoint?.(a.kind==='rollback'?'rollback-after':'after-switch');
  await recoverInterrupted(a.slot);
 }
 // Called explicitly after a worker stops. The same catalog CAS prevents
 // abandoned workers from publishing. Committed attempts release only the
 // new root; retired roots and protection snapshots remain pinned.
 async function recoverInterrupted(slotId:string){
  const a=await store.transact(catalog,'readwrite',async t=>{
   const s=await get<Slot>(t,slotKey(slotId));if(!s)throw Error('isolated slot unavailable');if(!s.pending)return null;
   const j=await get<Attempt>(t,attemptKey(s.pending));if(!j||j.slot!==slotId)throw Error('missing slot journal');
   if(j.phase==='committed'){if(s.active!==j.candidate)throw Error('committed slot mismatch');return j}
   if(j.phase!=='building'&&j.phase!=='aborting')throw Error('invalid interrupted slot journal');
   if(s.active!==j.old)throw Error('interrupted slot mismatch');
   const next={...j,phase:'aborting'} as const;await put(t,attemptKey(j.id),next);return next;
  });
  if(!a)return;
  if(a.phase==='committed')await recovery.release(a.candidate!,a.id);
  else{
   await recovery.release(a.old,a.id);
   // A failed unpublished candidate can be reclaimed; a completely
   // published candidate/protection remains explicitly retained in journal.
   for(const id of [a.candidate,a.protectionId])if(id){
    if(!await recovery.open(id))await recovery.cleanup(id);
   }
  }
  await clearSpool(a.id);
  await createBackupValidationStage(store,a.id).clear();
  await store.transact(catalog,'readwrite',async t=>{
   const s=await get<Slot>(t,slotKey(slotId)),j=await get<Attempt>(t,attemptKey(a.id));
   if(!s||s.pending!==a.id||j?.phase!==a.phase)throw Error('slot recovery fence changed');
   await put(t,attemptKey(a.id),{...j,phase:a.phase==='committed'?'done':'aborted'});await put(t,slotKey(slotId),{...s,pending:null});
  });
 }
 async function overwrite(id:string,version:Cursor,incoming:AsyncIterable<Uint8Array>,at:string,options:Options={}){
  const {s,a}=await begin(id,version,'overwrite');
  await recovery.pin(s.active,a.id);
  const protectionId=await recovery.reserve();await update(a.id,{protectionId});
  const protection=await clone(s.active,a.id,protectionId,a.id,at,options,true);
  await update(a.id,{protection});options.checkpoint?.('protection-verified');
  const candidate=await recovery.reserve();await update(a.id,{candidate});
  const root=await recovery.restore(candidate,incoming,{signal:options.signal});
  if(await recovery.pin(candidate,a.id)!==root.restoredVersion)throw Error('candidate changed before switch');
  options.checkpoint?.('candidate-verified');
  await publish(await update(a.id,{}),version,options);
  return open(id);
 }
 async function rollback(id:string,version:Cursor,protectionId:string,at:string,options:Options={}){
  const {s,a}=await begin(id,version,'rollback',protectionId),protection=s.protections.find(p=>p.generation===protectionId)!;
  await recovery.pin(s.active,a.id);
  const candidate=await recovery.reserve();await update(a.id,{candidate});
  // Clone the immutable protection; leave it pinned for subsequent recovery.
  const snapshot=await recovery.open(protection.generation);
  if(!snapshot||snapshot.root.sha256!==protection.sha256||snapshot.root.records!==protection.records||snapshot.root.restoredVersion!==protection.viewVersion)throw Error('protection root identity mismatch');
  const copy=await clone(protection.generation,protection.token,candidate,a.id,at,options);
  if(copy.records!==protection.records||copy.viewVersion!==protection.viewVersion)throw Error('protection snapshot changed');
  await publish(await update(a.id,{}),version,options);return open(id);
 }
 async function history(id:string,after?:string,limit=100){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid history limit');
  return store.transact(catalog,'readonly',async t=>{
   const page=await t.scan('attempt:',limit,after===undefined?undefined:attemptKey(after));
   return {attempts:page.map(([,v])=>JSON.parse(v) as Attempt).filter(a=>a.slot===id),next:page.length===limit?page.at(-1)![0].slice(8):null};
  });
 }
 return {create,open,overwrite,rollback,recoverInterrupted,history};
}
