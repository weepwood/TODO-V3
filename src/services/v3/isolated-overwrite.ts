import {backupHeader,exportBackup,inspectBackup} from './backup-codec.ts';
import {mergeFingerprint} from './merge-mapping.ts';
import type {MergeManifest,MergeResolution,MergeReport} from '../../core/v3/merge-mapping.ts';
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
type Attempt={id:string;slot:string;kind:'overwrite'|'rollback'|'merge'|'merge-resolution'|'delete-protection';old:string;phase:'building'|'aborting'|'aborted'|'committed'|'done';candidate:string|null;protection:Protection|null;protectionId:string|null};
export type OverwriteCheckpoint='protection-write'|'protection-verified'|'candidate-verified'|'before-switch'|'switch-transaction'|'after-switch'|'rollback-transaction'|'rollback-after'|'merge-input'|'merge-validated'|'merge-candidate';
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
  for(;;){const n=await store.transact(spoolScope(id),'readwrite',async t=>{const page=await t.scan('',1);for(const [k] of page)await t.remove(k);return page.length});if(!n)return}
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
   if(j.kind==='delete-protection'){if(j.phase!=='building'||s.active!==j.old||!j.protection||s.active===j.protection.generation||!s.protections.some(p=>canonical(p)===canonical(j.protection)))throw Error('invalid protection deletion journal');return j}
   if(j.phase==='committed'){if(s.active!==j.candidate)throw Error('committed slot mismatch');return j}
   if(j.phase!=='building'&&j.phase!=='aborting')throw Error('invalid interrupted slot journal');
   if(s.active!==j.old)throw Error('interrupted slot mismatch');
   const next={...j,phase:'aborting'} as const;await put(t,attemptKey(j.id),next);return next;
  });
  if(!a)return;
  if(a.kind==='delete-protection'){
   const deletion=a;
   const p=deletion.protection;
   if(!p||deletion.phase!=='building')throw Error('invalid protection deletion journal');
   await recovery.discardProtection(p.generation,p.token);
   await store.transact(catalog,'readwrite',async t=>{
    const s=await get<Slot>(t,slotKey(slotId)),j=await get<Attempt>(t,attemptKey(deletion.id));
    if(j?.phase==='done')return;
    if(!s||s.pending!==deletion.id||s.active!==deletion.old||canonical(j)!==canonical(deletion))throw Error('protection deletion fence changed');
    await put(t,attemptKey(deletion.id),{...deletion,phase:'done'});
    await put(t,slotKey(slotId),{...s,pending:null,version:nextCounter(s.version,'cursor'),protections:s.protections.filter(x=>x.generation!==p.generation)});
   });
   return;
  }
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
 // Spool each input in bounded frames; parsing and validation never
 // depend on a live connection or a whole-file allocation.
 function mergeSpool(job:string,part:string){
  const prefix=part+':';let count=0;
  return {
   get count(){return count},
   async write(b:Uint8Array){
    for(let i=0;i<b.length;i+=65536){
     const key=prefix+String(count++).padStart(12,'0'),value=bytes64(b.subarray(i,i+65536));
     await store.transact(spoolScope(job),'readwrite',t=>put(t,key,value));
    }
   },
   async *read(){
    let after:string|undefined,n=0;
    for(;;){const page=await store.transact(spoolScope(job),'readonly',t=>t.scan(prefix,1,after));if(!page.length)break;
     const [k,b]=page[0];if(k!==prefix+String(n++).padStart(12,'0'))throw Error('merge spool sequence mismatch');
     yield Uint8Array.from(atob(JSON.parse(b)),c=>c.charCodeAt(0));after=k;
    }
    if(n!==count)throw Error('merge spool truncated');
   }
  };
 }
 async function prepareMerge(a:Attempt,at:string,options:Options){
  const base=mergeSpool(a.id,'base');
  const captured=await recovery.exportIsolated(a.old,a.id,crypto.randomUUID(),at,base.write,options.signal,a.id);
  const stage=createBackupValidationStage(store,a.id);
  // The source capture already validated this immutable snapshot. Verify
  // the final composed archive exactly once (including all nested sources).
  const parsed=await inspectBackup(base.read(),stage.stage,options.signal,async()=>{});
  if(parsed.sha256!==captured.sha256||parsed.count!==captured.count)throw Error('merge base capture mismatch');
  return {stage,header:parsed.header};
 }
 async function finishMerge(a:Attempt,version:Cursor,stage:ReturnType<typeof createBackupValidationStage>,source:Parameters<typeof backupHeader>[0],at:string,options:Options){
  await stage.verify(source);options.checkpoint?.('merge-validated');
  const output=mergeSpool(a.id,'merged');
  const header=backupHeader(source,crypto.randomUUID(),at,'merged-local-v1');
  const result=await exportBackup(header,stage.records,output.write,async()=>{},options.signal);
  const candidate=await recovery.reserveMerge(a.old,a.id);await update(a.id,{candidate});
  const root=await recovery.restore(candidate,output.read(),{signal:options.signal});
  if(root.sha256!==result.sha256||root.records!==result.count||await recovery.pin(candidate,a.id)!==root.restoredVersion)throw Error('merge candidate readback mismatch');
  options.checkpoint?.('merge-candidate');await publish(await update(a.id,{}),version,options);
 }
 async function merge(id:string,version:Cursor,incoming:AsyncIterable<Uint8Array>,at:string,options:Options={}){
  const {s,a}=await begin(id,version,'merge');await recovery.pin(s.active,a.id);
  const {stage,header}=await prepareMerge(a,at,options),input=mergeSpool(a.id,'incoming');
  const prefix='incoming-stage:';
  const scratchStore:RecordStore={transact(_scope,mode,fn){return store.transact(spoolScope(a.id),mode,t=>fn({
   get:k=>t.get(prefix+k),put:(k,b)=>t.put(prefix+k,b),remove:k=>t.remove(prefix+k),
   async scan(p,n,after){return (await t.scan(prefix+p,n,after===undefined?undefined:prefix+after)).map(([k,b])=>[k.slice(prefix.length),b] as const)}
  }))}};
  const inner=createBackupValidationStage(scratchStore,a.id);
  async function* capture(){
   for await(const chunk of incoming)for(let i=0;i<chunk.length;i+=65536){
    options.signal?.throwIfAborted();options.checkpoint?.('merge-input');
    const b=chunk.subarray(i,i+65536);await input.write(b);yield b;
   }
  }
  const parsed=await inspectBackup(capture(),async(section,r)=>{
   if(section.startsWith('merge-'))throw Error('nested merged source unsupported');await inner.stage(section,r)
  },options.signal,async h=>{
   if(h.profile==='merged-local-v1'||h.profile==='logical-metadata-v1')throw Error('merge requires a non-merged full source');
   await inner.verify(h.source)
  });
  if(parsed.header.profile==='logical-metadata-v1'||parsed.header.profile==='merged-local-v1')throw Error('merge requires a non-merged full source');
  const fingerprint=mergeFingerprint(parsed.header.source,parsed.sections);
  let sequence=0;
  for await(const r of stage.records('merge-manifest')){
   const m=r.payload as MergeManifest;sequence++;
   if(m.fingerprint===fingerprint){
    await recoverInterrupted(id);
    const current=await open(id);
    for await(const report of current.workspace.mergeReports())if(report.fingerprint===fingerprint)return {...current,duplicate:true,report};
    throw Error('duplicate merge report missing');
   }
  }
  if(sequence>=100)throw Error('merge source retention limit');
  const manifest:MergeManifest={sequence:sequence+1,fingerprint,sourceWorkspace:parsed.header.source.workspaceId,sha256:parsed.sha256,frames:input.count,records:parsed.count};
  await stage.stage('merge-manifest',{key:String(manifest.sequence).padStart(8,'0')+':'+fingerprint,kind:'merge-manifest',payload:manifest});
  let index=0;
  for await(const b of input.read()){
   options.signal?.throwIfAborted();
   await stage.stage('merge-frame',{key:fingerprint+':'+String(index).padStart(12,'0'),kind:'merge-frame',payload:{fingerprint,index,base64:bytes64(b)}});index++;
  }
  await inner.clear();
  await finishMerge(a,version,stage,header.source,at,options);
  const current=await open(id);
  for await(const report of current.workspace.mergeReports())if(report.fingerprint===fingerprint)return {...current,duplicate:false,report};
  throw Error('merged source report missing');
 }
 async function ignoreMergeConflict(id:string,version:Cursor,fingerprint:string,eventId:string,basis:string,at:string,options:Options={}){
  uuid(eventId,'decision');
  const {s,a}=await begin(id,version,'merge-resolution');await recovery.pin(s.active,a.id);
  const old=await recovery.open(s.active);if(!old)throw Error('isolated generation unavailable');
  let report:MergeReport|undefined;
  for await(const r of old.mergeReports())if(r.fingerprint===fingerprint)report=r;
  if(!report||report.status!=='unresolved')throw Error('merge conflict not unresolved');
  const {stage,header}=await prepareMerge(a,at,options);
  const resolution:MergeResolution={eventId,fingerprint,status:'ignored',actorDeviceId:old.root.identity.deviceId,at,basis,evidenceSha256:report.evidenceSha256};
  await stage.stage('merge-resolution',{key:fingerprint,kind:'merge-resolution',payload:resolution});
  await finishMerge(a,version,stage,header.source,at,options);return open(id);
 }
 async function listProtections(id:string){
  const s=await readSlot(id);if(!s)throw Error('isolated slot unavailable');
  return {version:s.version,pending:s.pending,protections:s.protections.map(({token,...p})=>p)};
 }
 async function deleteProtection(id:string,version:Cursor,generation:string,confirmedSha256:string){
  await store.transact(catalog,'readwrite',async t=>{
   const s=await get<Slot>(t,slotKey(id));
   if(!s||s.version!==counter(version,'cursor')||s.pending)throw Error('slot deletion fence changed');
   const p=s.protections.find(x=>x.generation===generation);
   if(!p||generation===s.active||p.sha256!==confirmedSha256||await t.get(ownerKey(generation))!==canonical(id))throw Error('explicit protection confirmation required');
   const a:Attempt={id:crypto.randomUUID(),slot:id,kind:'delete-protection',old:s.active,phase:'building',candidate:null,protection:p,protectionId:generation};
   await put(t,attemptKey(a.id),a);await put(t,slotKey(id),{...s,pending:a.id});
  });
  await recoverInterrupted(id);
  const settled=await open(id);
  if(settled.slot.protections.some(p=>p.generation===generation)||settled.slot.pending)throw Error('protection deletion not settled');
  return settled;
 }
 async function history(id:string,after?:string,limit=100){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid history limit');
  return store.transact(catalog,'readonly',async t=>{
   const page=await t.scan('attempt:',limit,after===undefined?undefined:attemptKey(after));
   return {attempts:page.map(([,v])=>JSON.parse(v) as Attempt).filter(a=>a.slot===id),next:page.length===limit?page.at(-1)![0].slice(8):null};
  });
 }
 return {create,open,overwrite,rollback,merge,ignoreMergeConflict,recoverInterrupted,history,listProtections,deleteProtection};
}
