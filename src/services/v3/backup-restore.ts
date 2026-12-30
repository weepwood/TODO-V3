import {mergeSections} from '../../core/v3/merge-mapping.ts';
import type {LocalAudit} from './isolated-conflict-decision.ts';
import {isolatedConflictPort} from './isolated-conflict-decision.ts';
import {validateConflictResolution,validateConflictAudit,matchConflictAudit} from '../../core/v3/conflict-resolution.ts';
import type {ConflictResolution,ConflictAudit} from '../../core/v3/conflict-resolution.ts';
import type {OperationId} from '../../core/v3/contracts.ts';
import {sha256} from '@noble/hashes/sha2.js';
import {canonical,counter,nextCounter,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {EntityRow,AttachmentRow,EntityId,WorkspaceId,DeviceId} from '../../core/v3/contracts.ts';
import {fullBackupSections,mergedFullBackupSections,isBackupPreference} from '../../core/v3/backup-registry.ts';
import type {BackupRecord,BackupSection} from '../../core/v3/backup-registry.ts';
import {inspectBackup,exportBackup,backupHeader} from './backup-codec.ts';
import type {BackupHeader} from './backup-codec.ts';
import {createBackupValidationStage,chunkBytes} from './backup-validation.ts';
import {createV3Repository} from './repository.ts';
import {writeView,updateBusiness} from './view-projection.ts';
import {get,put} from './record-json.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';

// Isolated recovery prototype. General execution stays read-only; only
// the narrow conflict port can write a published generation. No account binding, transport,
// active workspace switch, overlay of an existing scope, or production route.
const catalog='backup-restore-catalog:v1',marker='restore:state',archivePrefix='source:';
const physical=(id:string)=>'backup-restore-generation:'+uuid(id,'restore');
const entryKey=(id:string)=>'entry:'+uuid(id,'restore');
type Identity={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
type Root={format:1;id:string;identity:Identity;profile:'isolated-readonly';source:BackupHeader;sha256:string;records:number;visible:number;frozenAt:string;restoredVersion?:string};
type Entry=({id:string;identity:Identity;state:'reserved'|'building'|'cleaning'|'aborted'}|{id:string;identity:Identity;state:'published';root:Root})&{job?:string};
export type RestoreCheckpoint='batch'|'verified'|'projected'|'indexes-ready'|'sealed'|'before-root'|'root-transaction'|'after-root';
type Options={signal?:AbortSignal;checkpoint?:(phase:RestoreCheckpoint)=>void};
type Pair={section:BackupSection;record:BackupRecord};
const encoder=new TextEncoder();
const recordBytes=(v:unknown)=>encoder.encode(canonical(v)).length;
const limits={rows:32,bytes:512*1024};
const projectedLocalSections=['goals','bundles','workflow','baseline','baseline-count','project-archive'] as const;

function readEntry(raw:string|undefined,id:string):Entry|undefined{
 if(raw===undefined)return undefined;
 const e=JSON.parse(raw) as Entry;
 if(e.id!==id||!['reserved','building','cleaning','aborted','published'].includes(e.state))throw Error('invalid restore journal');
 if(e.job!==undefined)uuid(e.job,'attempt');
 uuid(e.identity.workspaceId,'workspace');uuid(e.identity.deviceId,'device');counter(e.identity.generation,'revision');
 if(e.state==='published'&&(e.root.id!==id||e.root.format!==1||e.root.profile!=='isolated-readonly'||canonical(e.root.identity)!==canonical(e.identity)||!['full-local-v1','full-local-v2','isolated-local-v1','merged-local-v1'].includes(e.root.source.profile)||!/^[0-9a-f]{64}$/.test(e.root.sha256)))throw Error('invalid restore root');
 return e;
}
const readMarker=async(t:RecordTransaction)=>JSON.parse(await t.get(marker)??'null') as unknown;
function mapped(t:RecordTransaction,prefix:string):RecordTransaction{
 return {get:k=>t.get(prefix+k),put:(k,b)=>t.put(prefix+k,b),remove:k=>t.remove(prefix+k),
 async scan(p,limit,after){return (await t.scan(prefix+p,limit,after===undefined?undefined:prefix+after)).map(([k,b])=>[k.slice(prefix.length),b] as const)}};
}
// Every candidate write is fenced in its own physical transaction. Cleanup
// switches the same marker before deleting; a stale writer cannot revive it.
function candidateStore(store:RecordStore,id:string,identity:Identity,archive=false,root?:Root):RecordStore{
 const expected=archive?'backup-validation:'+id:canonical([identity.workspaceId,identity.deviceId,identity.generation]);
 return {async transact(scope,mode,fn){
  if(scope!==expected)throw Error('invalid isolated restore scope');
  if(root&&mode!=='readonly')throw Error('restored workspace is read-only');
  return store.transact(physical(id),mode,async t=>{
   const state=await readMarker(t);
   if(root?canonical(state)!==canonical({state:'sealed',root}):canonical(state)!==canonical({state:'building',id}))throw Error('restore generation fence changed');
   return fn(mapped(t,archive?archivePrefix:'runtime:'));
  });
 }};
}
const sourceStage=(store:RecordStore,id:string,identity:Identity,root?:Root)=>createBackupValidationStage(candidateStore(store,id,identity,true,root),id);
export const restoredIndexFamilies=['search','browse','planning','statistics','review','task-focus','session','list-aggregate','statistics-aggregate','partitions','evidence','review-report'] as const;
function steps(repo:ReturnType<typeof createV3Repository>){return [repo.maintainSearchIndex,repo.maintainBrowseIndex,repo.maintainPlanningIndex,repo.maintainStatisticsIndex,repo.maintainReviewIndex,repo.maintainTaskFocusIndex,repo.maintainSessionIndex,repo.maintainListStatisticsAggregate,repo.maintainStatisticsAggregate,repo.maintainPartitions,repo.maintainEvidence,repo.maintainReviewReport]}

export function createIsolatedRecovery(store:RecordStore){
 const journal=(id:string)=>store.transact(catalog,'readonly',async t=>readEntry(await t.get(entryKey(id)),id));
 async function reserveWith(identity:Identity,id:string=crypto.randomUUID(),job?:string){
  uuid(id,'restore');
  const e:Entry={id,identity,state:'reserved',...(job?{job}:{})};
  await store.transact(catalog,'readwrite',async t=>{if(await t.get(entryKey(id))!==undefined)throw Error('restore identity collision');await put(t,entryKey(id),e)});
  return id;
 }
 const reserve=(id?:string,job?:string)=>reserveWith({workspaceId:uuid(crypto.randomUUID(),'workspace'),deviceId:uuid(crypto.randomUUID(),'device'),generation:'1'},id,job);
 async function reserveMerge(id:string,token:string,target?:string){
  const e=await journal(id);if(e?.state!=='published')throw Error('merge base unavailable');
  await store.transact(physical(id),'readonly',async t=>{
   if(canonical(await readMarker(t))!==canonical({state:'sealed',root:e.root})||await get<string>(t,'restore:freeze')!==token)throw Error('merge base fence changed');
  });
  return reserveWith({workspaceId:e.identity.workspaceId,deviceId:uuid(crypto.randomUUID(),'device'),generation:nextCounter(counter(e.identity.generation,'revision'),'revision')},target,token);
 }
 async function journalPage(after?:string,limit=100){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid restore catalog limit');
  if(after!==undefined)uuid(after,'restore');
  return store.transact(catalog,'readonly',async t=>{
   const page=await t.scan('entry:',limit,after===undefined?undefined:entryKey(after));
   return {entries:page.map(([k,b])=>readEntry(b,k.slice(6))!),next:page.length===limit?page.at(-1)![0].slice(6):null};
  });
 }
 // The durable journal also exposes incomplete attempts after a page dies
 // and its in-memory reservation ID is lost. Discovery does not clean an
 // active attempt; explicit cleanup must win the same publication CAS.
 async function list(after?:string,limit=100){
  const {entries,next}=await journalPage(after,limit);
  return {roots:entries.flatMap(e=>e.state==='published'?[e.root]:[]),next};
 }
 async function listPending(after?:string,limit=100){
  const {entries,next}=await journalPage(after,limit);
  return {attempts:entries.filter(e=>e.state!=='published'&&e.state!=='aborted').map(e=>({id:e.id,state:e.state})),next};
 }
 async function restore(id:string,chunks:AsyncIterable<Uint8Array>,options:Options={}){
  const check=(phase:RestoreCheckpoint)=>{options.signal?.throwIfAborted();options.checkpoint?.(phase);options.signal?.throwIfAborted()};
  options.signal?.throwIfAborted();
  const entry=await store.transact(catalog,'readwrite',async t=>{
   const e=readEntry(await t.get(entryKey(id)),id);if(!e||e.state!=='reserved')throw Error('restore reservation unavailable');
   const next={...e,state:'building'} as const;await put(t,entryKey(id),next);return next;
  });
  const {identity}=entry;
  await store.transact(physical(id),'readwrite',async t=>{if((await t.scan('',1)).length)throw Error('restore generation already exists');await put(t,marker,{state:'building',id})});
  const stage=sourceStage(store,id,identity),runtime=candidateStore(store,id,identity);
  const scope=canonical([identity.workspaceId,identity.deviceId,identity.generation]);
  let batch:Pair[]=[],bytes=0;
  const flush=async()=>{if(!batch.length)return;options.signal?.throwIfAborted();await stage.stageBatch(batch);batch=[];bytes=0;check('batch')};
  const result=await inspectBackup(chunks,async(section,record)=>{
   const size=recordBytes(record);
   if(batch.length&&(batch.length>=limits.rows||bytes+size>limits.bytes))await flush();
   batch.push({section,record});bytes+=size;
   if(bytes>=limits.bytes)await flush();
  },options.signal,async h=>{await flush();await stage.verify(h.source)});
  if(result.header.profile==='logical-metadata-v1')throw Error('restore requires full backup');
  if(result.header.source.workspaceId===identity.workspaceId||result.header.source.deviceId===identity.deviceId)throw Error('restore source identity collision');
  check('verified');
  // Independently stream the persisted source records back through the same
  // canonical codec; compare the original file digest, counts and sections.
  const reread=await exportBackup(result.header,stage.records,async()=>{},async()=>{},options.signal);
  if(reread.sha256!==result.sha256||reread.count!==result.count||canonical(reread.sections)!==canonical(result.sections))throw Error('restore source readback mismatch');
  // Materialize only the visible snapshot as the isolated local baseline.
  // Source confirmed, receipt, prediction, outbox and identities remain
  // immutable under source:; the live outbox is never populated.
  await runtime.transact(scope,'readwrite',async t=>{await put(t,'meta',{format:5,cursor:'0',sequence:'0',viewVersion:'1',pendingCount:0});await put(t,'wallet:balance',0)});
  let rows:EntityRow[]=[],rowBytes=0,visible=0;
  const flushRows=async()=>{if(!rows.length)return;options.signal?.throwIfAborted();await runtime.transact(scope,'readwrite',async t=>{
   for(const row of rows){if(await t.get('confirmed:'+row.id)!==undefined)throw Error('duplicate restored entity');await put(t,'confirmed:'+row.id,row);await updateBusiness(t,'confirmed-business:',undefined,row);await writeView(t,row,true)}
  });visible+=rows.length;rows=[];rowBytes=0;check('batch')};
  for await(const r of stage.records('visible')){
   const row={...(r.payload as EntityRow),workspaceId:identity.workspaceId};validateRow(row,identity.workspaceId);
   const n=recordBytes(row);if(rows.length&&(rows.length>=limits.rows||rowBytes+n>limits.bytes))await flushRows();
   rows.push(row);rowBytes+=n;if(rowBytes>=limits.bytes)await flushRows();
  }
  await flushRows();
  for(const section of projectedLocalSections)for await(const r of stage.records(section)){
   options.signal?.throwIfAborted();await runtime.transact(scope,'readwrite',t=>put(t,r.key,r.payload));
  }
  // Verify each remapped live row and each copied local record, including
  // revisions and links. No historical operation is treated as a new receipt.
  for await(const r of stage.records('visible')){
   options.signal?.throwIfAborted();const row={...(r.payload as EntityRow),workspaceId:identity.workspaceId},expected=canonical(row);
   await runtime.transact(scope,'readonly',async t=>{if(await t.get('confirmed:'+row.id)!==expected||await t.get('view:'+row.id)!==expected)throw Error('restored entity readback mismatch: '+row.id)});
  }
  for(const section of projectedLocalSections)for await(const r of stage.records(section))await runtime.transact(scope,'readonly',async t=>{if(await t.get(r.key)!==canonical(r.payload))throw Error('restored local record mismatch: '+r.key)});
  if(visible!==result.sections.find(s=>s.section==='visible')?.count)throw Error('restored entity count mismatch');
  if(result.header.profile==='merged-local-v1'){
   for await(const r of stage.mergedRows()){
    const row={...r,workspaceId:identity.workspaceId};validateRow(row,identity.workspaceId);
    const n=recordBytes(row);if(rows.length&&(rows.length>=limits.rows||rowBytes+n>limits.bytes))await flushRows();
    rows.push(row);rowBytes+=n;if(rowBytes>=limits.bytes)await flushRows();
   }
   await flushRows();
   for await(const r of stage.mergedRows())await runtime.transact(scope,'readonly',async t=>{
    const expected=canonical({...r,workspaceId:identity.workspaceId});
    if(await t.get('confirmed:'+r.id)!==expected||await t.get('view:'+r.id)!==expected)throw Error('merged entity readback mismatch');
   });
   const goals=await stage.mergedGoalRecords();
   if(goals)await runtime.transact(scope,'readwrite',async t=>{
    for(const [key,value] of Object.entries(goals)){
     await put(t,key,value);
     if(await t.get(key)!==canonical(value))throw Error('merged goal readback mismatch: '+key);
    }
   });
  }
  check('projected');
  const repo=createV3Repository(runtime,identity);
  if(!await repo.openLocalFormat()||(await repo.syncState()).pendingCount!==0||await repo.nextPush()!==null)throw Error('restore queue must be empty');
  if((await repo.indexMaintenanceStatus()).some(Boolean))throw Error('restored derived readiness must start empty');
  for(const step of steps(repo)){
   let done=false;
   for(let i=0;i<20000;i++){options.signal?.throwIfAborted();if(await step(200)){done=true;break}}
   if(!done)throw Error('restore index rebuild budget exceeded');
  }
  if(!(await repo.indexMaintenanceStatus()).every(Boolean))throw Error('restore index rebuild incomplete');
  if(result.header.profile==='isolated-local-v1'||result.header.profile==='merged-local-v1'){
   const decisions=isolatedConflictPort((mode,fn)=>store.transact(physical(id),mode,async t=>{
    if(canonical(await readMarker(t))!==canonical({state:'building',id}))throw Error('restore generation fence changed');return fn(t);
   }),{...result.header.source,deviceId:uuid(result.header.source.deviceId,'device')},identity);
   for await(const r of stage.records('isolated-decision')){options.signal?.throwIfAborted();await decisions.restoreAudit(r.payload as LocalAudit)}
   if(!(await repo.indexMaintenanceStatus()).every(Boolean)||await repo.nextPush()!==null)throw Error('restored decision indexes or queue invalid');
  }
  check('indexes-ready');
  const root:Root={format:1,id,identity,profile:'isolated-readonly',source:result.header,sha256:result.sha256,records:result.count,visible,frozenAt:result.header.createdAt,restoredVersion:await repo.catalogVersion()};
  await store.transact(physical(id),'readwrite',async t=>{
   if(canonical(await readMarker(t))!==canonical({state:'building',id}))throw Error('restore generation fence changed');
   await put(t,marker,{state:'sealed',root});
  });
  check('sealed');check('before-root');
  // Exactly one catalog transaction is the visibility boundary. Candidate
  // data are already sealed; cleanup must first win this same journal CAS.
  await store.transact(catalog,'readwrite',async t=>{
   const prior=readEntry(await t.get(entryKey(id)),id);
   if(prior?.state!=='building'||canonical(prior.identity)!==canonical(identity))throw Error('restore publication fence changed');
   await put(t,entryKey(id),{id,identity,state:'published',root,...(prior.job?{job:prior.job}:{})} satisfies Entry);
   check('root-transaction');
  });
  check('after-root');return root;
 }
 async function open(id:string){
  const e=await journal(id);if(e?.state!=='published')return null;
  const root=e.root;
  // No runtime writes, transport injection or raw store access on this port.
  const runtime=candidateStore(store,id,e.identity,false,root),archive=sourceStage(store,id,e.identity,root),repo=createV3Repository(runtime,e.identity);
  await runtime.transact(canonical([e.identity.workspaceId,e.identity.deviceId,e.identity.generation]),'readonly',async()=>{});
  const records=(section:BackupSection)=>{if(!mergedFullBackupSections.includes(section))throw Error('unknown source section');return archive.records(section)};
  async function* attachment(id:EntityId){
   uuid(id,'entity');
   const physicalScope=physical(root.id);
   const manifest=await store.transact(physicalScope,'readonly',async t=>{
    if(canonical(await readMarker(t))!==canonical({state:'sealed',root}))throw Error('restore generation fence changed');
    const r=await t.get(archivePrefix+'attachment-metadata:'+id)??await t.get(archivePrefix+'merge-attachment-metadata:'+id);return r===undefined?undefined:JSON.parse(r) as AttachmentRow;
   });
   if(!manifest)throw Error('restored attachment missing');
   let after:string|undefined,count=0,size=0;const hash=sha256.create();
   const prefix=archivePrefix+(await store.transact(physicalScope,'readonly',t=>t.get(archivePrefix+'merge-attachment-metadata:'+id))!==undefined?'merge-attachment-binary:':'attachment-binary:')+id+':';
   for(;;){
    const page=await store.transact(physicalScope,'readonly',async t=>{
     if(canonical(await readMarker(t))!==canonical({state:'sealed',root}))throw Error('restore generation fence changed');
     return t.scan(prefix,1,after);
    });
    if(!page.length)break;
    const [key,raw]=page[0],v=JSON.parse(raw);if(v.attachmentId!==id||v.index!==count++)throw Error('restored attachment sequence mismatch');
    const b=chunkBytes(v);size+=b.length;hash.update(b);if(size>manifest.size)throw Error('restored attachment exceeds manifest');yield b;after=key;
   }
   if(size!==manifest.size||Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('')!==manifest.sha256)throw Error('restored attachment checksum mismatch');
  }
  const preference=async(key:string)=>{
   if(!isBackupPreference(key))throw Error('unsupported restored preference');
   return candidateStore(store,id,e.identity,true,root).transact('backup-validation:'+id,'readonly',async t=>{const raw=await t.get('preferences:'+key);return raw===undefined?null:JSON.parse(raw) as string});
  };
  const sourceConflictResolution=async(operationId:OperationId)=>{
   uuid(operationId,'operation');
   return candidateStore(store,id,e.identity,true,root).transact('backup-validation:'+id,'readonly',async t=>{
    if(await t.get('conflict:conflict:'+operationId)===undefined)throw Error('source conflict evidence missing');
    const raw=await t.get('conflict-resolution:conflict-resolution:'+operationId);
    if(raw===undefined)return {status:'unresolved' as const,audit:null};
    const state:ConflictResolution=JSON.parse(raw);validateConflictResolution(state);
    const event=await t.get('conflict-audit:conflict-audit:'+state.eventId);
    const audit:ConflictAudit=JSON.parse(event??'null');validateConflictAudit(audit);matchConflictAudit(state,audit,root.source.source.deviceId);
    if(state.operationId!==operationId)throw Error('source conflict identity mismatch');
    return {status:state.status,audit};
   });
  };
  const decisions=isolatedConflictPort((mode,fn)=>store.transact(physical(id),mode,async t=>{
   if(canonical(await readMarker(t))!==canonical({state:'sealed',root}))throw Error('restore generation fence changed');
   if(mode==='readwrite'&&await t.get('restore:freeze')!==undefined)throw Error('isolated generation is protected');
   return fn(t);
  }),{...root.source.source,deviceId:uuid(root.source.source.deviceId,'device')},e.identity);
  return {root,records,attachment,preference,sourceConflictResolution,mergeReports:archive.mergeReports,decisions:{list:decisions.list,detail:decisions.detail,resolve:decisions.resolve},find:repo.find,findConfirmed:repo.findConfirmed,listActiveTasks:repo.listActiveTasks,listTrash:repo.listTrash,searchCommands:repo.searchCommands,statisticsOverview:repo.statisticsOverview,listCatalog:repo.listCatalog,pointsBalance:repo.pointsBalance,projectGoalModel:repo.projectGoalModel,indexMaintenanceStatus:repo.indexMaintenanceStatus,syncState:repo.syncState,nextPush:repo.nextPush,
   async sync(){throw Error('isolated restored workspace has no transport')},
   async execute(){throw Error('isolated restored workspace is read-only')}};
 }
 // Internal isolated-slot coordination only. Pin is a durable physical
 // generation fence: old handles cannot change a protected generation.
 async function assertUnprotected(id:string){
  const e=await journal(id);if(e?.state!=='published')throw Error('restore root unavailable');
  await store.transact(physical(id),'readonly',async t=>{
   if(canonical(await readMarker(t))!==canonical({state:'sealed',root:e.root})||await t.get('restore:freeze')!==undefined)throw Error('isolated generation already protected');
  });
 }
 async function pin(id:string,token:string){
  uuid(token,'pin');const e=await journal(id);if(e?.state!=='published')throw Error('restore root unavailable');
  return store.transact(physical(id),'readwrite',async t=>{
   if(canonical(await readMarker(t))!==canonical({state:'sealed',root:e.root}))throw Error('restore generation fence changed');
   const held=await get<string>(t,'restore:freeze');if(held!==undefined&&held!==token)throw Error('isolated generation already protected');
   const m=await get<{viewVersion:string;pendingCount:number}>(t,'runtime:meta');if(!m||m.pendingCount!==0)throw Error('invalid isolated generation metadata');
   await put(t,'restore:freeze',token);return m.viewVersion;
  });
 }
 async function release(id:string,token:string){
  uuid(token,'pin');await store.transact(physical(id),'readwrite',async t=>{
   if(await get<string>(t,'restore:freeze')===token)await t.remove('restore:freeze');
  });
 }
 async function exportIsolated(id:string,token:string,backupId:string,at:string,sink:(chunk:Uint8Array)=>Promise<void>,signal?:AbortSignal,stageId:string=crypto.randomUUID()){
  const e=await journal(id);if(e?.state!=='published')throw Error('restore root unavailable');const root=e.root;
  const read=async<T>(fn:(t:RecordTransaction)=>Promise<T>)=>store.transact(physical(id),'readonly',async t=>{
   if(canonical(await readMarker(t))!==canonical({state:'sealed',root})||await get<string>(t,'restore:freeze')!==token)throw Error('isolated capture fence changed');
   return fn(t);
  });
  const initial=await read(t=>get<{viewVersion:string;cursor:string;sequence:string;pendingCount:number}>(t,'runtime:meta'));
  if(!initial||initial.cursor!=='0'||initial.sequence!=='0'||initial.pendingCount!==0)throw Error('invalid isolated capture metadata');
  const scratch=createBackupValidationStage(store,stageId),header=backupHeader(root.source.source,backupId,at,root.source.profile==='merged-local-v1'?'merged-local-v1':'isolated-local-v1');
  try{
   const archive=sourceStage(store,id,e.identity,root);
   for(const section of [...fullBackupSections,...mergeSections])for await(const r of archive.records(section)){signal?.throwIfAborted();await scratch.stage(section,r)}
   let after:string|undefined,count=0;
   for(;;){
    signal?.throwIfAborted();const page=await read(t=>t.scan('decision:audit:',1,after));if(!page.length)break;
    const [key,raw]=page[0],a=JSON.parse(raw) as LocalAudit;
    if(key!=='decision:audit:'+a.eventId||canonical(await read(t=>get(t,'decision:state:'+a.operationId)))!==canonical({eventId:a.eventId,status:a.to}))throw Error('isolated decision audit/state mismatch');
    await scratch.stage('isolated-decision',{key:String(a.resultVersion).padStart(19,'0')+':'+a.eventId,kind:'isolated-decision',payload:a});after=key;count++;
   }
   let states=0;after=undefined;
   for(;;){const page=await read(t=>t.scan('decision:state:',1,after));if(!page.length)break;const [key,raw]=page[0],s=JSON.parse(raw);
    const a=await read(t=>get<LocalAudit>(t,'decision:audit:'+s.eventId));if(!a||key!=='decision:state:'+a.operationId||s.status!==a.to)throw Error('orphan isolated decision state');states++;after=key}
   if(states!==count||BigInt(initial.viewVersion)!==BigInt(count)+1n)throw Error('isolated decision count mismatch');
   await scratch.verify(header.source);
   let visible=0;
   for await(const row of scratch.projectedRows()){
    signal?.throwIfAborted();const expected=canonical({...row,workspaceId:e.identity.workspaceId});
    await read(async t=>{if(await t.get('runtime:view:'+row.id)!==expected||await t.get('runtime:confirmed:'+row.id)!==expected)throw Error('isolated capture entity mismatch: '+row.id)});visible++;
   }
   for(const prefix of ['runtime:view:','runtime:confirmed:']){
    let n=0,after:string|undefined;for(;;){const page=await read(t=>t.scan(prefix,1,after));if(!page.length)break;n++;after=page[0][0]}
    if(n!==visible)throw Error('isolated capture entity count mismatch');
   }
   const goals=await scratch.mergedGoalRecords();
   for(const section of projectedLocalSections){
    if(section==='goals'&&goals){
     for(const [key,value] of Object.entries(goals))await read(async t=>{if(await t.get('runtime:'+key)!==canonical(value))throw Error('isolated capture merged goals mismatch')});
    }else for await(const r of scratch.records(section))await read(async t=>{if(await t.get('runtime:'+r.key)!==canonical(r.payload))throw Error('isolated capture local record mismatch')});
   }
   const result=await exportBackup(header,scratch.records,sink,async()=>{await read(async t=>{
    if(canonical(await get(t,'runtime:meta'))!==canonical(initial)||(await t.scan('runtime:outbox:',1)).length)throw Error('isolated capture changed');
   })},signal);
   return {...result,viewVersion:initial.viewVersion,visible,decisions:count};
  }finally{await scratch.clear()}
 }
 async function cleanup(id:string){
  const acquired=await store.transact(catalog,'readwrite',async t=>{
   const e=readEntry(await t.get(entryKey(id)),id);if(!e||e.state==='published')throw Error('cannot clean published or unknown restore');
   if(e.state==='aborted')return false;await put(t,entryKey(id),{id,identity:e.identity,state:'cleaning',...(e.job?{job:e.job}:{})} satisfies Entry);return true;
  });
  if(!acquired)return;
  await store.transact(physical(id),'readwrite',async t=>{if(canonical(await readMarker(t))!==canonical({state:'aborted',id}))await put(t,marker,{state:'cleaning',id})});
  for(;;){
   const n=await store.transact(physical(id),'readwrite',async t=>{
    const page=await t.scan('',2),keys=page.map(([k])=>k).filter(k=>k!==marker);
    for(const k of keys)await t.remove(k);return keys.length;
   });if(!n)break;
  }
  // Retain a one-record generation tombstone to fence late initializers.
  await store.transact(physical(id),'readwrite',t=>put(t,marker,{state:'aborted',id}));
  await store.transact(catalog,'readwrite',async t=>{const e=readEntry(await t.get(entryKey(id)),id);if(e?.state==='cleaning')await put(t,entryKey(id),{id,identity:e.identity,state:'aborted',...(e.job?{job:e.job}:{})} satisfies Entry)});
 }
 // Called only for a protection explicitly selected in the slot journal.
 // Invalidate every existing handle before removing any physical records.
 // Read-only evidence for managed slot recovery. A catalog/physical
 // mismatch is not proof of death or permission to release a pin.
 async function fenceEvidence(id:string){
  const entry=await journal(id);
  const physicalState=await store.transact(physical(id),'readonly',async t=>({
   marker:await readMarker(t),token:await get<string>(t,'restore:freeze'),hasRecords:(await t.scan('',1)).length>0
  }));
  return {entry,...physicalState};
 }
 async function discardProtection(id:string,token:string){
  uuid(token,'pin');
  const e=await journal(id);if(!e)throw Error('unknown protection');
  if(e.state==='published'){
   await store.transact(physical(id),'readwrite',async t=>{
    const state=await readMarker(t);
    if(canonical(state)===canonical({state:'cleaning',id})||canonical(state)===canonical({state:'aborted',id}))return;
    if(canonical(state)!==canonical({state:'sealed',root:e.root})||await get<string>(t,'restore:freeze')!==token)throw Error('protection deletion fence changed');
    await put(t,marker,{state:'cleaning',id});
   });
   await store.transact(catalog,'readwrite',async t=>{
    const prior=readEntry(await t.get(entryKey(id)),id);
    if(prior?.state==='published'&&canonical(prior.root)===canonical(e.root))await put(t,entryKey(id),{id,identity:e.identity,state:'cleaning',...(e.job?{job:e.job}:{})} satisfies Entry);
    else if(prior?.state!=='cleaning'&&prior?.state!=='aborted')throw Error('protection journal changed');
   });
  }else if(e.state!=='cleaning'&&e.state!=='aborted')throw Error('protection deletion journal invalid');
  await cleanup(id);
  const remaining=await store.transact(physical(id),'readonly',t=>t.scan('',2));
  if(remaining.length!==1||remaining[0][0]!==marker||canonical(JSON.parse(remaining[0][1]))!==canonical({state:'aborted',id}))throw Error('protection deletion readback mismatch');
 }
 return {reserve,reserveMerge,restore,list,listPending,open,cleanup,assertUnprotected,pin,release,exportIsolated,discardProtection,fenceEvidence};
}
