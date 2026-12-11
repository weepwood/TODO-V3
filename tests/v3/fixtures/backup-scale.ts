import {runDense,prepareDisaster,runDisaster} from './backup-dense.ts';
import {exportIsolatedBackupEnvelope,restoreIsolatedBackupEnvelope} from '../../../src/services/v3/isolated-encrypted-backup.ts';
import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {exportLocalBackup} from '../../../src/services/v3/backup-export.ts';
import {createBackupDownloadSink} from '../../../src/services/v3/backup-browser.ts';
import {webBackupCaptureLease} from '../../../src/services/v3/backup-capture.ts';
import {createBackupValidationStage} from '../../../src/services/v3/backup-validation.ts';
import {createCapacityRecovery} from '../../../src/services/v3/capacity-recovery.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../../src/services/v3/isolated-overwrite.ts';
import {capacityFileChunks} from '../../../src/services/v3/backup-capacity.ts';
import {fullBackupSections} from '../../../src/core/v3/backup-registry.ts';
import {backupHeader,exportBackup} from '../../../src/services/v3/backup-codec.ts';
import {browserCapacity} from '../../../src/services/v3/backup-capacity.ts';
import {canonical,uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow,ListRow} from '../../../src/core/v3/contracts.ts';
import {mergeEntityId,remapMergeRow} from '../../../src/services/v3/merge-mapping.ts';
import type {RecordStore} from '../../../src/services/v3/record-store.ts';
const id=(n:number)=>'44000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z',owner=id(90000);
const source={workspaceId:uuid(id(1),'workspace'),deviceId:id(2),generation:'1'},scope=canonical([source.workspaceId,source.deviceId,source.generation]);
const list:ListRow={kind:'list',id:uuid(id(10),'entity'),workspaceId:source.workspaceId,revision:counter('3','revision'),name:'List',folderId:null};
const make=(i:number):TaskRow=>({kind:'task',id:uuid(id(10000+i),'entity'),workspaceId:source.workspaceId,revision:counter('3','revision'),listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:(0x1000000000000000n+BigInt(i)).toString(16),start:{kind:'date',date:'2026-12-06'},deadline:null,durationMinutes:90,points:0,occurrence:null,title:'Task '+i,notes:'Line 1\nLine 2',priority:3,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const targetSource={workspaceId:uuid(id(3),'workspace'),deviceId:id(4),generation:'1'};
const targetList:ListRow={...list,id:uuid(id(11),'entity'),workspaceId:targetSource.workspaceId,name:'Target'};
const empty=async function*(){};
const meta={format:5,cursor:'10',sequence:'0',viewVersion:'99',pendingCount:0};
const heap=()=>((performance as unknown as {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize??null);
const storage=async()=>{try{return await navigator.storage.estimate()}catch{return {}}};
const log=(v:unknown)=>console.log('R706_SCALE '+JSON.stringify(v));
async function run(n:number,exportOnly=false,restoreOnly=false,encrypted=false){
 if(encrypted&&!restoreOnly)throw Error("encrypted benchmark requires restore-only");
 const encryption={kind:"encrypted" as const,passphrase:crypto.randomUUID()+crypto.randomUUID()};
 let phase='seed',tx=0,txMs=0,peak=heap(),samples=0,groups:Record<string,{n:number;ms:number}>= {},marks:Record<string,number>={},start=performance.now(),base=heap(),before=await storage();
 const sample=()=>{const v=heap();if(v!==null)peak=Math.max(peak??0,v);samples++};
 const db=await openV3IndexedDB(owner);
 const store:RecordStore={async transact(s,m,fn){
  const t=performance.now();let prefix='other';
  const r=await db.transact(s,m,x=>fn({...x,async scan(p,l,a){prefix='scan:'+p.split(':').slice(0,2).join(':');return x.scan(p,l,a)},async put(k,v){prefix='put:'+k.split(':').slice(0,2).join(':');return x.put(k,v)},async get(k){prefix='get:'+k.split(':').slice(0,2).join(':');return x.get(k)},async remove(k){prefix='remove:'+k.split(':').slice(0,2).join(':');return x.remove(k)}}));
  const ms=performance.now()-t;tx++;txMs+=ms;const key=m+':'+(s.startsWith('backup-overwrite-spool')?'spool':s.startsWith('backup-validation')?'stage':s.startsWith('backup-restore-generation')?'generation':'source')+':'+prefix;
  const g=groups[key]??={n:0,ms:0};g.n++;g.ms+=ms;if(tx%250===0)sample();return r
 }};
 const timer=setInterval(sample,100);
 let usagePeak=0,usageSamples=0;const usageSample=async()=>{const v=await storage();if(typeof v.usage==='number'){usagePeak=Math.max(usagePeak,v.usage);usageSamples++}};const usageTimer=setInterval(()=>void usageSample(),1000);
 const begin=async(p:string)=>{phase=p;tx=0;txMs=0;groups={};marks={};base=heap();peak=base;samples=0;before=await storage();usagePeak=before.usage??0;usageSamples=0;start=performance.now();log({event:'start',phase,before})};
 const mark=(p:string)=>{marks[p]=Math.round(performance.now()-start);log({event:'checkpoint',phase,point:p,ms:marks[p],tx})};
 const end=async(extra:Record<string,unknown>={})=>{sample();const ms=performance.now()-start,after=await storage();usagePeak=Math.max(usagePeak,after.usage??0);log({event:'end',phase,ms,usagePeak,usageSamples,heapBaseline:base,heapPeak:peak,samples,transactions:tx,transactionMs:txMs,before,after,marks,hotspots:Object.entries(groups).sort((a,b)=>b[1].ms-a[1].ms).slice(0,12),...extra})};
 const sink=await createBackupDownloadSink();
 try{
  await begin('seed');
  // Seed the exact authoritative mirror and metadata of the stage03 fixture.
  // No unrelated derived source indexes: restore rebuilds all 12 families.
  for(let i=-1;i<n;i+=64)await store.transact(scope,'readwrite',async t=>{for(let j=i;j<Math.min(n,i+64);j++){const r=j===-1?list:make(j);for(const p of ['confirmed:','view:'])await t.put(p+r.id,canonical(r))}});
  await store.transact(scope,'readwrite',t=>t.put('meta',canonical(meta)));await end({tasks:n});
  await begin('export');
  const stage=createBackupValidationStage(store,crypto.randomUUID());
  let info;
  let envelope:{plaintextBytes:number;encryptedBytes:number;segments:number}|undefined;
  const produce=(write:(b:Uint8Array)=>Promise<void>)=>exportLocalBackup(store,source,webBackupCaptureLease(owner,source),{preferences:empty,attachmentMetadata:empty},crypto.randomUUID(),at,write,undefined,{stage,readAttachment:async()=>undefined,capacity:browserCapacity});
  try{if(encrypted){const sealed=await exportIsolatedBackupEnvelope(encryption,produce,sink.write);if(sealed.kind!=='encrypted')throw Error('envelope mode changed');info=sealed.result;envelope={plaintextBytes:sealed.plaintextBytes,encryptedBytes:sealed.encryptedBytes,segments:sealed.segments}}else info=await produce(sink.write)}finally{await stage.clear()}
  const sealed=await sink.seal();if(envelope&&envelope.encryptedBytes!==sealed.size)throw Error('ciphertext size mismatch');
  await end({bytes:sealed.size,records:info.count,mode:sealed.mode,capacity:info.capacity,envelope});
  if(exportOnly)return {ok:true,exportOnly:true,records:info.count,bytes:sealed.size};
  // On large runs require file-backed OPFS and read slices directly.
  // The fresh isolated origin has exactly one sealed export. Avoid
  // fetch(url).blob(), which could materialize the entire archive.
  let file:Blob;
  if(n>=100000){
   if(sealed.mode!=='opfs')throw Error('large benchmark requires OPFS, no Blob fallback');
   const directory=await navigator.storage.getDirectory(),names:string[]=[];
   for await(const name of directory.keys())if(name.startsWith('todo-v3-export-'))names.push(name);
   if(names.length!==1)throw Error('isolated export file count mismatch');
   file=await (await directory.getFileHandle(names[0])).getFile();
   if(file.size!==sealed.size)throw Error('sealed OPFS file size mismatch');
   log({event:'stream-source',mode:'opfs-file-slices',bytes:file.size,chunkBytes:65536});
  }else file=await (await fetch(sealed.url)).blob();
  const cap=createCapacityRecovery(store),recovery=createIsolatedRecovery(store),slots=createIsolatedOverwrite(store);
  await begin('restore');
  const restored=encrypted?await restoreIsolatedBackupEnvelope(store,file,encryption,browserCapacity,{checkpoint:mark}):await cap.restore(file,{checkpoint:mark});await end({root:restored.root.id,visible:restored.root.visible,records:restored.root.records,capacity:restored.capacity});
  if(restored.root.sha256!==info.sha256||restored.root.visible!==n+1)throw Error('restore identity mismatch');
  await begin('restore-readback');
  const opened=await recovery.open(restored.root.id);if(!opened)throw Error('missing restored root');
  let compared=0;
  for await(const r of opened.records('visible')){
   const expected=r.kind==='list'?list:make(Number(r.key.slice(-12))-10000);
   if(canonical(r.payload)!==canonical(expected))throw Error('source record mismatch');
   const row={...expected,workspaceId:restored.root.identity.workspaceId};
   if(canonical(await opened.find(expected.id))!==canonical(row)||canonical(await opened.findConfirmed(expected.id))!==canonical(row))throw Error('restore mirror mismatch');
   compared++;
  }
  if(compared!==n+1||!(await opened.indexMaintenanceStatus()).every(Boolean)||await opened.nextPush()!==null)throw Error('restore completeness');
  await end({compared,indexes:12,replay:0});
  if(restoreOnly){
   await begin('all-sections-readback');
   const counts:Record<string,number>={};
   for(const section of fullBackupSections){
    let count=0;
    for await(const r of opened.records(section)){
     if(section==='confirmed'||section==='visible'){
      const i=Number(r.key.slice(-12))-10000,expected=i===-9990?list:make(i);
      if(i!==-9990&&(i<0||i>=n)||r.key!==(section==='confirmed'?'confirmed:':'view:')+expected.id||r.kind!==expected.kind||canonical(r.payload)!==canonical(expected))throw Error('section readback mismatch '+section+' '+r.key);
      const live={...expected,workspaceId:restored.root.identity.workspaceId};
      if(canonical(await (section==='confirmed'?opened.findConfirmed(expected.id):opened.find(expected.id)))!==canonical(live))throw Error('section runtime mismatch '+r.key);
      if(canonical(JSON.parse(await store.transact(scope,'readonly',t=>t.get(r.key))??'null'))!==canonical(expected))throw Error('source changed '+r.key);
     }else if(section!=='metadata'||r.key!=='meta'||canonical(r.payload)!==canonical(meta))throw Error('unexpected backup section record '+section);
     count++;
    }
    const want=section==='confirmed'||section==='visible'?n+1:section==='metadata'?1:0;
    if(count!==want)throw Error('section count mismatch '+section);counts[section]=count;
   }
   const total=Object.values(counts).reduce((a,b)=>a+b,0);
   if(total!==info.count||restored.root.records!==total||canonical(JSON.parse(await store.transact(scope,'readonly',t=>t.get('meta'))??'null'))!==canonical(meta))throw Error('source total mismatch');
   await end({counts,total,sourceUnchanged:true,indexes:12,replay:0});
   await begin('fault-sample');
   // Large input: fail after one durable batch, then verify old published
   // root, invisibility of the candidate, and idempotent cleanup.
   if(encrypted){
    const prior=await recovery.list(),pending=await recovery.listPending();
    const reject=async(action:()=>Promise<unknown>,pattern:RegExp)=>{let error:unknown;try{await action()}catch(e){error=e}if(!error||!pattern.test(String(error)))throw Error('expected encrypted rejection: '+String(error));if(canonical(await recovery.list())!==canonical(prior)||canonical(await recovery.listPending())!==canonical(pending))throw Error('rejected envelope changed roots/pending')};
    await reject(()=>restoreIsolatedBackupEnvelope(store,file,{kind:'encrypted',passphrase:crypto.randomUUID()+crypto.randomUUID()}),/authentication/);
    await reject(()=>restoreIsolatedBackupEnvelope(store,file,{kind:'plaintext',acknowledgeUnencrypted:true}),/requires passphrase/);
    await reject(()=>restoreIsolatedBackupEnvelope(store,new Blob(['{"type":"header"}']),encryption),/no plaintext fallback/);
    const mutate=async(pos:number)=>{const b=new Uint8Array(await file.slice(pos,pos+1).arrayBuffer());b[0]^=1;return new Blob([file.slice(0,pos),b,file.slice(pos+1)])};
    const first=await mutate(40);await reject(()=>restoreIsolatedBackupEnvelope(store,first,encryption),/authentication/);
    const last=await mutate(file.size-1);await reject(()=>restoreIsolatedBackupEnvelope(store,last,encryption),/authentication/);
    let injected=false;await reject(()=>restoreIsolatedBackupEnvelope(store,file,encryption,browserCapacity,{checkpoint:p=>{if(p==='batch'&&!injected){injected=true;throw Error('injected encrypted interruption')}}}),/injected encrypted interruption/);
    if(!injected)throw Error('missing interruption');
    const previous=await recovery.open(restored.root.id);if(!previous||canonical(previous.root)!==canonical(restored.root)||!(await previous.indexMaintenanceStatus()).every(Boolean)||await previous.nextPush()!==null)throw Error('published root changed');
    await end({rejections:6,priorRootUnchanged:true,failedCandidateVisible:false,cleanupComplete:true});
    return {ok:true,restoreOnly:true,encrypted:true,tasks:n,records:total,bytes:sealed.size,compared,confirmed:n+1,visible:n+1,indexes:12,replay:0,rejections:6};
   }
   const key=await recovery.reserve();let injected=false;
   try{await recovery.restore(key,capacityFileChunks(file),{checkpoint:p=>{if(p==='batch'&&!injected){injected=true;throw Error('injected large input interruption')}}});throw Error('expected failure')}
   catch(e){if(!injected||String(e)!=='Error: injected large input interruption')throw e}
   if(await recovery.open(key)!==null||!(await recovery.listPending()).attempts.some(a=>a.id===key))throw Error('failed candidate visible');
   await recovery.cleanup(key);await recovery.cleanup(key);
   const remaining=await store.transact('backup-restore-generation:'+key,'readonly',t=>t.scan(''));
   if(remaining.length!==1||remaining[0][0]!=='restore:state'||JSON.parse(remaining[0][1]).state!=='aborted')throw Error('cleanup incomplete');
   if((await recovery.listPending()).attempts.some(a=>a.id===key)||await recovery.open(key)!==null)throw Error('failed candidate still pending');
   const prior=await recovery.open(restored.root.id);
   if(!prior||canonical(prior.root)!==canonical(restored.root)||canonical(await prior.find(list.id))!==canonical({...list,workspaceId:restored.root.identity.workspaceId})||!(await prior.indexMaintenanceStatus()).every(Boolean)||await prior.nextPush()!==null)throw Error('published root changed');
   await end({injected,failedCandidateVisible:false,cleanupRecords:remaining.length,priorRootUnchanged:true});
   return {ok:true,restoreOnly:true,tasks:n,records:total,bytes:sealed.size,compared,confirmed:n+1,visible:n+1,indexes:12,replay:0};
  }
  await begin('target-setup');
  const out:Uint8Array<ArrayBuffer>[]=[];
  await exportBackup(backupHeader(targetSource,crypto.randomUUID(),at,'full-local-v1'),async function*(s){if(s==='metadata')yield {key:'meta',kind:'metadata',payload:meta};if(s==='confirmed'||s==='visible')yield {key:(s==='confirmed'?'confirmed:':'view:')+targetList.id,kind:'list',payload:targetList}},async b=>{out.push(b.slice())},async()=>{});
  const target=await cap.restore(new Blob(out)),slot=await slots.create(target.root.id),initial=await slots.open(slot),old=await initial.workspace.find(targetList.id);await end();
  await begin('merge');
  const merged=await cap.merge(slot,initial.slot.version,file,at,{checkpoint:mark});await end({visible:merged.workspace.root.visible,report:merged.report,capacity:merged.capacity});
  if(merged.report.outcome!=='applied'||merged.report.entities!==n+1||merged.workspace.root.visible!==n+2)throw Error('merge count mismatch');
  await begin('merge-readback');
  const reopened=await slots.openManaged(slot);if(!reopened.workspace||reopened.recovery.status!=='clean')throw Error('merge root not settled');
  if(canonical(await reopened.workspace.find(targetList.id))!==canonical(old))throw Error('target changed');
  for(let i=-1;i<n;i++){const row=i===-1?list:make(i),expected={...remapMergeRow(row,targetSource.workspaceId,source.workspaceId),workspaceId:merged.workspace.root.identity.workspaceId},key=mergeEntityId(targetSource.workspaceId,source.workspaceId,row.id);if(canonical(await reopened.workspace.find(key))!==canonical(expected)||canonical(await reopened.workspace.findConfirmed(key))!==canonical(expected))throw Error('merged mirror mismatch '+i)}
  if(!(await reopened.workspace.indexMaintenanceStatus()).every(Boolean)||await reopened.workspace.nextPush()!==null)throw Error('merge completeness');
  await end({compared:n+1,indexes:12,replay:0,targetUnchanged:true});
  return {ok:true,slot,restored:restored.root.id,merged:merged.slot.active};
 }catch(e){log({event:'error',phase,error:String(e)});throw e}finally{clearInterval(timer);clearInterval(usageTimer);await sink.dispose();db.close()}
}
(window as unknown as {scale:unknown}).scale={run,runDense,prepareDisaster,runDisaster};
