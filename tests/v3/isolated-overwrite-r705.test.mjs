import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../src/services/v3/isolated-overwrite.ts';
import {backupHeader,exportBackup} from '../../src/services/v3/backup-codec.ts';
import {createHash} from 'node:crypto';
import {canonical} from '../../src/core/v3/contracts.ts';
import {richSource} from './fixtures/rich-backup.mjs';
import {inspectFullBackup} from '../../src/services/v3/backup-export.ts';
import {createBackupValidationStage} from '../../src/services/v3/backup-validation.ts';
import {fullBackupSections} from '../../src/core/v3/backup-registry.ts';
import {seedDecision,id,scope,tasks,list,at} from './fixtures/conflict-decision.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const all=async it=>{const a=[];for await(const v of it)a.push(v);return a};
const chunks=async function*(b){for(let i=0;i<b.length;i+=7777)yield b.subarray(i,i+7777)};
const generation=k=>'backup-restore-generation:'+k;
const normalized=row=>row?{...row,workspaceId:'normalized'}:row;
async function capture(recovery,key){
 const token=crypto.randomUUID(),out=[];
 await recovery.pin(key,token);
 try{const result=await recovery.exportIsolated(key,token,crypto.randomUUID(),at,async b=>out.push(Buffer.from(b)));
 return {file:Buffer.concat(out),result};}finally{await recovery.release(key,token)}
}
async function decide(opened,op,n,choice={kind:'local'}){
 const d=await opened.decisions.detail(op);
 return opened.decisions.resolve({eventId:id(n),operationId:op,expectedView:d.viewVersion,choice,basis:'R705 synthetic',at});
}
async function model(opened,ids){
 return {entities:await Promise.all([list,...tasks].map(async r=>{
  const visible=await opened.find(r.id);assert.deepEqual(visible,await opened.findConfirmed(r.id));return normalized(visible)
 })),states:await Promise.all(ids.map(async i=>{const d=await opened.decisions.detail(i);return {id:i,status:d.status,audit:d.audit}})),
 indexes:await opened.indexMaintenanceStatus(),pending:(await opened.syncState()).pendingCount,nextPush:await opened.nextPush()};
}
async function prepare(store){
 const seeded=await seedDecision(store),recovery=createIsolatedRecovery(store);
 const incoming=await capture(recovery,seeded.key),old=await recovery.open(seeded.key);
 await decide(old,seeded.ids[0],100);await decide(old,seeded.ids[2],101);
 const expected=await model(old,seeded.ids),original=await store.transact(scope,'readonly',t=>t.scan(''));
 return {...seeded,recovery,incoming,old,expected,original};
}
test('R7-05 secondary backup restores original decisions byte-for-byte and permits new independent decision',async()=>{
 const store=sqliteFixture();try{
  const {key,ids,recovery,old,expected}=await prepare(store),snapshot=await capture(recovery,key);
  const frames=snapshot.file.toString().trimEnd().split('\n').map(JSON.parse),header=frames[0];
  assert.equal(header.profile,'isolated-local-v1');assert.equal(Object.keys(header.sections).length,29);
  const sourceRecords=frames.filter(r=>r.type==='record'&&r.section!=='isolated-decision');
  const audits=frames.filter(r=>r.type==='record'&&r.section==='isolated-decision');
  assert.equal(audits.length,2);assert.equal(snapshot.result.decisions,2);
  const newKey=await recovery.reserve(),root=await recovery.restore(newKey,chunks(snapshot.file)),restored=await recovery.open(newKey);
  assert.equal(root.sha256,snapshot.result.sha256);assert.equal(root.restoredVersion,'3');
  assert.deepEqual(await model(restored,ids),expected);
  assert.deepEqual(await store.transact(generation(newKey),'readonly',t=>t.scan('decision:')),await store.transact(generation(key),'readonly',t=>t.scan('decision:')));
  for(const section of fullBackupSections){
   const original=sourceRecords.filter(r=>r.section===section).map(({key,kind,payload})=>({key,kind,payload}));
   assert.deepEqual(await all(restored.records(section)),original);
  }
  const saved=await all(restored.records('isolated-decision'));assert.deepEqual(saved,audits.map(({key,kind,payload})=>({key,kind,payload})));
  assert.notEqual(restored.root.identity.deviceId,old.root.identity.deviceId);
  const audit=await decide(restored,ids[1],102,{kind:'merge',fields:{title:'local',notes:'remote',priority:'remote',lifecycle:'remote'}});
  assert.equal(audit.actorDeviceId,restored.root.identity.deviceId);
  const third=await capture(recovery,newKey),thirdKey=await recovery.reserve();await recovery.restore(thirdKey,chunks(third.file));assert.deepEqual(await model(await recovery.open(thirdKey),ids),await model(restored,ids));
  assert.deepEqual(await store.transact(generation(thirdKey),'readonly',t=>t.scan('decision:')),await store.transact(generation(newKey),'readonly',t=>t.scan('decision:')));
  // Semantic validation even when every file/section digest was recomputed.
  const records=frames.filter(r=>r.type==='record'),variants=[
   ['result',r=>r.section==='isolated-decision'?{...r,payload:{...r.payload,after:{...r.payload.after,title:'fabricated'}}}:r,/isolated decision result mismatch/],
   ['sequence',r=>r.section==='isolated-decision'&&r.payload.resultVersion==='2'?null:r,/isolated decision sequence mismatch/],
  ];
  for(const [name,change,pattern] of variants){
   const out=[],modified=records.map(change).filter(Boolean);
   await exportBackup(backupHeader(header.source,crypto.randomUUID(),at,'isolated-local-v1'),async function*(s){for(const r of modified.filter(r=>r.section===s)){const {key,kind,payload}=r;yield {key,kind,payload}}},async b=>out.push(Buffer.from(b)),async()=>{});
   const stage=createBackupValidationStage(store,crypto.randomUUID());
   try{await assert.rejects(inspectFullBackup(chunks(Buffer.concat(out)),stage),pattern,name)}finally{await stage.clear()}
  }
  console.log('R705_SECONDARY',JSON.stringify({profile:header.profile,records:root.records,audits:2,thirdAudits:3,states:6,entities:7,indexes:12,semanticRejected:2,replay:0}));
 }finally{store.destroy()}
});
test('R7-05 overwrite and rollback publish only verified independent snapshots, retain original and reject stale handles',async()=>{
 const store=sqliteFixture();try{
  const {key,ids,recovery,incoming,old,expected,original}=await prepare(store),manager=createIsolatedOverwrite(store),slot=await manager.create(key);
  const first=await manager.open(slot);assert.equal(first.slot.active,key);
  const switched=await manager.overwrite(slot,first.slot.version,chunks(incoming.file),at);
  assert.notEqual(switched.slot.active,key);assert.equal(switched.slot.protections.length,1);assert.equal(switched.workspace.root.sha256,incoming.result.sha256);
  const p=switched.slot.protections[0],protectedWorkspace=await recovery.open(p.generation);
  assert.equal(protectedWorkspace.root.sha256,p.sha256);assert.deepEqual(await model(protectedWorkspace,ids),expected);
  assert.equal((await switched.workspace.find(tasks[0].id)).title,'远端标题 1');
  assert.deepEqual(await switched.workspace.indexMaintenanceStatus(),Array(12).fill(true));
  await assert.rejects(decide(old,ids[1],120),/protected/);await assert.rejects(decide(protectedWorkspace,ids[1],121),/protected/);
  await assert.rejects(manager.create(p.generation),/protected/);
  const rolled=await manager.rollback(slot,switched.slot.version,p.generation,at);
  assert.notEqual(rolled.slot.active,p.generation);assert.notEqual(rolled.slot.active,switched.slot.active);assert.deepEqual(await model(rolled.workspace,ids),expected);
  assert.equal(rolled.slot.protections.length,1);assert.deepEqual(rolled.slot.protections[0],p);
  assert.deepEqual(await model(await recovery.open(p.generation),ids),expected);
  assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),original);
  await assert.rejects(manager.overwrite(slot,first.slot.version,chunks(incoming.file),at),/slot version changed/);
  await decide(rolled.workspace,ids[1],122);
  assert.deepEqual(await model(await recovery.open(p.generation),ids),expected);
  store.close();store.reopen();const reopened=await createIsolatedOverwrite(store).open(slot);
  assert.equal(reopened.slot.active,rolled.slot.active);assert.equal((await reopened.workspace.decisions.detail(ids[1])).status,'adopted-local');assert.equal(await reopened.workspace.nextPush(),null);
  console.log('R705_SWITCH',JSON.stringify({entities:7,sourceRecords:switched.workspace.root.records,protectedRecords:p.records,states:6,indexes:12,replay:0,rollback:true,protectedImmutable:true,staleRejected:true,reopen:true}));
 }finally{store.destroy()}
});
test('R7-05 protection/candidate failure and root switch crash matrix',async()=>{
 for(const mode of ['protection-write','protection-corrupt','candidate-invalid','before-switch','switch-transaction','after-switch']){
  const store=sqliteFixture();try{
   const {key,ids,recovery,incoming,expected,original}=await prepare(store);
   const wrapped=mode==='protection-corrupt'?{transact(s,m,fn){return store.transact(s,m,t=>fn({...t,async put(k,v){if(s.startsWith('backup-overwrite-spool:')&&k==='frame:000000000000')return t.put(k,JSON.stringify('AAAA'));return t.put(k,v)}}))}}:store;
   const manager=createIsolatedOverwrite(wrapped),slot=await manager.create(key),initial=await manager.open(slot);
   const file=mode==='candidate-invalid'?incoming.file.subarray(0,-7):incoming.file;
   await assert.rejects(manager.overwrite(slot,initial.slot.version,chunks(file),at,{checkpoint(p){if(p===mode)throw Error('injected '+mode)}}));
   store.close();store.reopen();const restarted=createIsolatedOverwrite(store),visible=await restarted.open(slot);
   if(mode==='after-switch'){
    assert.notEqual(visible.slot.active,key);assert.equal(visible.slot.protections.length,1);assert.equal(visible.workspace.root.sha256,incoming.result.sha256);
   }else{assert.equal(visible.slot.active,key);assert.deepEqual(await model(visible.workspace,ids),expected);assert.equal(visible.slot.protections.length,0)}
   assert.deepEqual(await visible.workspace.indexMaintenanceStatus(),Array(12).fill(true));
   const job=visible.slot.pending;assert.ok(job);
   await restarted.recoverInterrupted(slot);await restarted.recoverInterrupted(slot);
   const settled=await restarted.open(slot);assert.equal(settled.slot.pending,null);assert.equal(settled.slot.active,visible.slot.active);
   assert.deepEqual(await store.transact('backup-overwrite-spool:'+job,'readonly',t=>t.scan('')),[]);
   const history=(await restarted.history(slot)).attempts;assert.equal(history.length,1);assert.equal(history[0].phase,mode==='after-switch'?'done':'aborted');
   await decide(settled.workspace,ids[1],130);
   assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),original);assert.equal(await settled.workspace.nextPush(),null);
   console.log('R705_FAULT',mode,JSON.stringify({visible:mode==='after-switch'?'new':'old',ready:12,reopen:true,recovered:true,spoolClean:true,replay:0}));
  }finally{store.destroy()}
 }
});
test('R7-05 rollback crash before/within/after switch and protection retention cap',async()=>{
 const store=sqliteFixture();try{
  const {key,ids,recovery,incoming,expected}=await prepare(store),manager=createIsolatedOverwrite(store),slot=await manager.create(key);
  let active=await manager.open(slot);active=await manager.overwrite(slot,active.slot.version,chunks(incoming.file),at);
  const p=active.slot.protections[0],before=active.slot.active;
  for(const mode of ['before-switch','rollback-transaction','rollback-after']){
   active=await createIsolatedOverwrite(store).open(slot);
   await assert.rejects(createIsolatedOverwrite(store).rollback(slot,active.slot.version,p.generation,at,{checkpoint(k){if(k===mode)throw Error('injected '+mode)}}),/injected/);
   store.close();store.reopen();const reopened=createIsolatedOverwrite(store),visible=await reopened.open(slot);
   if(mode==='rollback-after'){assert.notEqual(visible.slot.active,before);assert.deepEqual(await model(visible.workspace,ids),expected)}
   else assert.equal(visible.slot.active,before);
   await reopened.recoverInterrupted(slot);assert.equal((await reopened.open(slot)).slot.pending,null);
   assert.deepEqual(await model(await recovery.open(p.generation),ids),expected);
   assert.deepEqual(await visible.workspace.indexMaintenanceStatus(),Array(12).fill(true));
   console.log('R705_ROLLBACK_FAULT',mode,JSON.stringify({visible:mode==='rollback-after'?'snapshot':'new',ready:12,protectedUnchanged:true,reopen:true}));
  }
  for(let n=0;n<2;n++){active=await manager.open(slot);await manager.overwrite(slot,active.slot.version,chunks(incoming.file),at)}
  active=await manager.open(slot);assert.equal(active.slot.protections.length,3);await assert.rejects(manager.overwrite(slot,active.slot.version,chunks(incoming.file),at),/retention limit/);
  assert.deepEqual((await manager.open(slot)).slot,active.slot);
  for(const p of active.slot.protections)assert.ok(await recovery.open(p.generation));
  console.log('R705_RETENTION',JSON.stringify({retained:3,fourthRejected:true,automaticDeletion:0}));
 }finally{store.destroy()}
});


