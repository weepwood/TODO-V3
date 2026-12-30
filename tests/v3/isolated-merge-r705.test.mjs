import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../src/services/v3/isolated-overwrite.ts';
import {backupHeader,exportBackup} from '../../src/services/v3/backup-codec.ts';
import {exportLocalBackup,inspectFullBackup} from '../../src/services/v3/backup-export.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {createBackupValidationStage} from '../../src/services/v3/backup-validation.ts';
import {mergeEntityId,remapMergeRow} from '../../src/services/v3/merge-mapping.ts';
import {entityReferences} from '../../src/core/v3/task-domain.ts';
import {seedDecision,id,source,scope,list,tasks,at} from './fixtures/conflict-decision.ts';
import {richSource} from './fixtures/rich-backup.mjs';
import {sqliteFixture} from './sqlite-fixture.mjs';
const all=async it=>{const a=[];for await(const r of it)a.push(r);return a};
const chunks=async function*(b){for(let i=0;i<b.length;i+=7777)yield b.subarray(i,i+7777)};
const generation=k=>'backup-restore-generation:'+k;
async function prepare(store){
 const seeded=await seedDecision(store),rich=await richSource(store),recovery=createIsolatedRecovery(store),manager=createIsolatedOverwrite(store),old=await recovery.open(seeded.key);
 const d=await old.decisions.detail(seeded.ids[0]);await old.decisions.resolve({eventId:id(100),operationId:d.id,expectedView:d.viewVersion,choice:{kind:'local'},basis:'synthetic merge base',at});
 const oldRows=await Promise.all([list,...tasks].map(r=>old.find(r.id))),oldState=await old.decisions.detail(d.id);
 const slot=await manager.create(seeded.key);
 const oldPhysical=await store.transact(generation(seeded.key),'readonly',t=>t.scan(''));
 const ordinary=await store.transact(scope,'readonly',t=>t.scan('')),richOrdinary=await store.transact(rich.scope,'readonly',t=>t.scan(''));
 return {...seeded,rich,recovery,manager,old,oldRows,oldState,slot,oldPhysical,ordinary,richOrdinary};
}
const frames=file=>file.toString().trimEnd().split('\n').map(JSON.parse);
async function reencode(file,change=r=>r){
 const parsed=frames(file),h=parsed[0],records=parsed.filter(r=>r.type==='record').map(change).filter(Boolean),out=[];
 await exportBackup(backupHeader(h.source,crypto.randomUUID(),at,h.profile),async function*(s){for(const r of records.filter(r=>r.section===s)){const {key,kind,payload}=r;yield {key,kind,payload}}},async b=>out.push(Buffer.from(b)),async()=>{});
 return Buffer.concat(out);
}
async function capture(recovery,key){
 const token=crypto.randomUUID(),out=[];await recovery.pin(key,token);
 try{const info=await recovery.exportIsolated(key,token,crypto.randomUUID(),at,async b=>out.push(Buffer.from(b)));return {file:Buffer.concat(out),info}}
 finally{await recovery.release(key,token)}
}
async function verifyMerged(workspace,p,sameIdentity=true){
 const input=frames(p.rich.file),h=input[0],visible=input.filter(r=>r.type==='record'&&r.section==='visible').map(r=>r.payload);
 const ws=workspace.root.identity.workspaceId;
 if(sameIdentity)assert.equal(ws,p.old.root.identity.workspaceId);
 for(const expected of p.oldRows){const row={...expected,workspaceId:ws};assert.deepEqual(await workspace.find(expected.id),row);assert.deepEqual(await workspace.findConfirmed(expected.id),row)}
 const mappedIds=new Set(visible.map(r=>mergeEntityId(source.workspaceId,h.source.workspaceId,r.id)));
 assert.equal(mappedIds.size,25);
 for(const r of visible){
  const expected={...remapMergeRow(r,source.workspaceId,h.source.workspaceId),workspaceId:ws};
  const hex=createHash('sha256').update(JSON.stringify(['todo-v3-isolated-merge-v1',source.workspaceId,h.source.workspaceId,r.id])).digest('hex');
  const independent=hex.slice(0,8)+'-'+hex.slice(8,12)+'-8'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);
  assert.equal(expected.id,independent);assert.notEqual(expected.id,r.id);assert.deepEqual(await workspace.find(expected.id),expected);assert.deepEqual(await workspace.findConfirmed(expected.id),expected);
  assert.deepEqual(entityReferences(expected),entityReferences(r).map(ref=>mergeEntityId(source.workspaceId,h.source.workspaceId,ref)));
  for(const ref of entityReferences(expected))assert.ok(mappedIds.has(ref),'mapped internal reference');
  assert.equal(expected.revision,r.revision);
 }
 const a=p.rich.attachment,aid=mergeEntityId(source.workspaceId,h.source.workspaceId,a.id);
 assert.equal(createHash('sha256').update(Buffer.concat((await all(workspace.attachment(aid))).map(Buffer.from))).digest('hex'),a.sha256);
 const goal=mergeEntityId(source.workspaceId,h.source.workspaceId,p.rich.goal.id);
 const m=await workspace.projectGoalModel('2026-12','2026-12-06',Intl.DateTimeFormat().resolvedOptions().timeZone,workspace.root.restoredVersion);
 assert.ok(m.rows.some(x=>x.goal.id===goal&&x.goal.taskIds.every(i=>mappedIds.has(i))));
 const [created]=input.find(r=>r.key==='project-goals:history').payload;
 assert.deepEqual(m.history,[{at:created.at,action:'create',goal:m.rows.find(x=>x.goal.id===goal).goal}]);
 assert.equal(await workspace.preference('theme'),null); // preserve target settings, archive source theme
 assert.deepEqual((await workspace.decisions.detail(p.oldState.id)).audit,p.oldState.audit);
 assert.deepEqual(await workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal((await workspace.syncState()).pendingCount,0);assert.equal(await workspace.nextPush(),null);
 assert.equal(workspace.root.visible,32);
}
test('R7-05 merge all 25 entity kinds with stable IDs, attachment, goal, duplicate and secondary backup',async()=>{
 const store=sqliteFixture();try{
  const p=await prepare(store),initial=await p.manager.open(p.slot);
  const merged=await p.manager.merge(p.slot,initial.slot.version,chunks(p.rich.file),at);
  assert.equal(merged.duplicate,false);assert.equal(merged.report.outcome,'applied');assert.equal(merged.report.entities,25);assert.equal(merged.report.goals,1);assert.equal(merged.report.status,null);
  await verifyMerged(merged.workspace,p);
  const raw=await store.transact(generation(merged.slot.active),'readonly',t=>t.scan(''));
  const duplicate=await p.manager.merge(p.slot,merged.slot.version,chunks(p.rich.file),at);
  assert.equal(duplicate.duplicate,true);assert.equal(duplicate.slot.active,merged.slot.active);assert.equal(duplicate.slot.version,merged.slot.version);
  const differentHeader=await reencode(p.rich.file),duplicate2=await p.manager.merge(p.slot,merged.slot.version,chunks(differentHeader),at);
  assert.equal(duplicate2.duplicate,true);assert.deepEqual(await store.transact(generation(merged.slot.active),'readonly',t=>t.scan('')),raw);
  const archived=await all(merged.workspace.records('merge-frame'));assert.deepEqual(Buffer.concat(archived.map(r=>Buffer.from(r.payload.base64,'base64'))),p.rich.file);
  const out=await capture(p.recovery,merged.slot.active),restoredId=await p.recovery.reserve();
  await p.recovery.restore(restoredId,chunks(out.file));const restored=await p.recovery.open(restoredId);
  assert.equal(restored.root.source.profile,'merged-local-v1');await verifyMerged(restored,p,false);
  assert.deepEqual(await all(restored.mergeReports()),await all(merged.workspace.mergeReports()));
  assert.deepEqual(await all(restored.records('merge-frame')),archived);
  // A merged backup is fully restorable, including as an overwrite protection.
  const overwritten=await p.manager.overwrite(p.slot,merged.slot.version,chunks(p.rich.file),at);
  const protectedMerged=await p.recovery.open(overwritten.slot.protections[0].generation);await verifyMerged(protectedMerged,p,false);
  const rolled=await p.manager.rollback(p.slot,overwritten.slot.version,overwritten.slot.protections[0].generation,at);await verifyMerged(rolled.workspace,p,false);
  assert.deepEqual(await all(rolled.workspace.mergeReports()),await all(merged.workspace.mergeReports()));
  await assert.rejects(p.manager.merge(p.slot,rolled.slot.version,chunks(out.file),at),/nested merged source unsupported|non-merged full source/);
  await p.manager.recoverInterrupted(p.slot);assert.equal((await p.manager.open(p.slot)).slot.active,rolled.slot.active);

  assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),p.ordinary);
  assert.deepEqual(await store.transact(p.rich.scope,'readonly',t=>t.scan('')),p.richOrdinary);
  console.log('R705_MERGE',JSON.stringify({kinds:25,imported:25,existing:7,total:32,goals:1,attachmentHash:true,duplicate:2,rootUnchangedOnDuplicate:true,sourceArchiveBytes:p.rich.file.length,secondaryRecords:out.info.count,overwriteRollback:true,nestedMergeRejected:true,indexes:12,replay:0}));
 }finally{store.destroy()}
});
test('project goal history merge keeps the base FIFO, remaps retired links and survives secondary capture',async()=>{
 const store=sqliteFixture();
 try{
  const rich=await richSource(store),recovery=createIsolatedRecovery(store),manager=createIsolatedOverwrite(store);
  const retired={...rich.goal,id:id(301),listIds:[id(302)],taskIds:[id(303)]};
  const base=Array.from({length:99},(_,i)=>({at,action:'update',goal:{...retired,completed:i+1}}));
  const out=[];
  await exportBackup(backupHeader(source,id(305),at,'full-local-v1'),async function*(s){
   if(s==='metadata')yield {key:'meta',kind:s,payload:{format:5,cursor:'0',sequence:'0',viewVersion:'100',pendingCount:0}};
   if(s==='goals'){
    yield {key:'project-goals',kind:s,payload:[]};
    yield {key:'project-goals:history',kind:s,payload:base};
   }
  },async b=>out.push(Buffer.from(b)),async()=>{});
  const key=await recovery.reserve();await recovery.restore(key,chunks(Buffer.concat(out)));
  const slot=await manager.create(key),initial=await manager.open(slot);
  const incoming=await reencode(rich.file,r=>r.key==='project-goals:history'?{...r,payload:[{at,action:'delete',goal:retired},...r.payload]}:r);
  const merged=await manager.merge(slot,initial.slot.version,chunks(incoming),at);
  assert.equal(merged.report.outcome,'applied');assert.equal(merged.report.goals,1);
  const origin=frames(rich.file)[0].source.workspaceId,map=ref=>mergeEntityId(source.workspaceId,origin,ref);
  const snapshot=async workspace=>workspace.projectGoalModel('2026-12','2026-12-06','UTC',workspace.root.restoredVersion);
  const model=await snapshot(merged.workspace);
  await store.transact(generation(merged.slot.active),'readonly',async t=>{
   assert.deepEqual(JSON.parse(await t.get('source:merge-goals')),model.allGoals);
   assert.deepEqual(JSON.parse(await t.get('source:merge-goal-history')),model.history);
  });
  assert.equal(model.history.length,100);assert.deepEqual(model.history.slice(0,98),base.slice(1));
  assert.deepEqual(model.history[98],{at,action:'delete',goal:{...retired,id:map(retired.id),listIds:retired.listIds.map(map),taskIds:retired.taskIds.map(map)}});
  assert.deepEqual(model.history[99].goal,model.rows[0].goal);
  const backup=await capture(recovery,merged.slot.active),again=await recovery.reserve();
  await recovery.restore(again,chunks(backup.file));
  const reopened=await recovery.open(again);
  assert.deepEqual((await snapshot(reopened)).history,model.history);
  assert.deepEqual((await all(reopened.records('goals')))[1].payload,base);
  assert.deepEqual(Buffer.concat((await all(reopened.records('merge-frame'))).map(r=>Buffer.from(r.payload.base64,'base64'))),incoming);
 }finally{store.destroy()}
});

