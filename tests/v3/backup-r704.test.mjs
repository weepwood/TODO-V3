import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,openSync,closeSync,writeSync,createReadStream,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {canonical,validateRow} from '../../src/core/v3/contracts.ts';
import {backupEntityKinds,backupRecordFamilies,backupSections,classifyBackupRecord,backupPreferenceKeys} from '../../src/core/v3/backup-registry.ts';
import {backupHeader,exportBackup,inspectBackup} from '../../src/services/v3/backup-codec.ts';
import {exportLocalBackup,backupPreferences,inspectFullBackup} from '../../src/services/v3/backup-export.ts';
import {createBackupValidationStage} from '../../src/services/v3/backup-validation.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {emptyWorkflow} from '../../src/core/v3/workflow.ts';
import {readFileSync} from 'node:fs';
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
const header=()=>backupHeader(source,id(90),at);
const chunks=async function*(b,size=37){for(let i=0;i<b.length;i+=size)yield b.subarray(i,i+size)};
const empty=async function*(){};
test('R7-04 registry exhaustively covers every entity kind and preference whitelist',()=>{
 assert.deepEqual([...new Set(rows.map(r=>r.kind))].sort(),Object.keys(backupEntityKinds).sort());
 for(const row of rows)validateRow(row,w);
 const ui=readFileSync(new URL('../../src/platform/v3/ui-preferences.ts',import.meta.url),'utf8');
 const keys=ui.match(/const keys=new Set\(\[([^\]]+)\]/)[1].match(/'[^']+'/g).map(k=>k.slice(1,-1));
 assert.deepEqual([...keys,'todo-appearance-v1','theme'].sort(),[...backupPreferenceKeys].sort());
 assert.equal(new Set(Object.values(backupRecordFamilies)).size,Object.keys(backupRecordFamilies).length);
 assert.deepEqual([...Object.values(backupRecordFamilies),'preferences','attachment-metadata'].sort(),[...backupSections,'conflict-resolution','conflict-audit'].sort());
 assert.throws(()=>classifyBackupRecord('future-domain:1'),/unregistered/);
});
test('R7-04 real repository logical export round trip and conflict evidence, all entity kinds',async()=>{
 const store=sqliteFixture();
 try{
  const repo=createV3Repository(store,source);
  await repo.bootstrap({workspaceId:w,cursor:'0',rows});
  await repo.saveProjectGoal(goal.id,goal,await repo.catalogVersion());
  await repo.saveWorkflow([],await repo.catalogVersion());
  const op=await repo.execute(id(50),{type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'Rejected intent'}},at);
  await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'conflict',cursor:'0',reason:'revision-conflict',entityRevision:null});
  await repo.discardRejected();
  await repo.execute(id(51),{type:'task.edit',id:task.id,baseRevision:'3',patch:{notes:'Pending notes'}},at);
  const expected=new Map();
  await store.transact(scope,'readonly',async t=>{for(const [key,raw] of await t.scan('')){const s=classifyBackupRecord(key);if(s)expected.set(key,JSON.parse(raw))}});
  const output=[];const info=await exportLocalBackup(store,source,lease,external,id(90),at,async b=>output.push(Buffer.from(b)));
  const file=Buffer.concat(output),actual=new Map(),extras=[];
  const inspected=await inspectBackup(chunks(file),async(s,r)=>{if(s==='preferences'||s==='attachment-metadata')extras.push(r);else actual.set(r.key,r.payload)});
  assert.deepEqual(actual,expected);assert.equal(info.count,expected.size+3);assert.equal(inspected.count,info.count);
  assert.equal(info.sections.find(s=>s.section==='confirmed').count,rows.length);
  assert.equal(info.sections.find(s=>s.section==='visible').count,rows.length);
  assert.equal(info.sections.find(s=>s.section==='conflict').count,1);assert.equal(info.sections.find(s=>s.section==='pending').count,1);
  assert.equal(info.sections.find(s=>s.section==='prediction').count,2);
  assert.deepEqual(actual.get('workflow-config'),emptyWorkflow());
  assert.equal(info.sections.find(s=>s.section==='workflow').count,1);
  assert.deepEqual(actual.get('project-goals'),[goal]);assert.deepEqual(extras.at(-1).payload,attachment);
  const lines=file.toString().split('\n'),footer=JSON.parse(lines.at(-2));
  assert.equal(footer.sha256,createHash('sha256').update(lines.slice(0,-2).join('\n')+'\n').digest('hex'));
  for(const s of info.sections){const data=lines.filter(l=>l.includes('"type":"record"')).map(l=>[l,JSON.parse(l)]).filter(([,v])=>v.section===s.section).map(([l])=>l+'\n').join('');assert.equal(s.sha256,createHash('sha256').update(data).digest('hex'))}
  console.log('R704_RICH',JSON.stringify({kinds:Object.keys(backupEntityKinds).length,entities:rows.length,logicalRecords:expected.size,extras:extras.length,bytes:file.length,verified:inspected.count}));
  const fullOut=[];const full=await exportLocalBackup(store,source,lease,external,id(91),at,async b=>fullOut.push(Buffer.from(b)),undefined,{stage:createBackupValidationStage(store,id(92)),readAttachment:async()=>new Blob(['proof'])});
  const checked=await inspectFullBackup(chunks(Buffer.concat(fullOut)),createBackupValidationStage(store,id(93)));
  assert.equal(checked.count,full.count);assert.equal(full.count,info.count+1);
  assert.equal(Object.keys(full.sections.find(s=>s.section==='confirmed').kinds).length,25);
  console.log('R704_ALL_FULL',JSON.stringify({kinds:25,records:checked.count,bytes:full.bytes}));
  await store.transact(scope,'readwrite',t=>t.put('unknown-domain:1','true'));
  await assert.rejects(exportLocalBackup(store,source,lease,external,id(90),at,async()=>{}),/unregistered/);
 }finally{store.destroy()}
});
test('R7-04 malformed, truncated, reordered, duplicate and tampered streams fail closed',async()=>{
 const output=[];await exportBackup(header(),async function*(s){if(s==='confirmed')yield {key:'confirmed:'+task.id,kind:'task',payload:task}},async b=>output.push(Buffer.from(b)),async()=>{});
 const file=Buffer.concat(output),text=file.toString(),ls=text.trimEnd().split('\n');
 const record=ls.findIndex(l=>l.includes('"type":"record"'));
 const invalid=[file.subarray(0,-1),file.subarray(0,100),Buffer.from(text.replace('Line 1','Line X')),Buffer.from(text.replace('"version":1','"version":2')),Buffer.from(text+'{}\n'),Buffer.from(text.replace('"sequence":1','"sequence":2')),Buffer.from(text.replace('"count":1','"count":2')),Buffer.from(text.replace('"type":"header"','"type":"header","type":"header"')),Buffer.from([...ls.slice(0,record),ls[record],...ls.slice(record)].join('\n')+'\n'),Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),file])];
 for(const b of invalid)await assert.rejects(inspectBackup(chunks(b),async()=>{}));
 let emitted=[];await assert.rejects(exportBackup(header(),empty,async b=>emitted.push(Buffer.from(b)),async()=>{throw Error('capture changed')}),/capture changed/);
 await assert.rejects(inspectBackup(chunks(Buffer.concat(emitted)),async()=>{}));
 console.log('R704_REJECT',invalid.length+1);
});
test('R7-04 10000 task real SQLite streaming export and bounded file round trip',async()=>{
 const store=sqliteFixture(),dir=mkdtempSync(join(tmpdir(),'todo-r704-')),file=join(dir,'backup.ndjson');let fd;
 try{
  // Seed in bounded transactions; no full fixture array held for measurement.
  const make=i=>({...task,id:id(10000+i),title:'Task '+i,sectionId:null,tagIds:[],sortKey:(0x1000000000000000n+BigInt(i)).toString(16)});
  await store.transact(scope,'readwrite',async t=>{await t.put('meta',canonical({format:5,cursor:'0',sequence:'0',viewVersion:'1',pendingCount:0}));for(const p of ['confirmed:','view:'])await t.put(p+list.id,canonical({...list,folderId:null}))});
  for(let i=0;i<10000;i+=100)await store.transact(scope,'readwrite',async t=>{for(let j=i;j<i+100;j++){const r=make(j);for(const p of ['confirmed:','view:'])await t.put(p+r.id,canonical(r))}});
  global.gc?.();const baseline=process.memoryUsage();let peak={...baseline},writes=0;
  const sample=()=>{const m=process.memoryUsage();for(const k of ['heapUsed','rss','external'])peak[k]=Math.max(peak[k],m[k])};
  fd=openSync(file,'w');const start=performance.now();
  const info=await exportLocalBackup(store,source,lease,{preferences:empty,attachmentMetadata:empty},id(90),at,async b=>{writeSync(fd,b);if(++writes%100===0)sample()});
  closeSync(fd);fd=undefined;sample();const exportMs=performance.now()-start,exportPeak={...peak};
  let verified=0;const parsed=await inspectBackup(createReadStream(file,{highWaterMark:65536}),async(s,r)=>{if(s==='confirmed'||s==='visible'){if(r.payload.kind==='task'){const i=Number(r.payload.id.slice(-12))-10000;assert.deepEqual(r.payload,make(i));verified++}else assert.deepEqual(r.payload,{...list,folderId:null})}if(verified%100===0)sample()});
  assert.equal(verified,20000);assert.equal(parsed.count,20003);assert.equal(info.count,parsed.count);
  console.log('R704_SCALE',JSON.stringify({tasks:10000,verified,records:info.count,bytes:info.bytes,exportMs:Math.round(exportMs),heapBaseline:baseline.heapUsed,exportHeapPeak:exportPeak.heapUsed,exportRssPeak:exportPeak.rss,baselineRss:baseline.rss,roundTripHeapPeak:peak.heapUsed,roundTripRssPeak:peak.rss,sampleEveryFrames:100}));
 }finally{if(fd!==undefined)closeSync(fd);store.destroy();rmSync(dir,{recursive:true,force:true})}
});