test('R7-05 rich 25-kind overwrite and protected rollback verify all records, attachment, settings and goal',async()=>{
 const store=sqliteFixture();try{
  const {key,recovery,incoming}=await prepare(store),rich=await richSource(store),manager=createIsolatedOverwrite(store),slot=await manager.create(key),initial=await manager.open(slot);
  let current=await manager.overwrite(slot,initial.slot.version,chunks(rich.file),at);
  const sourceRecords=rich.file.toString().trimEnd().split('\n').map(JSON.parse).filter(r=>r.type==='record');
  async function verify(workspace){
   for(const section of fullBackupSections){
    const expected=sourceRecords.filter(r=>r.section===section).map(({key,kind,payload})=>({key,kind,payload}));
    assert.deepEqual(await all(workspace.records(section)),expected);
   }
   for(const r of sourceRecords.filter(r=>r.section==='visible')){
    const actual=await workspace.find(r.payload.id),expected={...r.payload,workspaceId:workspace.root.identity.workspaceId};
    assert.deepEqual(actual,expected);assert.deepEqual(await workspace.findConfirmed(r.payload.id),expected);
   }
   const content=Buffer.concat((await all(workspace.attachment(rich.attachment.id))).map(Buffer.from));
   assert.equal(createHash('sha256').update(content).digest('hex'),rich.attachment.sha256);
   assert.equal(await workspace.preference('theme'),'dark');
   assert.deepEqual((await all(workspace.records('goals')))[0].payload,[rich.goal]);
   assert.deepEqual(await workspace.indexMaintenanceStatus(),Array(12).fill(true));
   assert.equal(await workspace.nextPush(),null);assert.equal((await workspace.syncState()).pendingCount,0);
  }
  await verify(current.workspace);
  const richOriginal=await store.transact(rich.scope,'readonly',t=>t.scan(''));
  current=await manager.overwrite(slot,current.slot.version,chunks(incoming.file),at);
  const protection=current.slot.protections[1];await verify(await recovery.open(protection.generation));
  current=await manager.rollback(slot,current.slot.version,protection.generation,at);await verify(current.workspace);
  assert.deepEqual(await store.transact(rich.scope,'readonly',t=>t.scan('')),richOriginal);
  console.log('R705_RICH',JSON.stringify({kinds:new Set(rich.rows.map(r=>r.kind)).size,entities:rich.rows.length,sourceRecords:sourceRecords.length,passes:3,attachments:1,goals:1,settings:2,indexes:12,replay:0}));
 }finally{store.destroy()}
});