test('workflow stage full backup and isolated merge preserve base config, archive journals and never replay either source',async()=>{
 const store=sqliteFixture();
 try{
  const recovery=createIsolatedRecovery(store),manager=createIsolatedOverwrite(store);
  const empty=async function*(){};
  async function makeFile(identity,name){
   const {workspaceId}=identity,repo=createV3Repository(store,identity);
   const task={...tasks[0],workspaceId};
   await repo.bootstrap({workspaceId,cursor:'0',rows:[{...list,workspaceId},task]});
   const rules=[{id:id(410),name,list:list.id,condition:'todo',action:'doing',trigger:'manual',enabled:true}];
   await repo.saveWorkflow(rules,await repo.catalogVersion());
   const run=await repo.executeWorkflow(rules,'2026-12-05','UTC',await repo.catalogVersion(),id(411),at);
   await repo.receiveReceipt({...identity,operationId:run.operationId,status:'accepted',cursor:'1',entityRevision:'2',reason:null});
   await repo.receiveCommit({workspaceId,from:'0',to:'1',changes:[await repo.find(task.id)]});
   await repo.undoWorkflow(run.operationId,await repo.catalogVersion(),id(412),at);
   const out=[],stage=createBackupValidationStage(store,crypto.randomUUID());
   try{
    await exportLocalBackup(store,identity,{run:work=>work(async()=>{})},{preferences:empty,attachmentMetadata:empty},crypto.randomUUID(),at,
     async b=>out.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>{throw Error('unexpected attachment')}});
   }finally{await stage.clear()}
   const file=Buffer.concat(out),records=frames(file).filter(r=>r.type==='record');
   const journal=records.find(r=>r.section==='workflow-run');
   assert.equal(journal.key,'workflow-run:0000000000000000001');
   assert.equal(journal.payload.operation.command.value,'doing');
   assert.equal(journal.payload.undo.operation.command.value,'todo');
   assert.equal(journal.payload.changes[0].listRevision,list.revision);
   assert.deepEqual(records.find(r=>r.section==='workflow').payload.rules,rules);
   return {file,rules,journal:journal.payload};
  }
  const base=await makeFile(source,'Base'),incoming=await makeFile({...source,workspaceId:id(413),deviceId:id(414)},'Incoming');
  await assert.rejects(reencode(base.file,r=>r.section==='workflow-run'?{...r,key:'workflow-run:0000000000000000002'}:r),/workflow.*mismatch/);
  await assert.rejects(reencode(base.file,r=>{
   if(r.section==='workflow-run')r.payload.changes[0].before='done';
   return r;
  }),/workflow/);
  const check=async (key,workspace,merged)=>{
   assert.deepEqual((await all(workspace.records('workflow'))).map(r=>r.payload.rules),[base.rules]);
   assert.deepEqual((await all(workspace.records('workflow-run'))).map(r=>r.payload),[base.journal]);
   await store.transact(generation(key),'readonly',async t=>{
    assert.deepEqual(JSON.parse(await t.get('runtime:workflow-config')).rules,base.rules);
    assert.deepEqual(await t.scan('runtime:workflow-run:'),[]);
   });
   if(merged)assert.deepEqual(Buffer.concat((await all(workspace.records('merge-frame'))).map(r=>Buffer.from(r.payload.base64,'base64'))),incoming.file);
   assert.equal(await workspace.nextPush(),null);
   assert.equal((await workspace.syncState()).pendingCount,0);
  };
  const key=await recovery.reserve();await recovery.restore(key,chunks(base.file));
  await check(key,await recovery.open(key),false);
  const slot=await manager.create(key),initial=await manager.open(slot);
  const merged=await manager.merge(slot,initial.slot.version,chunks(incoming.file),at);
  assert.equal(merged.report.outcome,'applied');
  await check(merged.slot.active,merged.workspace,true);
  const backup=await capture(recovery,merged.slot.active),again=await recovery.reserve();
  await recovery.restore(again,chunks(backup.file));
  await check(again,await recovery.open(again),true);
 }finally{store.destroy()}
});

