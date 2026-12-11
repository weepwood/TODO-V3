import {exportIsolatedBackupEnvelope,restoreIsolatedBackupEnvelope} from '../../../src/services/v3/isolated-encrypted-backup.ts';
import {inventoryEncryptedCopy,verifyEncryptedCopy,restoreDisasterCopy,LOST_BACKUP_PASSPHRASE_MESSAGE} from '../../../src/services/v3/isolated-disaster-recovery.ts';
import type {EncryptedCopyInventory} from '../../../src/services/v3/isolated-disaster-recovery.ts';
import {sha256} from '@noble/hashes/sha2.js';
import {canonical,uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow,AttachmentRow,Command,EntityId} from '../../../src/core/v3/contracts.ts';
import {fullBackupSections,classifyBackupRecord,backupRecordFamilies} from '../../../src/core/v3/backup-registry.ts';
import type {BackupSection,BackupRecord} from '../../../src/core/v3/backup-registry.ts';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {openV3AttachmentCache} from '../../../src/services/v3/attachment-cache.ts';
import {createBackupDownloadSink} from '../../../src/services/v3/backup-browser.ts';
import {exportLocalBackup} from '../../../src/services/v3/backup-export.ts';
import {createBackupValidationStage,ATTACHMENT_CHUNK_BYTES as C} from '../../../src/services/v3/backup-validation.ts';
import {webBackupCaptureLease} from '../../../src/services/v3/backup-capture.ts';
import {createCapacityRecovery} from '../../../src/services/v3/capacity-recovery.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {capacityFileChunks,browserCapacity} from '../../../src/services/v3/backup-capacity.ts';
import {exportBackup} from '../../../src/services/v3/backup-codec.ts';
import {activeImage,imageTransaction} from '../../../src/services/v3/image-generation.ts';
const id=(n:number)=>uuid('46000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity'),owner=id(1),at='2026-12-11T00:00:00.000Z';
const source={workspaceId:uuid(id(2),'workspace'),deviceId:uuid(id(3),'device'),generation:'1'},scope=canonical([source.workspaceId,source.deviceId,source.generation]);
const hex=(v:Uint8Array)=>Array.from(v,b=>b.toString(16).padStart(2,'0')).join('');
const rev=(n:number)=>counter(String(n),'revision'),base=(n:number)=>({id:id(n),workspaceId:source.workspaceId,revision:rev(1)});
const list={...base(10),kind:'list' as const,name:'合成清单',folderId:null};
const task=(n:number):TaskRow=>({...base(100+n),kind:'task',listId:list.id,sectionId:null,parentId:n%4===1?id(100+n-1):null,tagIds:[id(11)],dependsOn:n%4===2?[id(100+n-2)]:[],sortKey:(0x1000000000000000n+BigInt(n)).toString(16),start:{kind:'date',date:'2026-12-11'},deadline:null,durationMinutes:30,points:0,occurrence:null,title:'合成任务 '+n,notes:'初始',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const sizes=[1,C-1,C,C+1,2*C+17,3*C+19];
const sizeOf=(n:number)=>n===0?10*1024*1024:sizes[n%sizes.length];
function content(n:number,offset:number,size:number){const b=new Uint8Array(size);for(let i=0;i<size;i++){const x=offset+i;b[i]=(Math.imul(x+1,31)^Math.imul(x>>>8,137)^Math.imul(n+1,97))&255}return b}
const attachment=(n:number):AttachmentRow=>({...base(1000+n),kind:'attachment',taskId:id(100+n%64),name:'合成-'+n+'.bin',size:sizeOf(n),sha256:hex(sha256(content(n,0,sizeOf(n)))),archived:false});
const empty=async function*(){};
const assert=(v:unknown,msg:string)=>{if(!v)throw Error(msg)};
const log=(v:unknown)=>console.log('R706_SCALE '+JSON.stringify(v));
const heap=()=>((performance as unknown as {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize??null);
const estimate=async()=>{try{return await navigator.storage.estimate()}catch{return {}}};
export async function runDense(passphrase?:string,taskCount=64){
 if(taskCount!==64&&(taskCount!==100000||!passphrase))throw Error('unsupported combined fixture');
 const combined=taskCount===100000;
 const encryption=passphrase===undefined?null:{kind:"encrypted" as const,passphrase};
 if(location.hostname!=='127.0.0.1')throw Error('loopback only');
 const store=await openV3IndexedDB(owner),cache=await openV3AttachmentCache(owner,source.workspaceId),repo=createV3Repository(store,source);
 const sink=await createBackupDownloadSink(),recovery=createIsolatedRecovery(store),cap=createCapacityRecovery(store);
 const manifests=Array.from({length:88},(_,n)=>attachment(n));
 let phase='',start=performance.now(),peak=heap(),usagePeak=0,samples=0,usageSamples=0;
 const sample=()=>{const v=heap();if(v!==null)peak=Math.max(peak??0,v);samples++};
 const usage=async()=>{const e=await estimate();if(typeof e.usage==='number'){usagePeak=Math.max(usagePeak,e.usage);usageSamples++}};
 const timer=setInterval(sample,100),ut=setInterval(()=>void usage(),1000);
 const begin=async(p:string)=>{phase=p;start=performance.now();peak=heap();samples=0;usagePeak=0;usageSamples=0;await usage();log({event:'start',phase})};
 const end=async(extra:Record<string,unknown>={})=>{sample();const ms=performance.now()-start;await usage();log({event:'end',phase,ms,heapPeak:peak,samples,usagePeak,usageSamples,...extra})};
 const op=(n:number)=>uuid(id(10000+n),'operation');let seq=0,accepted=0,conflicts=0,pending=0;
 async function submit(command:Command,kind:'accepted'|'conflict'|'pending'){
  const operationId=op(++seq),req=await repo.execute(operationId,command,at);
  const cursor=(await repo.syncState()).cursor;
  if(kind==='accepted'){
   const row=await repo.find(command.id);if(!row)throw Error('missing predicted row');
   const to=counter(String(BigInt(cursor)+1n),'cursor');
   await repo.receiveReceipt({...source,operationId:req.operationId,status:'accepted',cursor:to,reason:null,entityRevision:row.revision});
   await repo.receiveCommit({workspaceId:source.workspaceId,from:cursor,to,changes:[row]});accepted++;
  }else if(kind==='conflict'){
   await repo.receiveReceipt({...source,operationId:req.operationId,status:'conflict',cursor,reason:'revision-conflict',entityRevision:null});await repo.discardRejected();conflicts++;
  }else pending++;
 }
 async function sourceDigest(){
  const h=sha256.create();let after:string|undefined,count=0;
  for(;;){const page=await store.transact(scope,'readonly',t=>t.scan('',64,after));if(!page.length)break;for(const [k,v] of page){h.update(new TextEncoder().encode(canonical([k,v])+'\n'));count++;after=k}}
  return {sha256:hex(h.digest()),count};
 }
 async function* sourceRecords(section:BackupSection):AsyncIterable<BackupRecord>{
  const image=await store.transact(scope,'readonly',activeImage);let after:string|undefined;
  const family=Object.entries(backupRecordFamilies).find(([,s])=>s===section)?.[0];
  if(!family)throw Error('unregistered source comparison section');
  for(;;){const page=await store.transact(scope,'readonly',t=>imageTransaction(t,image).scan(family,64,after));if(!page.length)break;
   for(const [k,raw] of page){after=k;if(classifyBackupRecord(k)===section){const payload=JSON.parse(raw);yield {key:k,kind:['confirmed','visible','prediction'].includes(section)?payload.kind:section,payload}}}
  }
 }
 try{
  await begin('seed');
  const tasks=Array.from({length:64},(_,n)=>task(n));
  await repo.bootstrap({workspaceId:source.workspaceId,cursor:counter('0','cursor'),rows:[list,{...base(11),kind:'tag',name:'合成标签'},...tasks,...manifests.slice(0,72)]});
  for(const [n,r] of manifests.entries())await cache.put(r,new Blob([content(n,0,r.size)]));
  // Real repository history: acknowledged edits, rejected intents, and
  // unacknowledged operations; no synthetic history rows written directly.
  for(let i=0;i<1000;i++){const r=await repo.find(id(100+i%64)) as TaskRow;await submit({type:'task.edit',id:r.id,baseRevision:r.revision,patch:{notes:'历史 '+i+' '+('合成记录 '+i+' ').repeat(32)}},'accepted')}
  for(let i=0;i<16;i++){const r=await repo.find(id(100+i)) as TaskRow;await submit({type:'task.edit',id:r.id,baseRevision:r.revision,patch:{title:'冲突意图 '+i}},'conflict')}
  // Archived attachments still carry bytes and must not disappear.
  for(let i=0;i<16;i++){const r=await repo.find(manifests[i].id) as AttachmentRow;await submit({type:'attachment.archive',id:r.id,baseRevision:r.revision,archived:true},'accepted')}
  // Four archive -> hard retirement conflicts preserve binary evidence only.
  for(let i=0;i<4;i++){
   const r=await repo.find(manifests[i].id) as AttachmentRow,operationId=op(++seq);
   await repo.execute(operationId,{type:'attachment.archive',id:r.id,baseRevision:r.revision,archived:false},at);
   const from=(await repo.syncState()).cursor,to=counter(String(BigInt(from)+1n),'cursor');
   await repo.receiveCommit({workspaceId:source.workspaceId,from,to,changes:[{kind:'attachment-tombstone',id:r.id,workspaceId:source.workspaceId,revision:rev(Number(r.revision)+1)}]});
   await repo.receiveReceipt({...source,operationId,status:'conflict',cursor:to,reason:'revision-conflict',entityRevision:null});await repo.discardRejected();conflicts++;
  }
  for(let i=72;i<88;i++){const r=manifests[i];await submit({type:'attachment.create',id:r.id,taskId:r.taskId,name:r.name,size:r.size,sha256:r.sha256},i<80?'conflict':'pending')}
  for(let i=16;i<24;i++){const r=await repo.find(id(100+i)) as TaskRow;await submit({type:'task.edit',id:r.id,baseRevision:r.revision,patch:{notes:'待发送 '+i}},'pending')}
  // Add the large authoritative mirror only after generating real history.
  // As in backup-scale, omit derived source indexes for these synthetic rows.
  // Restore must rebuild all 12 index families; no source UI is exercised.
  if(combined){
   const image=await store.transact(scope,'readonly',activeImage);
   for(let i=64;i<taskCount;i+=64)await store.transact(scope,'readwrite',async raw=>{
    const t=imageTransaction(raw,image);
    for(let j=i;j<Math.min(taskCount,i+64);j++){
     const row={...task(1000000+j),parentId:null,dependsOn:[],tagIds:[]};
     for(const prefix of ['confirmed:','view:'])await t.put(prefix+row.id,canonical(row));
    }
   });
  }
  const original=await sourceDigest(),attachmentBytes=manifests.reduce((n,r)=>n+r.size,0),chunkCount=manifests.reduce((n,r)=>n+Math.ceil(r.size/C),0);
  assert(attachmentBytes<=50*1024*1024,'fixture exceeds real cache budget');assert((await repo.syncState()).pendingCount===pending,'pending count');
  await end({tasks:taskCount,attachments:88,attachmentBytes,chunkCount,accepted,conflicts,pending,sourcePhysical:original.count});
  await begin('export');
  const stage=createBackupValidationStage(store,crypto.randomUUID());let info;
  let envelope:{plaintextBytes:number;encryptedBytes:number;segments:number}|undefined;
  const produce=(write:(b:Uint8Array)=>Promise<void>)=>exportLocalBackup(store,source,webBackupCaptureLease(owner,source),{preferences:empty,attachmentMetadata:empty},crypto.randomUUID(),at,write,undefined,{stage,readAttachment:r=>cache.readForBackup(r),capacity:browserCapacity});
  try{
   if(encryption){const e=await exportIsolatedBackupEnvelope(encryption,produce,sink.write);if(e.kind!=='encrypted')throw Error('encryption mode');info=e.result;envelope={plaintextBytes:e.plaintextBytes,encryptedBytes:e.encryptedBytes,segments:e.segments}}
   else info=await produce(sink.write)
  }finally{await stage.clear()}
  const sealed=await sink.seal();assert(sealed.mode==='opfs','dense archive must use OPFS');if(envelope)assert(envelope.encryptedBytes===sealed.size,'envelope size');await end({bytes:sealed.size,records:info.count,mode:sealed.mode,envelope});
  const file=await (await fetch(sealed.url)).blob();assert(file.size===sealed.size,'archive size');
  const inventory=encryption?await inventoryEncryptedCopy(file):undefined;
  if(encryption&&!combined){
   // Export only ciphertext to a synthetic drill file.
   const link=document.createElement('a');link.href=sealed.url;link.download='synthetic-encrypted-backup.tv3enc';document.body.append(link);link.click();link.remove();
  }
  await begin('restore');
  const options={checkpoint:(p:string)=>log({event:'checkpoint',phase,point:p,ms:performance.now()-start})};
  const result=encryption?await restoreIsolatedBackupEnvelope(store,file,encryption,browserCapacity,options):await cap.restore(file,options);
  const root=result.root,opened=await recovery.open(root.id);if(!opened)throw Error('root missing');
  assert(root.sha256===info.sha256,'archive hash mismatch');await end({visible:root.visible,records:root.records,capacity:result.capacity});
  await begin('readback');
  const counts:Record<string,number>={};let total=0,visible=0,confirmed=0,bytes=0,chunks=0;
  for(const section of fullBackupSections){
   let count=0;
   if(section==='attachment-metadata'){
    for await(const r of opened.records(section)){
     const m=r.payload as AttachmentRow,n=Number(m.id.slice(-12))-1000,expected=manifests[n];
     assert(!!expected&&m.id===expected.id&&m.taskId===expected.taskId&&m.name===expected.name&&m.size===expected.size&&m.sha256===expected.sha256,'attachment manifest mismatch');count++;
    }
    assert(count===manifests.length,'manifest count');
   }else if(section==='attachment-binary'){
    for await(const r of opened.records(section)){
     const b=r.payload as {attachmentId:string;index:number;length:number;base64:string;sha256:string};
     const n=Number(b.attachmentId.slice(-12))-1000,m=manifests[n],offset=b.index*C;
     assert(!!m&&b.length===Math.min(C,m.size-offset)&&offset<m.size,'chunk boundary');
     const expected=content(n,offset,b.length),actual=Uint8Array.from(atob(b.base64),v=>v.charCodeAt(0));
     assert(actual.length===expected.length&&actual.every((v,i)=>v===expected[i])&&hex(sha256(actual))===b.sha256,'chunk bytes mismatch');count++;
    }
    assert(count===chunkCount,'chunk count');
   }else if(section==='preferences'){for await(const r of opened.records(section))throw Error('unexpected preference '+r.key)}
   else{
    const expected=sourceRecords(section)[Symbol.asyncIterator]();
    for await(const actual of opened.records(section)){
     const next=await expected.next();assert(!next.done&&canonical(next.value)===canonical(actual),'source record mismatch '+section+' '+actual.key);count++;
     if(section==='visible'){
      const row=actual.payload as EntityRow,target={...row,workspaceId:root.identity.workspaceId};
      assert(canonical(await opened.find(row.id))===canonical(target)&&canonical(await opened.findConfirmed(row.id))===canonical(target),'runtime mirror mismatch');visible++;
     }
     if(section==='confirmed')confirmed++;
    }
    assert((await expected.next()).done,'missing source record '+section);
   }
   counts[section]=count;total+=count;
  }
  // Stream the reconstructed binary port independently from the raw frames.
  for(const [n,m] of manifests.entries()){
   let offset=0;const h=sha256.create();for await(const b of opened.attachment(m.id)){
    const e=content(n,offset,b.length);assert(b.every((v,i)=>v===e[i]),'attachment readback byte mismatch');h.update(b);offset+=b.length;chunks++;
   }
   assert(offset===m.size&&hex(h.digest())===m.sha256,'attachment whole hash mismatch');bytes+=offset;
   const cached=await cache.readForBackup(m);assert(cached&&hex(sha256(new Uint8Array(await cached.arrayBuffer())))===m.sha256,'source cache changed');
  }
  assert(total===info.count&&total===root.records&&visible===root.visible&&bytes===attachmentBytes&&chunks===chunkCount,'readback total');
  assert(visible===taskCount+82&&confirmed===taskCount+74&&total===4837+2*(taskCount-64),'combined count mismatch');
  assert(counts.history===accepted+conflicts&&counts.identity===seq&&counts.pending===pending&&counts.conflict===conflicts,'history accounting');
  assert((await opened.indexMaintenanceStatus()).every(Boolean)&&await opened.nextPush()===null&&(await opened.syncState()).pendingCount===0,'index/queue invariant');
  assert(canonical(await sourceDigest())===canonical(original),'source physical changed');
  await end({counts,total,visible,confirmed,attachmentBytes:bytes,chunks,sourceUnchanged:true,indexes:12,replay:0});
  const evidenceSha256=encryption&&!combined?await denseEvidenceDigest(opened):undefined;
  if(combined){
   // Sample early authentication and durable-stage interruption here.
   // Late/semantic full-archive negative tests retain their dense fixture.
   await begin('combined-fault-sample');
   const prior=await recovery.list(),pendingBefore=await recovery.listPending();
   const reject=async(action:()=>Promise<unknown>,pattern:RegExp)=>{let error:unknown;try{await action()}catch(e){error=e}assert(error&&pattern.test(String(error)),'unexpected combined fault '+String(error));assert(canonical(await recovery.list())===canonical(prior)&&canonical(await recovery.listPending())===canonical(pendingBefore),'combined fault changed roots')};
   await reject(()=>restoreIsolatedBackupEnvelope(store,file,{kind:'encrypted',passphrase:crypto.randomUUID()+crypto.randomUUID()}),/authentication/);
   let injected=false;await reject(()=>restoreIsolatedBackupEnvelope(store,file,encryption!,browserCapacity,{checkpoint:p=>{if(p==='batch'&&!injected){injected=true;throw Error('injected combined interruption')}}}),/injected combined interruption/);
   assert(injected,'missing combined interruption');
   const previous=await recovery.open(root.id);assert(previous&&canonical(previous.root)===canonical(root)&&(await previous.indexMaintenanceStatus()).every(Boolean)&&await previous.nextPush()===null,'previous root changed');
   assert(canonical(await sourceDigest())===canonical(original),'source changed after combined faults');
   await end({faults:2,priorRootUnchanged:true,sourceUnchanged:true,cleanupComplete:true});
   return {ok:true,combined:true,encrypted:true,tasks:taskCount,attachments:88,attachmentBytes,chunkCount,accepted,conflicts,pending,records:total,visible,confirmed,indexes:12,replay:0,faults:2,bytes:sealed.size,inventory,sourceArchiveSha256:info.sha256,envelope};
  }
  if(encryption){
   await begin('encrypted-faults');
   const prior=await recovery.list(),pendingBefore=await recovery.listPending();
   const reject=async(action:()=>Promise<unknown>,pattern:RegExp)=>{let error:unknown;try{await action()}catch(e){error=e}assert(error&&pattern.test(String(error)),'unexpected encrypted fault '+String(error));assert(canonical(await recovery.list())===canonical(prior)&&canonical(await recovery.listPending())===canonical(pendingBefore),'encrypted fault changed roots')};
   await reject(()=>restoreIsolatedBackupEnvelope(store,file,{kind:'encrypted',passphrase:crypto.randomUUID()+crypto.randomUUID()}),/authentication/);
   const mutate=async(pos:number)=>{const b=new Uint8Array(await file.slice(pos,pos+1).arrayBuffer());b[0]^=1;return new Blob([file.slice(0,pos),b,file.slice(pos+1)])};
   const first=await mutate(40),last=await mutate(file.size-1);
   await reject(()=>restoreIsolatedBackupEnvelope(store,first,encryption),/authentication/);
   await reject(()=>restoreIsolatedBackupEnvelope(store,last,encryption),/authentication/);
   let injected=false;await reject(()=>restoreIsolatedBackupEnvelope(store,file,encryption,browserCapacity,{checkpoint:p=>{if(p==='batch'&&!injected){injected=true;throw Error('injected encrypted dense interruption')}}}),/injected encrypted dense interruption/);assert(injected,'missing interruption');
   for(const fault of ['missing-chunk','missing-history-identity']){
    const bad=await createBackupDownloadSink();let altered=0;
    try{
     const e=await exportIsolatedBackupEnvelope(encryption,write=>exportBackup(root.source,async function*(section){
      for await(const r of opened.records(section)){
       if(fault==='missing-chunk'&&section==='attachment-binary'&&r.key===manifests[0].id+':00000019'||fault==='missing-history-identity'&&section==='identity'&&r.key==='identity:'+op(1)){altered++;continue}
       yield r;
      }
     },write,async()=>{}),bad.write);
     assert(e.kind==='encrypted'&&altered===1,'semantic fault not injected');const f=await bad.seal(),input=await (await fetch(f.url)).blob();
     await reject(()=>restoreIsolatedBackupEnvelope(store,input,encryption),fault==='missing-chunk'?/attachment chunk order\/size mismatch|missing or corrupt attachment content/:/missing operation identity|missing identity/);
     log({event:'fault-ok',fault});
    }finally{await bad.dispose()}
   }
   const previous=await recovery.open(root.id);assert(previous&&canonical(previous.root)===canonical(root)&&(await previous.indexMaintenanceStatus()).every(Boolean)&&await previous.nextPush()===null,'previous root changed');
   assert(canonical(await sourceDigest())===canonical(original),'source changed after encrypted faults');
   await end({faults:6,priorRootUnchanged:true,sourceUnchanged:true,cleanupComplete:true});
   return {ok:true,dense:true,encrypted:true,tasks:64,attachments:88,attachmentBytes,chunkCount,accepted,conflicts,pending,records:total,visible,confirmed,indexes:12,replay:0,faults:6,bytes:sealed.size,inventory,evidenceSha256,sourceArchiveSha256:info.sha256,envelope};
  }
  await begin('faults');
  const published=await recovery.list(),pendingBefore=await recovery.listPending();
  async function rejected(input:Blob,pattern:RegExp,options?:Parameters<typeof recovery.restore>[2]){
   const candidate=await recovery.reserve();let error:unknown;
   try{await recovery.restore(candidate,capacityFileChunks(input),options)}catch(e){error=e}
   assert(error&&pattern.test(String(error)),'unexpected fault '+String(error));assert(await recovery.open(candidate)===null,'fault candidate visible');
   await recovery.cleanup(candidate);await recovery.cleanup(candidate);
   const remaining=await store.transact('backup-restore-generation:'+candidate,'readonly',t=>t.scan(''));
   assert(remaining.length===1&&remaining[0][0]==='restore:state'&&JSON.parse(remaining[0][1]).state==='aborted','fault cleanup incomplete');
   assert(canonical(await recovery.list())===canonical(published)&&canonical(await recovery.listPending())===canonical(pendingBefore),'fault changed published roots');
  }
  let injected=false;
  await rejected(file,/injected dense interruption/,{checkpoint:p=>{if(p==='batch'&&!injected){injected=true;throw Error('injected dense interruption')}}});assert(injected,'missing injected checkpoint');
  // Rebuild valid outer frame/section hashes while omitting a middle chunk
  // of the maximum-size file, or dropping an identity referenced by history.
  for(const fault of ['missing-chunk','missing-history-identity']){
   const bad=await createBackupDownloadSink();let altered=0;
   try{
    await exportBackup(root.source,async function*(section){
     for await(const r of opened.records(section)){
      if(fault==='missing-chunk'&&section==='attachment-binary'&&r.key===manifests[0].id+':00000019'||fault==='missing-history-identity'&&section==='identity'&&r.key==='identity:'+op(1)){altered++;continue}
      yield r;
     }
    },bad.write,async()=>{});
    assert(altered===1,'fault not injected');const s=await bad.seal(),input=await (await fetch(s.url)).blob();
    await rejected(input,fault==='missing-chunk'?/attachment chunk order\/size mismatch|missing or corrupt attachment content/:/missing operation identity|missing identity/);
    log({event:'fault-ok',fault});
   }finally{await bad.dispose()}
  }
  const prior=await recovery.open(root.id);assert(prior&&canonical(prior.root)===canonical(root)&&(await prior.indexMaintenanceStatus()).every(Boolean)&&await prior.nextPush()===null,'prior root changed');
  assert(canonical(await sourceDigest())===canonical(original),'source changed after faults');
  await end({faults:3,priorRootUnchanged:true,sourceUnchanged:true,cleanupComplete:true});
  return {ok:true,dense:true,tasks:64,attachments:88,attachmentBytes,chunkCount,accepted,conflicts,pending,records:total,visible,confirmed,indexes:12,replay:0,faults:3,bytes:sealed.size};
 }catch(e){log({event:'error',phase,error:String(e)});throw e}
 finally{clearInterval(timer);clearInterval(ut);await sink.dispose();cache.close();store.close()}
}

// Compare all archived records against the independently audited source.
type Opened=NonNullable<Awaited<ReturnType<ReturnType<typeof createIsolatedRecovery>['open']>>>;
async function denseEvidenceDigest(opened:Opened){
 const h=sha256.create(),encoder=new TextEncoder();
 for(const section of fullBackupSections)for await(const row of opened.records(section))h.update(encoder.encode(canonical([section,row])+'\n'));
 return hex(h.digest());
}
const offsiteOwner=id(5);
function disasterFile(){const f=document.querySelector<HTMLInputElement>('#disaster-copy')?.files?.[0];if(!f)throw Error('no offsite copy selected');return f}
export function prepareDisaster(expected:EncryptedCopyInventory){
 const input=document.createElement('input');input.type='file';input.id='disaster-copy';input.setAttribute('aria-label','异地加密副本');
 const lost=document.createElement('button');lost.textContent='口令已遗失';
 const feedback=document.createElement('p');feedback.setAttribute('role','alert');feedback.id='disaster-feedback';
 document.body.append(input,lost,feedback);
 lost.onclick=async()=>{const store=await openV3IndexedDB(offsiteOwner);try{
  await restoreDisasterCopy(store,disasterFile(),expected,{kind:'lost'});feedback.textContent='错误：遗失口令竟然恢复成功';
 }catch(e){feedback.textContent=e instanceof Error?e.message:String(e)}finally{store.close()}};
}
export async function runDisaster(expected:EncryptedCopyInventory,expectedEvidence:string,expectedArchive:string,passphrase:string){
 const file=disasterFile(),store=await openV3IndexedDB(offsiteOwner),recovery=createIsolatedRecovery(store);
 const logPhase=(phase:string,start:number,extra:Record<string,unknown>={})=>log({event:'disaster-phase',phase,ms:performance.now()-start,...extra});
 const begin=performance.now();
 try{
  assert(document.querySelector('#disaster-feedback')?.textContent===LOST_BACKUP_PASSPHRASE_MESSAGE,'lost password prompt missing');
  assert((await recovery.list()).roots.length===0&&(await recovery.listPending()).attempts.length===0,'lost password wrote candidate');
  assert((await store.transact(scope,'readonly',t=>t.scan('',1))).length===0,'remote profile not empty');
  let start=performance.now();await verifyEncryptedCopy(file,expected);logPhase('copy-verify',start,{bytes:file.size,sha256:expected.sha256});
  async function rejected(action:()=>Promise<unknown>,pattern:RegExp){let error:unknown;try{await action()}catch(e){error=e}assert(error&&pattern.test(String(error)),'unexpected disaster rejection '+String(error));assert((await recovery.list()).roots.length===0&&(await recovery.listPending()).attempts.length===0,'rejected copy published')}
  const b=new Uint8Array(await file.slice(128,129).arrayBuffer());b[0]^=1;
  await rejected(()=>restoreDisasterCopy(store,new Blob([file.slice(0,128),b,file.slice(129)]),expected,{kind:'passphrase',passphrase}),/checksum mismatch/);
  await rejected(()=>restoreDisasterCopy(store,file.slice(0,-1),expected,{kind:'passphrase',passphrase}),/size mismatch/);
  await rejected(()=>restoreDisasterCopy(store,file,expected,{kind:'passphrase',passphrase:crypto.randomUUID()+crypto.randomUUID()}),/authentication/);
  start=performance.now();
  const {root}=await restoreDisasterCopy(store,file,expected,{kind:'passphrase',passphrase});
  assert(root.sha256===expectedArchive,'restored archive hash mismatch');logPhase('restore',start,{records:root.records,visible:root.visible});
  start=performance.now();const opened=await recovery.open(root.id);if(!opened)throw Error('remote root missing');
  assert(await denseEvidenceDigest(opened)===expectedEvidence,'offsite record evidence mismatch');
  let visible=0,records=0,history=0,bytes=0,chunks=0;
  for(const section of fullBackupSections)for await(const r of opened.records(section)){
   records++;if(section==='history')history++;
   if(section==='visible'){const row=r.payload as EntityRow,target={...row,workspaceId:root.identity.workspaceId};assert(canonical(await opened.find(row.id))===canonical(target)&&canonical(await opened.findConfirmed(row.id))===canonical(target),'offsite mirrors mismatch');visible++}
  }
  const manifests=Array.from({length:88},(_,n)=>attachment(n));
  for(const [n,m] of manifests.entries()){
   let offset=0;const h=sha256.create();for await(const b of opened.attachment(m.id)){const e=content(n,offset,b.length);assert(b.every((v,i)=>v===e[i]),'offsite attachment bytes');h.update(b);offset+=b.length;chunks++}
   assert(offset===m.size&&hex(h.digest())===m.sha256,'offsite attachment digest');bytes+=offset;
  }
  assert(records===4837&&visible===146&&history===1044&&bytes===40632838&&chunks===212,'offsite counts');
  assert((await opened.indexMaintenanceStatus()).every(Boolean)&&await opened.nextPush()===null&&(await opened.syncState()).pendingCount===0,'offsite queue/indexes');
  logPhase('readback',start,{records,visible,history,bytes,chunks});
  return {ok:true,records,visible,history,attachmentBytes:bytes,chunks,indexes:12,replay:0,negativeCases:4,lostPrompt:true,initiallyEmpty:true,ms:performance.now()-begin};
 }finally{store.close()}
}