test('R7-06 explicit protection deletion, retention cap, rollback exclusion and stale handles',async()=>{
 const store=sqliteFixture();try{
  const {key,ids,recovery,incoming,original}=await prepare(store),manager=createIsolatedOverwrite(store),slot=await manager.create(key);
  let current=await manager.open(slot);
  for(let i=0;i<3;i++)current=await manager.overwrite(slot,current.slot.version,chunks(incoming.file),at);
  const before=current.slot, p=before.protections[0],old=await recovery.open(p.generation);
  const activeBefore=await store.transact(generation(before.active),'readonly',t=>t.scan(''));
  const otherBefore=await Promise.all(before.protections.slice(1).map(x=>store.transact(generation(x.generation),'readonly',t=>t.scan(''))));
  const listing=await manager.listProtections(slot);assert.equal(listing.protections.length,3);assert.equal(listing.protections[0].sha256,p.sha256);assert.equal('token' in listing.protections[0],false);
  await assert.rejects(manager.deleteProtection(slot,before.version,p.generation,'wrong'),/confirmation/);
  await assert.rejects(manager.deleteProtection(slot,before.version,before.active,p.sha256),/confirmation/);
  await assert.rejects(manager.deleteProtection(slot,'1',p.generation,p.sha256),/fence/);
  await assert.rejects(manager.overwrite(slot,before.version,chunks(incoming.file),at),/retention limit/);
  assert.deepEqual((await manager.open(slot)).slot,before);
  for(const x of before.protections)assert.ok(await recovery.open(x.generation));
  const [deleted,rollback]=await Promise.allSettled([manager.deleteProtection(slot,before.version,p.generation,p.sha256),manager.rollback(slot,before.version,p.generation,at)]);
  assert.equal(deleted.status,'fulfilled');assert.equal(rollback.status,'rejected');
  current=deleted.value;assert.equal(current.slot.active,before.active);assert.equal(current.slot.protections.length,2);
  assert.deepEqual(await store.transact(generation(p.generation),'readonly',t=>t.scan('')),[['restore:state',canonical({state:'aborted',id:p.generation})]]);
  assert.equal(await recovery.open(p.generation),null);
  await assert.rejects(old.find(tasks[0].id),/fence/);
  await assert.rejects(old.decisions.resolve({eventId:id(999),operationId:ids[1],expectedView:p.viewVersion,choice:{kind:'local'},basis:'late writer',at}),/fence/);
  await assert.rejects(manager.rollback(slot,current.slot.version,p.generation,at),/unknown protection/);
  assert.deepEqual(await store.transact(generation(before.active),'readonly',t=>t.scan('')),activeBefore);
  assert.deepEqual(await Promise.all(before.protections.slice(1).map(x=>store.transact(generation(x.generation),'readonly',t=>t.scan('')))),otherBefore);
  assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),original);
  const history=(await manager.history(slot)).attempts.filter(a=>a.kind==='delete-protection');assert.equal(history.length,1);assert.equal(history[0].phase,'done');assert.deepEqual(history[0].protection,p);
  // Reverse ordering: rollback wins the slot CAS, deletion must not touch its source.
  const q=current.slot.protections[0],v=current.slot.version;
  const [rolled,denied]=await Promise.allSettled([manager.rollback(slot,v,q.generation,at),manager.deleteProtection(slot,v,q.generation,q.sha256)]);
  assert.equal(rolled.status,'fulfilled');assert.equal(denied.status,'rejected');assert.ok(await recovery.open(q.generation));
  current=await manager.overwrite(slot,rolled.value.slot.version,chunks(incoming.file),at);
  assert.equal(current.slot.protections.length,3);assert.deepEqual(await current.workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await current.workspace.nextPush(),null);
  console.log('R706_DELETE',JSON.stringify({confirmationRejected:3,automaticDeletion:0,cap:3,deleteWins:1,rollbackWins:1,lateReadWriteRejected:2,remaining:1,otherSnapshotsUnchanged:2,activeUnchanged:true,overwriteAfterDelete:true}));
 }finally{store.destroy()}
});