test('R7-05 changed source lineage retains immutable conflict evidence and independent ignored audit',async()=>{
 const store=sqliteFixture();try{
  const p=await prepare(store),initial=await p.manager.open(p.slot);
  const applied=await p.manager.merge(p.slot,initial.slot.version,chunks(p.rich.file),at),existing=await store.transact(generation(applied.slot.active),'readonly',t=>t.scan('runtime:view:'));
  const changed=await reencode(p.rich.file,r=>(r.section==='confirmed'||r.section==='visible')&&r.kind==='task'?{...r,payload:{...r.payload,title:'Changed source title'}}:r);
  const conflict=await p.manager.merge(p.slot,applied.slot.version,chunks(changed),at);
  assert.equal(conflict.report.outcome,'conflict');assert.equal(conflict.report.reason,'source-lineage-already-present');assert.equal(conflict.report.status,'unresolved');assert.equal(conflict.report.entities,0);
  assert.deepEqual(await store.transact(generation(conflict.slot.active),'readonly',t=>t.scan('runtime:view:')),existing);
  const evidence=await all(conflict.workspace.records('merge-frame')),manifests=await all(conflict.workspace.records('merge-manifest'));
  const resolved=await p.manager.ignoreMergeConflict(p.slot,conflict.slot.version,conflict.report.fingerprint,id(150),'保留当前实体',at);
  const report=(await all(resolved.workspace.mergeReports())).find(r=>r.fingerprint===conflict.report.fingerprint);assert.equal(report.status,'ignored');assert.equal(report.evidenceSha256,conflict.report.evidenceSha256);
  assert.deepEqual(await all(resolved.workspace.records('merge-frame')),evidence);assert.deepEqual(await all(resolved.workspace.records('merge-manifest')),manifests);
  const audit=await all(resolved.workspace.records('merge-resolution'));assert.equal(audit.length,1);assert.equal(audit[0].payload.eventId,id(150));assert.equal(audit[0].payload.evidenceSha256,report.evidenceSha256);
  await verifyMerged(resolved.workspace,p);
  const backup=await capture(p.recovery,resolved.slot.active),restoredId=await p.recovery.reserve();await p.recovery.restore(restoredId,chunks(backup.file));
  const restored=await p.recovery.open(restoredId);assert.deepEqual(await all(restored.mergeReports()),await all(resolved.workspace.mergeReports()));assert.deepEqual(await all(restored.records('merge-resolution')),audit);
  const forged=await reencode(backup.file,r=>r.section==='merge-resolution'?{...r,payload:{...r.payload,evidenceSha256:'0'.repeat(64)}}:r);
  const stage=createBackupValidationStage(store,crypto.randomUUID());try{await assert.rejects(inspectFullBackup(chunks(forged),stage),/merge resolution evidence mismatch/)}finally{await stage.clear()}
  console.log('R705_MERGE_CONFLICT',JSON.stringify({conflicts:1,applied:1,ignored:1,existingRowsUnchanged:true,evidenceUnchanged:true,auditRoundtrip:true,semanticRejected:1,replay:0}));
 }finally{store.destroy()}
});
test('R7-05 merge fault matrix retains complete old or complete merged root',async()=>{
 for(const mode of ['merge-input','invalid-input','merge-validated','capacity','merge-candidate','before-switch','switch-transaction','after-switch']){
  const store=sqliteFixture();try{
   const p=await prepare(store),initial=await p.manager.open(p.slot);
   const lease={async tryRun(_id,work){return {acquired:true,value:await work()}}};
   const wrapped=mode==='capacity'?{transact(s,m,fn){return store.transact(s,m,t=>fn({...t,async put(k,v){if(s.startsWith('backup-restore-generation:')&&k.startsWith('runtime:view:'))throw new DOMException('injected quota','QuotaExceededError');return t.put(k,v)}}))}}:store;
   const manager=createIsolatedOverwrite(wrapped,lease),file=mode==='invalid-input'?p.rich.file.subarray(0,-7):p.rich.file;
   await assert.rejects(manager.merge(p.slot,initial.slot.version,chunks(file),at,{checkpoint(k){if(k===mode)throw Error('injected '+mode)}}));
   store.close();store.reopen();const restart=createIsolatedOverwrite(store,lease),visible=await restart.open(p.slot);
   if(mode==='after-switch'){assert.notEqual(visible.slot.active,p.key);await verifyMerged(visible.workspace,p)}
   else{assert.equal(visible.slot.active,p.key);for(const r of p.oldRows)assert.deepEqual(await visible.workspace.find(r.id),r)}
   const pending=visible.slot.pending;assert.ok(pending);const healed=await restart.openManaged(p.slot);assert.equal(healed.recovery.status,'recovered',JSON.stringify(healed.recovery));assert.equal(healed.recovery.outcome,mode==='after-switch'?'committed':'aborted');assert.equal((await restart.openManaged(p.slot)).recovery.status,'clean');
   assert.equal((await restart.open(p.slot)).slot.pending,null);
   assert.deepEqual(await store.transact('backup-overwrite-spool:'+pending,'readonly',t=>t.scan('')),[]);
   assert.deepEqual(await store.transact('backup-validation:'+pending,'readonly',t=>t.scan('')),[]);
   const old=await store.transact(generation(p.key),'readonly',t=>t.scan(''));
   assert.deepEqual(old.filter(([k])=>k!=='restore:freeze'),p.oldPhysical);
   assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),p.ordinary);
   assert.deepEqual(await store.transact(p.rich.scope,'readonly',t=>t.scan('')),p.richOrdinary);
   assert.deepEqual(await visible.workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await visible.workspace.nextPush(),null);
   console.log('R705_MERGE_FAULT',mode,JSON.stringify({visible:mode==='after-switch'?'merged':'old',sourceUnchanged:true,cleanup:true,reopen:true,indexes:12,replay:0}));
  }finally{store.destroy()}
 }
});

