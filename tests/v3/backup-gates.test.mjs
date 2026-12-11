import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonical} from '../../src/core/v3/contracts.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {backupHeader,exportBackup} from '../../src/services/v3/backup-codec.ts';
import {exportLocalBackup,inspectFullBackup} from '../../src/services/v3/backup-export.ts';
import {createBackupValidationStage,attachmentChunks} from '../../src/services/v3/backup-validation.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const id=n=>'47000000-0000-4000-8000-'+String(n).padStart(12,'0'),w=id(1),source={workspaceId:w,deviceId:id(2),generation:'1'},at='2026-12-05T00:00:00.000Z',scope=canonical([w,source.deviceId,'1']);
const base=(kind,n)=>({kind,id:id(n),workspaceId:w,revision:'1'});
const list={...base('list',10),name:'List',folderId:null},tag={...base('tag',11),name:'Tag'};
const task={...base('task',12),listId:list.id,sectionId:null,parentId:null,tagIds:[tag.id],dependsOn:[],sortKey:'1000000000000000',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task',notes:'Note',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const habit={...base('habit',13),name:'Read',mode:'quantity',target:30,unit:'minutes',archived:false};
const checkin={...base('checkin',14),habitId:habit.id,day:'2026-12-05',amount:20};
const focus={...base('focus',15),taskId:task.id,ownerDeviceId:source.deviceId,startedAt:at,endedAt:'2026-12-05T00:10:00.000Z',status:'finished'};
const bytes=Buffer.from(Uint8Array.from({length:700001},(_,i)=>i%251)),blob=new Blob([bytes]);
const attachment={...base('attachment',16),taskId:task.id,name:'proof.bin',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),archived:true};
const goal={id:id(20),period:'2026-12',title:'Goal',listIds:[list.id],taskIds:[task.id],completed:1,focusMinutes:30};
const empty=async function*(){},lease={run:work=>work(async()=>{})},external={preferences:empty,attachmentMetadata:empty};
const chunks=async function*(b){for(let i=0;i<b.length;i+=65536)yield b.subarray(i,i+65536)};
test('R7-04 full logical repository + archived binary + rejected/pending evidence verifies round trip',async()=>{
 const store=sqliteFixture();try{
  const repo=createV3Repository(store,source);await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,tag,task,habit,checkin,focus,attachment]});
  await repo.saveProjectGoal(goal.id,goal,await repo.catalogVersion());
  const op=await repo.execute(id(30),{type:'task.edit',id:task.id,baseRevision:'1',patch:{title:'Rejected'}},at);
  await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'conflict',cursor:'0',reason:'revision-conflict',entityRevision:null});await repo.discardRejected();
  await repo.execute(id(31),{type:'task.edit',id:task.id,baseRevision:'1',patch:{notes:'Pending'}},at);
  const out=[],stage=createBackupValidationStage(store,id(90));
  const info=await exportLocalBackup(store,source,lease,external,id(91),at,async b=>out.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>blob});
  const output=Buffer.concat(out),result=await inspectFullBackup(chunks(output),createBackupValidationStage(store,id(92)));
  assert.equal(result.count,info.count);assert.equal(result.header.capture.writes,'excluded-by-exclusive-lease');
  assert.equal(info.sections.find(s=>s.section==='conflict').count,1);assert.equal(info.sections.find(s=>s.section==='pending').count,1);assert.equal(info.sections.find(s=>s.section==='prediction').count,2);
  const binary=out.map(b=>JSON.parse(b.toString())).filter(r=>r.section==='attachment-binary'&&r.type==='record');assert.equal(binary.length,3);assert.deepEqual(Buffer.concat(binary.map(r=>Buffer.from(r.payload.base64,'base64'))),bytes);
  for(const [i,bad] of [undefined,new Blob([new Uint8Array(bytes.length)])].entries()){
   const partial=[];await assert.rejects(exportLocalBackup(store,source,lease,external,id(93+i),at,async b=>partial.push(Buffer.from(b)),undefined,{stage:createBackupValidationStage(store,id(95+i)),readAttachment:async()=>bad}),i===0?/missing attachment/:/attachment content checksum/);
   assert.ok(!partial.some(b=>JSON.parse(b.toString()).type==='footer'));
  }
  console.log('R704_FULL',JSON.stringify({records:result.count,bytes:output.length,attachmentChunks:binary.length,conflicts:1,pending:1,predictions:2,attachmentRejected:2}));
 }finally{store.destroy()}
});
test('R7-04 rehashed invalid full archives reject broken entity, goal, evidence and attachment references',async()=>{
 const store=sqliteFixture();try{
  const cases=[
   ['missing list',r=>r.id===list.id?null:r,/missing .*000000000010/],
   ['missing tag',r=>r.id===tag.id?null:r,/missing .*000000000011/],
   ['missing habit',r=>r.id===habit.id?null:r,/missing .*000000000013/],
   ['missing focus task',r=>r.kind==='focus'?{...r,taskId:id(999)}:r,/missing .*000000000999/],
   ['cycle',r=>r.kind==='task'?{...r,dependsOn:[r.id]}:r,/cycle|invalid task/],
   ['goal',r=>r,/goals.*missing/],
   ['evidence',r=>r,/missing or mismatched prediction/],
   ['binary',r=>r,/missing or corrupt attachment content/],
   ['image divergence',r=>r,/unexplained difference/],
   ['command reference',r=>r,/command reference unavailable/],
   ['preference reference',r=>r,/pinned task unavailable/],
  ];
  for(const [i,[name,change,expected]] of cases.entries()){
   const rows=[list,tag,task,habit,checkin,focus,attachment].map(change).filter(Boolean);
   const op={protocolVersion:1,workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:id(50),predecessor:null,command:{type:'task.edit',id:name==='command reference'?id(999):task.id,baseRevision:'1',patch:{title:'Lost'}}};
   const records=async function*(s){
    if(s==='confirmed'||s==='visible')for(const r of rows){const payload=name==='image divergence'&&s==='visible'&&r.kind==='task'?{...r,title:'Fabricated'}:r;yield {key:(s==='confirmed'?'confirmed:':'view:')+r.id,kind:r.kind,payload}}
    if(s==='metadata')yield {key:'meta',kind:'metadata',payload:{format:5,cursor:'0',sequence:'0',viewVersion:'1',pendingCount:0}};
    if(s==='goals')yield {key:'project-goals',kind:'goals',payload:[name==='goal'?{...goal,taskIds:[id(999)]}:goal]};
    if(s==='identity'&&(name==='evidence'||name==='command reference'))yield {key:'identity:'+op.operationId,kind:'identity',payload:true};
    if(s==='conflict'&&(name==='evidence'||name==='command reference'))yield {key:'conflict:'+op.operationId,kind:'conflict',payload:{operation:op,at,receipt:null,blocked:'conflict',beforeEdit:null,predicted:[{id:task.id,kind:'task',revision:'2'}]}};
    if(s==='preferences'&&name==='preference reference')yield {key:'todo-v3-task-pins-v1',kind:'preference',payload:JSON.stringify([id(999)])};
    if(s==='attachment-metadata')yield {key:attachment.id,kind:'attachment',payload:attachment};
    if(s==='attachment-binary'&&name!=='binary')yield* attachmentChunks(attachment,blob);
   };
   const out=[];await exportBackup(backupHeader(source,id(100+i),at,'full-local-v1'),records,async b=>out.push(Buffer.from(b)),async()=>{});
   // Encoder recomputes all frame/section/global hashes, so this tests
   // semantic rejection independently from corruption checks.
   await assert.rejects(inspectFullBackup(chunks(Buffer.concat(out)),createBackupValidationStage(store,id(200+i))),expected,name);
  }
  console.log('R704_RELATIONS_REJECT',cases.length);
 }finally{store.destroy()}
});