test('R7-06 deletion journal resumes at every durable boundary, concurrent recovery idempotent',async()=>{
 for(const mode of ['journal','marker','catalog','batch','tombstone','final']){
  const store=sqliteFixture();try{
   const {key,recovery,incoming,original}=await prepare(store),manager=createIsolatedOverwrite(store,lease),slot=await manager.create(key),initial=await manager.open(slot);
   const current=await manager.overwrite(slot,initial.slot.version,chunks(incoming.file),at),p=current.slot.protections[0];
   const active=await store.transact(generation(current.slot.active),'readonly',t=>t.scan(''));
   let armed=true;
   const wrapped={async transact(s,m,fn){
    let hit=false;
    const value=await store.transact(s,m,t=>fn({...t,async put(k,v){
     await t.put(k,v);const x=JSON.parse(v);
     if(mode==='journal'&&s==='backup-overwrite-catalog:v1'&&x.kind==='delete-protection'&&x.phase==='building')hit=true;
     if(mode==='marker'&&s===generation(p.generation)&&k==='restore:state'&&x.state==='cleaning')hit=true;
     if(mode==='catalog'&&s==='backup-restore-catalog:v1'&&k==='entry:'+p.generation&&x.state==='cleaning')hit=true;
     if(mode==='tombstone'&&s===generation(p.generation)&&k==='restore:state'&&x.state==='aborted')hit=true;
     if(mode==='final'&&s==='backup-overwrite-catalog:v1'&&x.kind==='delete-protection'&&x.phase==='done')hit=true;
    },async remove(k){await t.remove(k);if(mode==='batch'&&s===generation(p.generation))hit=true}}));
    if(hit&&armed){armed=false;throw Error('injected crash '+mode)}return value;
   }};
   await assert.rejects(createIsolatedOverwrite(wrapped,lease).deleteProtection(slot,current.slot.version,p.generation,p.sha256),/injected crash/);assert.equal(armed,false);
   store.close();store.reopen();
   const restarted=createIsolatedOverwrite(store,lease),visible=await restarted.open(slot);assert.equal(visible.slot.active,current.slot.active);
   if(mode!=='final'){assert.ok(visible.slot.pending);await assert.rejects(restarted.rollback(slot,visible.slot.version,p.generation,at),/recover interrupted/)}
   const healed=await restarted.openManaged(slot);assert.equal(healed.recovery.status,mode==='final'?'clean':'recovered');if(mode!=='final')assert.equal(healed.recovery.outcome,'deleted');
   const settled=await restarted.open(slot);assert.equal(settled.slot.pending,null);assert.equal(settled.slot.protections.length,0);assert.equal(settled.slot.active,current.slot.active);
   assert.equal(BigInt(settled.slot.version),BigInt(current.slot.version)+1n);
   assert.equal(await recovery.open(p.generation),null);
   assert.deepEqual(await store.transact(generation(p.generation),'readonly',t=>t.scan('')),[['restore:state',canonical({state:'aborted',id:p.generation})]]);
   assert.deepEqual(await store.transact(generation(current.slot.active),'readonly',t=>t.scan('')),active);
   assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),original);
   assert.equal((await restarted.history(slot)).attempts.filter(a=>a.kind==='delete-protection'&&a.phase==='done').length,1);
   console.log('R706_DELETE_CRASH',mode,JSON.stringify({reopen:true,concurrentRecovery:true,tombstone:1,activeUnchanged:true,sourceUnchanged:true}));
  }finally{store.destroy()}
 }
});

