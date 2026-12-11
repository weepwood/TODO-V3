import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonical} from '../../src/core/v3/contracts.ts';
import {archiveImportId} from '../../src/core/v3/content-archive.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {backupHeader,exportBackup} from '../../src/services/v3/backup-codec.ts';
import {exportLocalBackup,inspectFullBackup} from '../../src/services/v3/backup-export.ts';
import {createBackupValidationStage} from '../../src/services/v3/backup-validation.ts';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const id=n=>'48000000-0000-4000-8000-'+String(n).padStart(12,'0'),w=id(1),source={workspaceId:w,deviceId:id(2),generation:'1'},at='2026-12-05T00:00:00.000Z',scope=canonical([w,source.deviceId,'1']);
const list={kind:'list',id:id(10),workspaceId:w,revision:'1',name:'List',folderId:null};
const task={kind:'task',id:id(11),workspaceId:w,revision:'3',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'1000000000000000',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Original',notes:'Original notes',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const empty=async function*(){},lease={run:work=>work(async()=>{})},external={preferences:empty,attachmentMetadata:empty};
const chunks=async function*(b){for(let i=0;i<b.length;i+=65536)yield b.subarray(i,i+65536)};
const all=async it=>{const a=[];for await(const x of it)a.push(x);return a};
const raw=store=>store.transact(scope,'readonly',t=>t.scan(''));
const evidence=async store=>(await raw(store)).filter(([k])=>/^(conflict:|prediction:|history:|identity:|finished:)/.test(k));
const stateRows=async store=>(await raw(store)).filter(([k])=>/^(conflict-resolution:|conflict-audit:)/.test(k));
async function rejected(repo,n,mode='edit'){
 const current=await repo.find(task.id);
 const op=await repo.execute(id(n),{type:'task.edit',id:task.id,baseRevision:current.revision,patch:{title:'Local '+n}},at);
 const before=(await repo.syncState()).cursor,after=String(Number(before)+1);
 const remote={...current,revision:String(Number(current.revision)+1),title:'Remote '+n,...(mode==='delete'?{status:'deleted',deletedAt:at}: {})};
 await repo.receiveCommit({workspaceId:w,from:before,to:after,changes:[remote]});
 await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'conflict',cursor:after,reason:'revision-conflict',entityRevision:null});
 await repo.discardRejected();return op;
}
async function rebuild(repo,n,patch){
 const before=(await repo.syncState()).cursor,after=String(Number(before)+1),current=await repo.find(task.id);
 const op=await repo.execute(id(n),{type:'task.edit',id:task.id,baseRevision:current.revision,patch},at),row=await repo.find(task.id);
 await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'accepted',cursor:after,reason:null,entityRevision:row.revision});
 await repo.receiveCommit({workspaceId:w,from:before,to:after,changes:[row]});return op;
}
const incoming={workspaceId:id(3),viewVersion:'1',rows:[{...list,workspaceId:id(3)},{...task,workspaceId:id(3),title:'Imported'}]};
test('R7-04 manual reconstruction acknowledgement fixes archive gate without rewriting evidence',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,source);await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,task]});
  const conflict=await rejected(repo,20),initial=(await repo.conflicts())[0];assert.equal((await repo.conflictResolution(conflict.operationId)).status,'unresolved');
  await assert.rejects(repo.importArchiveTasks(incoming,[task.id],list.id,await repo.catalogVersion(),id(21),at),/处理冲突/);
  const proof=await rebuild(repo,22,{title:'Local 20'});
  assert.deepEqual((await repo.conflicts())[0],initial);assert.equal((await repo.archiveRestoreStatus()).hasConflicts,true);
  await assert.rejects(repo.importArchiveTasks(incoming,[task.id],list.id,await repo.catalogVersion(),id(21),at),/处理冲突/);
  const old=await evidence(store),v=await repo.catalogVersion(),before=await raw(store);
  await assert.rejects(repo.acknowledgeConflict(conflict.operationId,'adopted-local','manual',id(23),at,v,conflict.operationId),/historical operation/);
  store.failNext();await assert.rejects(repo.acknowledgeConflict(conflict.operationId,'adopted-local','manual rebuild checked',id(23),at,v,proof.operationId),/injected local failure/);
  assert.deepEqual(await raw(store),before);assert.deepEqual(await stateRows(store),[]);
  const result=await repo.acknowledgeConflict(conflict.operationId,'adopted-local','manual rebuild checked',id(23),at,v,proof.operationId);
  assert.equal(result.audit.actorDeviceId,source.deviceId);assert.equal(result.audit.at,at);assert.equal(result.audit.confirmedOperationId,proof.operationId);
  assert.deepEqual(await evidence(store),old);assert.equal((await repo.syncState()).pendingCount,0);assert.equal(await repo.nextPush(),null);
  await assert.rejects(repo.acknowledgeConflict(conflict.operationId,'ignored','again',id(24),at,v),/view-changed/);
  await assert.rejects(repo.acknowledgeConflict(conflict.operationId,'ignored','again',id(24),at,await repo.catalogVersion()),/already handled/);
  store.close();store.reopen();const reopened=createV3Repository(store,source);
  assert.deepEqual(await reopened.conflictResolution(conflict.operationId),{status:'adopted-local',audit:result.audit});
  assert.equal((await reopened.archiveRestoreStatus()).hasConflicts,false);assert.deepEqual(await reopened.conflicts(),[initial]);
  // Both archive APIs are admitted after explicit acknowledgement.
  const imported=await reopened.importArchiveTasks(incoming,[task.id],list.id,await reopened.catalogVersion(),id(21),at);
  assert.equal(imported.operationId,id(21));assert.equal((await reopened.find(await archiveImportId(w,incoming.workspaceId,task.id))).title,'Imported');
  assert.equal((await reopened.archiveRestoreStatus()).pendingCount,1);
  await assert.rejects(reopened.restoreArchiveFields({...incoming,workspaceId:w,rows:[list,task]},[{id:task.id,fields:['title']}],await reopened.catalogVersion(),id(25),at),/处理冲突/);
  const copied=await reopened.find(await archiveImportId(w,incoming.workspaceId,task.id));
  await reopened.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:imported.operationId,status:'accepted',cursor:'3',reason:null,entityRevision:'1'});
  await reopened.receiveCommit({workspaceId:w,from:'2',to:'3',changes:[copied]});
  await reopened.restoreArchiveFields({...incoming,workspaceId:w,rows:[list,task]},[{id:task.id,fields:['title']}],await reopened.catalogVersion(),id(25),at);
  assert.equal((await reopened.find(task.id)).title,'Original');assert.deepEqual(await reopened.conflicts(),[initial]);
  console.log('R704_STATE_GATE',JSON.stringify({beforeManual:'blocked',afterManual:'blocked',afterAcknowledgement:'allowed',imported:1,fieldRestore:1,pendingGate:true,rollback:true,evidenceUnchanged:true,reopen:true}));
 }finally{store.destroy()}
});
test('R7-04 all four terminal states, unresolved successor and immutable audit survive full-v2 restore',async()=>{
 const store=sqliteFixture();try{
  let repo=createV3Repository(store,source);await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,task]});
  const states=['adopted-local','merged','adopted-remote','ignored'],ids=[];
  for(const [i,status] of states.entries()){
   const op=await rejected(repo,30+i*4);ids.push(op.operationId);
   const proof=status==='adopted-local'||status==='merged'?await rebuild(repo,31+i*4,{title:'Manual '+i}):null;
   const preserved=await evidence(store);
   await repo.acknowledgeConflict(op.operationId,status,'explicit manual acknowledgement '+i,id(32+i*4),at,await repo.catalogVersion(),proof?.operationId??null);
   assert.deepEqual(await evidence(store),preserved);
  }
  const unresolved=await rejected(repo,50,'delete');ids.push(unresolved.operationId);
  assert.equal((await repo.archiveRestoreStatus()).hasConflicts,true);
  await assert.rejects(repo.importArchiveTasks(incoming,[task.id],list.id,await repo.catalogVersion(),id(51),at),/处理冲突/);
  const expected=await Promise.all(ids.map(i=>repo.conflictResolution(i))),original=await raw(store);
  const expectedEvidence=await repo.conflicts();
  assert.deepEqual(expected.map(s=>s.status),[...states,'unresolved']);
  const out=[];await assert.rejects(exportLocalBackup(store,source,lease,external,id(70),at,async()=>{}),/requires full backup/);
  const stage=createBackupValidationStage(store,id(71));
  const exported=await exportLocalBackup(store,source,lease,external,id(72),at,async b=>out.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>undefined});
  await stage.clear();
  const file=Buffer.concat(out),header=JSON.parse(out[0]);assert.equal(header.profile,'full-local-v2');assert.equal(Object.keys(header.sections).length,28);
  const records=out.map(b=>JSON.parse(b)).filter(r=>r.type==='record');
  const recovery=createIsolatedRecovery(store),key=await recovery.reserve(),root=await recovery.restore(key,chunks(file));
  assert.equal(root.sha256,exported.sha256);
  store.close();store.reopen();repo=createV3Repository(store,source);
  const opened=await createIsolatedRecovery(store).open(key);
  assert.deepEqual(await Promise.all(ids.map(i=>opened.sourceConflictResolution(i))),expected);
  for(const s of ['conflict','prediction','conflict-resolution','conflict-audit']){
   const restored=await all(opened.records(s)),expected=records.filter(r=>r.section===s).map(({key,kind,payload})=>({key,kind,payload}));
   assert.deepEqual(restored,expected);
  }
  assert.equal((await opened.syncState()).pendingCount,0);assert.equal(await opened.nextPush(),null);
  assert.deepEqual(await repo.conflicts(),expectedEvidence);assert.deepEqual(await raw(store),original);
  // Cross-check the evidence digest with independent Node crypto.
  for(const {audit} of expected.filter(s=>s.audit)){
   const p=records.find(r=>r.section==='conflict'&&r.key==='conflict:'+audit.operationId).payload;
   const pred=p.predicted.map(r=>records.find(x=>x.section==='prediction'&&x.key==='prediction:'+audit.operationId+':'+r.id).payload);
   assert.equal(audit.evidenceSha256,createHash('sha256').update([p,...pred].map(x=>canonical(x)+'\n').join('')).digest('hex'));
  }
  console.log('R704_STATE_BACKUP',JSON.stringify({profile:header.profile,records:root.records,states:5,explicit:4,audits:4,conflicts:5,predictions:5,sourceUnchanged:true,replay:0}));
  // Recompute hashes to prove semantic audit validation, not merely file integrity.
  const cases=[
   ['missing-audit',r=>r.section==='conflict-audit'?null:r,/invalid conflict audit/],
   ['missing-state',r=>r.section==='conflict-resolution'?null:r,/orphan audit/],
   ['changed-evidence',r=>r.section==='conflict-audit'?{...r,payload:{...r.payload,evidenceSha256:'0'.repeat(64)}}:r,/immutable evidence checksum/],
   ['wrong-status',r=>r.section==='conflict-resolution'?{...r,payload:{...r.payload,status:r.payload.status==='ignored'?'adopted-remote':'ignored'}}:r,/audit mismatch/],
  ];
  for(const [i,[name,change,pattern]] of cases.entries()){
   const bad=[],modified=records.map(change).filter(Boolean);
   await exportBackup(backupHeader(source,id(80+i),at,'full-local-v2'),async function*(s){for(const r of modified.filter(r=>r.section===s)){const {key,kind,payload}=r;yield {key,kind,payload}}},async b=>bad.push(Buffer.from(b)),async()=>{});
   await assert.rejects(inspectFullBackup(chunks(Buffer.concat(bad)),createBackupValidationStage(store,id(90+i))),pattern,name);
  }
  console.log('R704_STATE_TAMPER_REJECT',cases.length);
 }finally{store.destroy()}
});