test('R7-06 bounded validation cleanup is atomic per batch and resumes after interruption',async()=>{
 const store=sqliteFixture();try{
  const stageId=id(901),stageScope='backup-validation:'+stageId,other='backup-validation:'+id(902);
  const original=Array.from({length:45},(_,i)=>['record:'+String(i).padStart(3,'0'),canonical({i})]);
  await store.transact(stageScope,'readwrite',async t=>{for(const [k,v] of original)await t.put(k,v)});
  await store.transact(other,'readwrite',t=>t.put('keep','true'));
  let committed=0;
  const wrapped={async transact(s,m,fn){
   if(s!==stageScope||m!=='readwrite')return store.transact(s,m,fn);
   let removed=0;
   const result=await store.transact(s,m,t=>fn({...t,async scan(p,n,a){assert.ok(n<=16);return t.scan(p,n,a)},async remove(k){await t.remove(k);removed++;if(committed===1&&removed===5)throw Error('injected cleanup crash')}}));
   committed++;return result;
  }};
  await assert.rejects(createBackupValidationStage(wrapped,stageId).clear(),/injected cleanup crash/);
  assert.deepEqual(await store.transact(stageScope,'readonly',t=>t.scan('')),original.slice(16));
  store.close();store.reopen();
  const stage=createBackupValidationStage(store,stageId);await stage.clear();await stage.clear();
  assert.deepEqual(await store.transact(stageScope,'readonly',t=>t.scan('')),[]);
  assert.deepEqual(await store.transact(other,'readonly',t=>t.scan('')),[['keep','true']]);
 }finally{store.destroy()}
});