const lease={async tryRun(_id,work){return {acquired:true,value:await work()}}};
test('R706 auto heal overwrite and rollback checkpoint matrix',async()=>{
 for(const [kind,modes] of [['overwrite',['protection-write','protection-verified','candidate-verified','before-switch','switch-transaction','after-switch']],['rollback',['before-switch','rollback-transaction','rollback-after']]]){
  for(const mode of modes){
   const store=sqliteFixture();try{
    const p=await prepare(store),m=createIsolatedOverwrite(store,lease),slot=await m.create(p.key);
    let initial=await m.open(slot);
    if(kind==='rollback')initial=await m.overwrite(slot,initial.slot.version,chunks(p.incoming.file),at);
    const old=await model(initial.workspace,p.ids),opts={checkpoint(k){if(k===mode)throw Error('injected '+mode)}};
    await assert.rejects(kind==='overwrite'?m.overwrite(slot,initial.slot.version,chunks(p.incoming.file),at,opts):m.rollback(slot,initial.slot.version,initial.slot.protections[0].generation,at,opts),/injected/);
    store.close();store.reopen();
    const restarted=createIsolatedOverwrite(store,lease),visible=await restarted.open(slot),job=visible.slot.pending;
    assert.ok(job);const committed=mode==='after-switch'||mode==='rollback-after';
    const result=await restarted.openManaged(slot);
    assert.deepEqual(result.recovery,{status:'recovered',outcome:committed?'committed':'aborted',reason:null});
    assert.equal(result.slot.pending,null);assert.equal(result.slot.active,visible.slot.active);
    assert.equal(result.slot.active===initial.slot.active,!committed);
    if(!committed)assert.deepEqual(await model(result.workspace,p.ids),old);
    else if(kind==='rollback')assert.deepEqual(await model(result.workspace,p.ids),p.expected);
    else assert.equal(result.workspace.root.sha256,p.incoming.result.sha256);
    assert.deepEqual(await result.workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await result.workspace.nextPush(),null);
    assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),p.original);
    assert.deepEqual(await store.transact('backup-overwrite-spool:'+job,'readonly',t=>t.scan('')),[]);
    assert.equal((await restarted.openManaged(slot)).recovery.status,'clean');
    await decide(result.workspace,p.ids[1],130);
    console.log('R706_AUTO',kind,mode,JSON.stringify({outcome:result.recovery.outcome,sourceUnchanged:true,indexes:12,replay:0,writeResumed:true}));
   }finally{store.destroy()}
  }
 }
});
test('R706 ambiguous journals fail closed without mutating durable evidence',async()=>{
 for(const mode of ['missing-log','wrong-root','wrong-version','foreign-token','legacy','foreign-candidate','wrong-owner','missing-lock']){
  const store=sqliteFixture();try{
   const p=await prepare(store),m=createIsolatedOverwrite(store,lease),slot=await m.create(p.key),first=await m.open(slot);
   await assert.rejects(m.overwrite(slot,first.slot.version,chunks(p.incoming.file),at,{checkpoint(k){if(k==='candidate-verified')throw Error('injected')}}),/injected/);
   const before=await m.open(slot),job=before.slot.pending,cat='backup-overwrite-catalog:v1';
   let foreign;
   await store.transact(cat,'readwrite',async t=>{
    const a=JSON.parse(await t.get('attempt:'+job)),s=JSON.parse(await t.get('slot:'+slot));
    if(mode==='missing-log')await t.remove('attempt:'+job);
    if(mode==='wrong-root'){a.old=a.candidate;await t.put('attempt:'+job,canonical(a))}
    if(mode==='wrong-version'){s.version='999';await t.put('slot:'+slot,canonical(s))}
    if(mode==='legacy'){delete a.leaseProtocol;await t.put('attempt:'+job,canonical(a))}
    if(mode==='wrong-owner')await t.put('owner:'+s.active,canonical(crypto.randomUUID()));
    if(mode==='foreign-candidate'){a.candidate=crypto.randomUUID();await t.put('attempt:'+job,canonical(a));foreign=a.candidate}
   });
   if(foreign)await store.transact(generation(foreign),'readwrite',t=>t.put('runtime:meta','{}'));
   if(mode==='foreign-token')await store.transact(generation(p.key),'readwrite',t=>t.put('restore:freeze',canonical(crypto.randomUUID())));
   const image=async()=>[await store.transact(cat,'readonly',t=>t.scan('')),await store.transact(generation(p.key),'readonly',t=>t.scan(''))],snapshot=await image();
   const restarted=createIsolatedOverwrite(store,mode==='missing-lock'?undefined:lease),result=await restarted.openManaged(slot);
   assert.equal(result.recovery.status,'blocked',mode);assert.ok(result.recovery.reason);assert.equal(result.workspace,null);
   await assert.rejects(decide(before.workspace,p.ids[1],131),/fence|journal|owner|recover|generation|candidate/);
   assert.deepEqual(await image(),snapshot);
   console.log('R706_BLOCK',mode,result.recovery.reason);
  }finally{store.destroy()}
 }
});