test('R7-04 cleanup markers do not change full archives, including active images',async()=>{
 const {invalidateDerived}=await import('../../src/services/v3/index-lifecycle.ts');
 const {activeImageKey,imageTransaction}=await import('../../src/services/v3/image-generation.ts');
 const {createIsolatedRecovery}=await import('../../src/services/v3/backup-restore.ts');
 for(const image of [null,id(91)]){
  const store=sqliteFixture();
  try{
   if(image)await store.transact(scope,'readwrite',t=>t.put(activeImageKey,canonical(image)));
   const repo=createV3Repository(store,source);
   await repo.bootstrap({workspaceId:w,cursor:'7',rows});
   const capture=async()=>{
    const output=[],stage=createBackupValidationStage(store,id(92));
    try{
     await exportLocalBackup(store,source,lease,external,id(90),at,async b=>output.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>new Blob(['proof'])});
     return Buffer.concat(output);
    }finally{await stage.clear()}
   };
   const clean=await capture();
   const markers=await store.transact(scope,'readwrite',async t=>{
    const tx=imageTransaction(t,image);
    await invalidateDerived(tx);
    return (await tx.scan('view-')).map(([key])=>key).filter(key=>key.endsWith('-cleanup'));
   });
   assert.equal(markers.length,4);
   const during=await capture();
   assert.deepEqual(during,clean);
   const recovery=createIsolatedRecovery(store),key=await recovery.reserve();
   await recovery.restore(key,chunks(during,65536));
   const opened=await recovery.open(key);
   assert.equal((await opened.find(task.id)).title,task.title);
   for(const marker of markers){
    assert.equal(classifyBackupRecord(marker),null);
    assert.throws(()=>classifyBackupRecord(marker+':future'),/unregistered/);
   }
   await store.transact(scope,'readwrite',t=>imageTransaction(t,image).put('view-future-ready-cleanup','1'));
   await assert.rejects(capture(),/unregistered/);
  }finally{store.destroy()}
 }
});
