import {sha256} from '@noble/hashes/sha2.js';
import {canonical,uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow,AttachmentRow,Command,EntityId} from '../../../src/core/v3/contracts.ts';
import {fullBackupSections,classifyBackupRecord} from '../../../src/core/v3/backup-registry.ts';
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
export async function runDense(){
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
  for(;;){const page=await store.transact(scope,'readonly',t=>imageTransaction(t,image).scan('',64,after));if(!page.length)break;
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
  const original=await sourceDigest(),attachmentBytes=manifests.reduce((n,r)=>n+r.size,0),chunkCount=manifests.reduce((n,r)=>n+Math.ceil(r.size/C),0);
  assert(attachmentBytes<=50*1024*1024,'fixture exceeds real cache budget');assert((await repo.syncState()).pendingCount===pending,'pending count');
  await end({tasks:64,attachments:88,attachmentBytes,chunkCount,accepted,conflicts,pending,sourcePhysical:original.count});
  await begin('export');
  const stage=createBackupValidationStage(store,crypto.randomUUID());let info;
  try{info=await exportLocalBackup(store,source,webBackupCaptureLease(owner,source),{preferences:empty,attachmentMetadata:empty},crypto.randomUUID(),at,sink.write,undefined,{stage,readAttachment:r=>cache.readForBackup(r),capacity:browserCapacity})}finally{await stage.clear()}
  const sealed=await sink.seal();assert(sealed.mode==='opfs','dense archive must use OPFS');await end({bytes:sealed.size,records:info.count,mode:sealed.mode});
  const file=await (await fetch(sealed.url)).blob();assert(file.size===sealed.size,'archive size');
  await begin('restore');
  const result=await cap.restore(file,{checkpoint:p=>log({event:'checkpoint',phase,point:p,ms:performance.now()-start})});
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
  assert(counts.history===accepted+conflicts&&counts.identity===seq&&counts.pending===pending&&counts.conflict===conflicts,'history accounting');
  assert((await opened.indexMaintenanceStatus()).every(Boolean)&&await opened.nextPush()===null&&(await opened.syncState()).pendingCount===0,'index/queue invariant');
  assert(canonical(await sourceDigest())===canonical(original),'source physical changed');
  await end({counts,total,visible,confirmed,attachmentBytes:bytes,chunks,sourceUnchanged:true,indexes:12,replay:0});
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
