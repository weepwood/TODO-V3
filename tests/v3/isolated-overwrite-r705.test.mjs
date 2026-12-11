import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../src/services/v3/isolated-overwrite.ts';
import {backupHeader,exportBackup} from '../../src/services/v3/backup-codec.ts';
import {createHash} from 'node:crypto';
import {canonical} from '../../src/core/v3/contracts.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {exportLocalBackup,backupPreferences,inspectFullBackup} from '../../src/services/v3/backup-export.ts';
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

async function richSource(store){
const id=n=>'44000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const source={workspaceId:id(1),deviceId:id(2),generation:'1'},w=source.workspaceId,scope=canonical([w,source.deviceId,'1']);
const base=(kind,n)=>({kind,id:id(n),workspaceId:w,revision:'3'});
const list={...base('list',10),name:'List',folderId:id(11)},tag={...base('tag',12),name:'Tag'};
const task={...base('task',14),listId:list.id,sectionId:id(13),parentId:null,tagIds:[tag.id],dependsOn:[],sortKey:'1000000000000000',start:{kind:'date',date:'2026-12-06'},deadline:null,durationMinutes:90,points:0,occurrence:null,title:'任务 🌲',notes:'Line 1\nLine 2',priority:3,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const attachment={...base('attachment',24),taskId:task.id,name:'proof.txt',size:5,sha256:createHash('sha256').update('proof').digest('hex'),archived:false};
const rows=[list,{...base('folder',11),name:'Folder'},tag,{...base('section',13),listId:list.id,name:'Section'},task,
 {...base('checklist',15),taskId:task.id,text:'Check',done:true,sortKey:'1000000000000000'},
 {...base('reminder',16),taskId:task.id,when:{kind:'floating',dateTime:'2026-12-06T09:00'},enabled:true},
 {...base('habit',17),name:'Read',mode:'quantity',target:30,unit:'minutes',archived:false},
 {...base('checkin',18),habitId:id(17),day:'2026-12-05',amount:20},
 {...base('focus',19),taskId:task.id,ownerDeviceId:source.deviceId,startedAt:at,endedAt:'2026-12-05T00:10:00.000Z',status:'finished'},
 {...base('series',20),listId:list.id,title:'Repeat',notes:'',priority:0,frequency:'daily',interval:1,startsOn:'2026-12-05',endsOn:null,archived:false},
 {...base('reward',21),name:'Reward',cost:1,archived:false},
 {...base('redemption',22),rewardId:id(21),name:'Reward',cost:1,createdAt:at,refundedAt:at},
 {...base('field',23),listId:list.id,name:'Field',fieldType:'text',options:[],archived:false},attachment,
 {...base('field-value',25),taskId:task.id,fieldId:id(23),value:'Value'},
 {...base('template',26),name:'Template',listId:list.id,title:'Template task',notes:'',priority:1,durationMinutes:45,points:0,archived:false},
 {...base('calendar',27),title:'Event',start:{kind:'date',date:'2026-12-06'},end:{kind:'date',date:'2026-12-07'},archived:false},
 {...base('smart-list',28),name:'Smart',filter:{view:'all',text:'',priority:null,listId:list.id,tagId:tag.id},archived:false},
 ...['task-tombstone','checklist-tombstone','reminder-tombstone','field-value-tombstone','attachment-tombstone','section-tombstone'].map((k,i)=>base(k,30+i))];
const goal={id:id(40),period:'2026-12',title:'Goal',listIds:[list.id],taskIds:[task.id],completed:2,focusMinutes:90};
const lease={run:work=>work(async()=>{})}; // isolated fixture: no other writers
const external={preferences:()=>backupPreferences(k=>k==='theme'?'dark':k==='todo-v3-focus-cycle-v1'?'{"focusMinutes":25}':null),attachmentMetadata:async function*(){yield {key:attachment.id,kind:'attachment',payload:attachment}}};
async function sourceFile(store){
 const repo=createV3Repository(store,source);
 await repo.bootstrap({workspaceId:w,cursor:'7',rows});
 await repo.saveProjectGoal(goal.id,goal,await repo.catalogVersion());
 await repo.saveWorkflow([],await repo.catalogVersion());
 const op=await repo.execute(id(50),{type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'Rejected intent'}},at);
 await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'conflict',cursor:'7',reason:'revision-conflict',entityRevision:null});
 await repo.discardRejected();
 await repo.execute(id(51),{type:'task.edit',id:task.id,baseRevision:'3',patch:{notes:'Pending notes'}},at);
 const output=[],stage=createBackupValidationStage(store,id(99));
 const info=await exportLocalBackup(store,source,lease,external,id(91),at,async b=>output.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>new Blob(['proof'])});
 await stage.clear();
 return {file:Buffer.concat(output),info};
}

 return {...await sourceFile(store),rows,attachment,goal,scope};
}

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