async function simpleBackup(workspace,device,rows,bundles){
 const out=[],header=backupHeader({workspaceId:workspace,deviceId:device,generation:'1'},crypto.randomUUID(),at,'full-local-v1');
 await exportBackup(header,async function*(s){
  if(s==='metadata')yield {key:'meta',kind:'metadata',payload:{format:5,cursor:'0',sequence:'0',viewVersion:'1',pendingCount:0}};
  if(s==='bundles'&&bundles)yield {key:'bundle-templates',kind:'bundles',payload:bundles};
  if(s==='confirmed'||s==='visible')for(const row of [...rows].sort((a,b)=>a.id.localeCompare(b.id)))yield {key:(s==='confirmed'?'confirmed:':'view:')+row.id,kind:row.kind,payload:row};
 },async b=>out.push(Buffer.from(b)),async()=>{});
 return Buffer.concat(out);
}
test('组合模板隔离合并保留基底定义和来件原文，二次备份不重放，失效标签拒绝恢复',async()=>{
 const store=sqliteFixture();
 try{
  const recovery=createIsolatedRecovery(store),manager=createIsolatedOverwrite(store);
  const tag=workspaceId=>({kind:'tag',workspaceId,id:id(720),revision:'1',name:'模板标签'});
  const node={key:id(721),title:'准备',notes:'',priority:2,durationMinutes:30,points:0,dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[id(720)]};
  const base={id:id(722),name:'原定义',nodes:[node,{...node,key:id(723),title:'检查',dependencies:[node.key]}]};
  const original=await simpleBackup(id(724),id(725),[tag(id(724))],[base]);
  const incoming=await simpleBackup(id(726),id(727),[tag(id(726))],[{...base,name:'同 ID 来件'}]);
  const invalid=await simpleBackup(id(728),id(729),[],[base]),failed=await recovery.reserve();
  await assert.rejects(recovery.restore(failed,chunks(invalid)),/backup reference bundles.*missing tag/);
  assert.equal(await recovery.open(failed),null);
  const key=await recovery.reserve();await recovery.restore(key,chunks(original));
  const slot=await manager.create(key),initial=await manager.open(slot);
  const merged=await manager.merge(slot,initial.slot.version,chunks(incoming),at);
  assert.equal(merged.report.outcome,'applied');
  const check=async(key,workspace)=>{
   assert.deepEqual((await all(workspace.records('bundles'))).map(r=>r.payload),[[base]]);
   assert.deepEqual(await store.transact(generation(key),'readonly',async t=>JSON.parse(await t.get('runtime:bundle-templates'))),[base]);
   assert.deepEqual(Buffer.concat((await all(workspace.records('merge-frame'))).map(r=>Buffer.from(r.payload.base64,'base64'))),incoming);
   assert.equal((await workspace.syncState()).pendingCount,0);assert.equal(await workspace.nextPush(),null);
  };
  await check(merged.slot.active,merged.workspace);
  const backup=await capture(recovery,merged.slot.active),again=await recovery.reserve();
  await recovery.restore(again,chunks(backup.file));await check(again,await recovery.open(again));
 }finally{store.destroy()}
});

test('R7-05 mapped ID collision quarantines complete source; unrelated same original ID remains separate',async()=>{
 const store=sqliteFixture();try{
  const recovery=createIsolatedRecovery(store),manager=createIsolatedOverwrite(store);
  const target=id(700),incoming=id(701),device=id(702),original=id(703),collisionId=mergeEntityId(target,incoming,original);
  const make=(space,rowId,title)=>({kind:'list',id:rowId,workspaceId:space,revision:'1',name:title,folderId:null});
  const key=await recovery.reserve();await recovery.restore(key,chunks(await simpleBackup(target,id(704),[make(target,collisionId,'Existing collision'),make(target,original,'Existing original')])));
  const slot=await manager.create(key),before=await manager.open(slot),existing=await before.workspace.find(collisionId),oldOriginal=await before.workspace.find(original);
  const conflict=await manager.merge(slot,before.slot.version,chunks(await simpleBackup(incoming,device,[make(incoming,original,'Incoming')])),at);
  assert.equal(conflict.report.reason,'mapped-identity-collision');assert.equal(conflict.report.against,'entity:'+collisionId);assert.equal(conflict.report.status,'unresolved');assert.equal(conflict.report.entities,0);
  assert.deepEqual(await conflict.workspace.find(collisionId),existing);assert.deepEqual(await conflict.workspace.find(original),oldOriginal);
  const other=id(705),separate=await manager.merge(slot,conflict.slot.version,chunks(await simpleBackup(other,id(706),[make(other,original,'Separate lineage')])),at);
  assert.equal(separate.report.outcome,'applied');assert.equal(separate.report.entities,1);
  assert.equal((await separate.workspace.find(mergeEntityId(target,other,original))).name,'Separate lineage');
  assert.deepEqual(await separate.workspace.find(original),oldOriginal);assert.deepEqual(await separate.workspace.find(collisionId),existing);
  assert.deepEqual(await separate.workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await separate.workspace.nextPush(),null);
  console.log('R705_MERGE_COLLISION',JSON.stringify({mappedCollision:'quarantined',originalIdCollision:'isolated',existing:2,imported:1,indexes:12,replay:0}));
 }finally{store.destroy()}
});

test('R7-05 incompatible running-focus business identity quarantines source without partial entities',async()=>{
 const store=sqliteFixture();try{
  const recovery=createIsolatedRecovery(store),manager=createIsolatedOverwrite(store),target=id(710),incoming=id(711);
  const focus=(space,device,n)=>({kind:'focus',id:id(n),workspaceId:space,revision:'1',taskId:null,ownerDeviceId:device,startedAt:at,endedAt:null,status:'running'});
  const targetRow=focus(target,id(712),713),incomingRow=focus(incoming,id(714),715),sourceList={kind:'list',id:id(716),workspaceId:incoming,revision:'1',name:'Must not partially import',folderId:null};
  const key=await recovery.reserve();await recovery.restore(key,chunks(await simpleBackup(target,id(712),[targetRow])));
  const slot=await manager.create(key),old=await manager.open(slot),before=await old.workspace.find(targetRow.id);
  const conflict=await manager.merge(slot,old.slot.version,chunks(await simpleBackup(incoming,id(714),[sourceList,incomingRow])),at);
  assert.equal(conflict.report.reason,'business-identity-collision');assert.equal(conflict.report.against,'business:focus:running');assert.equal(conflict.report.status,'unresolved');
  assert.equal(conflict.report.entities,0);assert.equal(conflict.workspace.root.visible,1);
  assert.deepEqual(await conflict.workspace.find(targetRow.id),before);
  assert.equal(await conflict.workspace.find(mergeEntityId(target,incoming,sourceList.id)),undefined);
  assert.equal(await conflict.workspace.find(mergeEntityId(target,incoming,incomingRow.id)),undefined);
  assert.deepEqual(await conflict.workspace.indexMaintenanceStatus(),Array(12).fill(true));
  console.log('R705_MERGE_BUSINESS',JSON.stringify({runningFocusConflict:true,quarantinedEntities:2,existingUnchanged:1,partialImported:0,indexes:12}));
 }finally{store.destroy()}
});

test('R7-06 optimized merge still rejects rehashed semantic damage and persisted spool corruption',async()=>{
 for(const mode of ['semantic','spool']){
  const store=sqliteFixture();try{
   const p=await prepare(store),initial=await p.manager.open(p.slot);
   const file=mode==='semantic'?await reencode(p.rich.file,r=>(r.section==='confirmed'||r.section==='visible')&&r.kind==='task'?{...r,payload:{...r.payload,listId:id(99999)}}:r):p.rich.file;
   let injected=false;
   const wrapped={transact(s,m,fn){return store.transact(s,m,t=>fn({...t,async put(k,v){
    if(mode==='spool'&&!injected&&s.startsWith('backup-overwrite-spool:')&&k==='incoming:000000000000'){
     injected=true;return t.put(k,JSON.stringify('AAAA'));
    }
    return t.put(k,v);
   }}))}};
   const manager=createIsolatedOverwrite(wrapped);
   await assert.rejects(manager.merge(p.slot,initial.slot.version,chunks(file),at));
   if(mode==='spool')assert.ok(injected);
   assert.equal((await manager.open(p.slot)).slot.active,p.key);
   await manager.recoverInterrupted(p.slot);
   const settled=await manager.open(p.slot);assert.equal(settled.slot.pending,null);
   for(const r of p.oldRows)assert.deepEqual(await settled.workspace.find(r.id),r);
   assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),p.ordinary);
   assert.deepEqual(await store.transact(p.rich.scope,'readonly',t=>t.scan('')),p.richOrdinary);
   assert.deepEqual(await settled.workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await settled.workspace.nextPush(),null);
  }finally{store.destroy()}
 }
});
