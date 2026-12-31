import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,openSync,closeSync,writeSync,createReadStream,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {canonical} from '../../src/core/v3/contracts.ts';
import {serializeBundleTemplate,readBundleTemplateFile} from '../../src/core/v3/bundle-template.ts';
import {backupEntityKinds,fullBackupSections} from '../../src/core/v3/backup-registry.ts';
import {createContentArchive,inspectContentArchive,archiveImportCandidates,archiveRestoreCandidates} from '../../src/core/v3/content-archive.ts';
import {backupHeader,exportBackup} from '../../src/services/v3/backup-codec.ts';
import {exportLocalBackup,backupPreferences} from '../../src/services/v3/backup-export.ts';
import {createBackupValidationStage} from '../../src/services/v3/backup-validation.ts';
import {createIsolatedRecovery,restoredIndexFamilies} from '../../src/services/v3/backup-restore.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {createSyncEngine} from '../../src/services/v3/sync-engine.ts';
import * as fixture from './fixtures/backup-source.ts';
import {noteDraftKey,saveNoteDraft} from '../../src/core/note-draft.ts';
import {TASK_NOTES_LIMIT} from '../../src/core/v3/contracts.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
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
const parent={key:id(42),title:'准备',notes:'',priority:1,durationMinutes:30,points:0,dayOffset:-1,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[tag.id]};
const bundle={id:id(43),name:'合成组合',nodes:[parent,{...parent,key:id(44),title:'复核 {{项目}}',dayOffset:1,parent:parent.key,dependencies:[parent.key],checklist:['检查 {{日期}}']}]};
const legacyRule={id:id(41),name:'Legacy rule',list:list.id,tag:tag.id,condition:'unscheduled',action:'today',enabled:true};
const lease={run:work=>work(async()=>{})}; // isolated fixture: no other writers
const external={preferences:()=>backupPreferences(k=>k==='theme'?'dark':k==='todo-v3-focus-cycle-v1'?'{"focusMinutes":25}':null),attachmentMetadata:async function*(){yield {key:attachment.id,kind:'attachment',payload:attachment}}};
const chunks=async function*(b,size=37){for(let i=0;i<b.length;i+=size)yield b.subarray(i,i+size)};

const generation=id=>'backup-restore-generation:'+id;
async function sourceFile(store){
 const repo=createV3Repository(store,source);
 await repo.bootstrap({workspaceId:w,cursor:'7',rows});
 await repo.saveProjectGoal(goal.id,goal,await repo.catalogVersion(),at);
 await repo.saveWorkflow([legacyRule],await repo.catalogVersion());
 const model=await repo.bundleTemplateModel(await repo.catalogVersion());
 const file=new Blob([serializeBundleTemplate({...bundle,id:id(45)},w)]);
 const copy=await readBundleTemplateFile(file,model,bundle.id);
 await repo.saveBundleTemplate(copy.id,copy,model.viewVersion);
 const op=await repo.execute(id(50),{type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'Rejected intent'}},at);
 await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'conflict',cursor:'7',reason:'revision-conflict',entityRevision:null});
 await repo.discardRejected();
 await repo.execute(id(51),{type:'task.edit',id:task.id,baseRevision:'3',patch:{notes:'Pending notes'}},at);
 const output=[],stage=createBackupValidationStage(store,id(99));
 const info=await exportLocalBackup(store,source,lease,external,id(91),at,async b=>output.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>new Blob(['proof'])});
 await stage.clear();
 return {file:Buffer.concat(output),info};
}
const all=async iterable=>{const a=[];for await(const r of iterable)a.push(r);return a};
const image=store=>store.transact(scope,'readonly',t=>t.scan(''));
async function inspectOriginal(file){
 const lines=file.toString().trimEnd().split('\n').map(JSON.parse);
 return lines.filter(r=>r.type==='record');
}
test('V3 settings content archive contains all visible kinds but only offers eligible task fields',async()=>{
 const store=sqliteFixture();
 try{
  const {file}=await sourceFile(store),full=await inspectOriginal(file);
  const repo=createV3Repository(store,source);
  const {image}=await inspectContentArchive(await createContentArchive(await repo.contentImage(),at));
  // Same source, two exports. Binary chunks and local state belong to the full backup.
  for(const section of ['attachment-binary','preferences','goals','workflow','pending','conflict']){
   assert.ok(full.some(r=>r.section===section),section);
  }
  assert.deepEqual(full.filter(r=>r.section==='goals').map(r=>r.key),['project-goals','project-goals:history']);
  assert.deepEqual(full.filter(r=>r.section==='bundles').map(r=>r.payload),[[bundle]]);
  assert.equal(JSON.stringify(image).includes(bundle.id),false);
  assert.deepEqual(image.rows.find(r=>r.kind==='template'),rows.find(r=>r.kind==='template'));
  assert.equal(JSON.stringify(image).includes(goal.id),false);
  assert.equal(JSON.stringify(image).includes(legacyRule.id),false);
  assert.deepEqual(Object.keys(image).sort(),['cursor','pendingCount','rows','viewVersion','workspaceId']);
  assert.equal(image.pendingCount,1);
  assert.deepEqual(image.rows.map(r=>r.kind).sort(),Object.keys(backupEntityKinds).sort());
  assert.deepEqual(image.rows,full.filter(r=>r.section==='visible').map(r=>r.payload));
  assert.deepEqual(image.rows.find(r=>r.kind==='attachment'),attachment);
  const dest=id(60),target={...list,workspaceId:dest,folderId:null};
  const preview=await archiveImportCandidates({...image,workspaceId:dest,pendingCount:0,rows:[target]},image);
  assert.deepEqual(preview.candidates.map(r=>r.sourceId),[task.id]);
  assert.equal(preview.candidates[0].notes,'Pending notes');
  const restore=archiveRestoreCandidates({...image,pendingCount:0,rows},image);
  assert.deepEqual(restore.candidates.map(r=>[r.id,r.fields]),[[task.id,['notes']]]);
 }finally{store.destroy()}
});
test('R7-04 restore isolated generation: all 25 kinds, source evidence, settings, attachment, indexes and zero replay',async()=>{
 const store=sqliteFixture();try{
  const {file,info}=await sourceFile(store),old=await image(store);
  const recovery=createIsolatedRecovery(store),key=await recovery.reserve();
  assert.equal(await recovery.open(key),null);assert.deepEqual((await recovery.list()).roots,[]);
  const root=await recovery.restore(key,chunks(file,65536));assert.equal(root.sha256,info.sha256);
  assert.notEqual(root.identity.workspaceId,w);assert.notEqual(root.identity.deviceId,source.deviceId);
  store.close();store.reopen();const opened=await createIsolatedRecovery(store).open(key);assert.ok(opened);
  const original=await inspectOriginal(file);let checked=0,visible=0,confirmed=0;
  for(const section of fullBackupSections){
   const expected=original.filter(r=>r.section===section).map(({key,kind,payload})=>({key,kind,payload}));
   const actual=await all(opened.records(section));assert.deepEqual(actual,expected);checked+=actual.length;
   if(section==='visible')for(const r of actual){const expected={...r.payload,workspaceId:root.identity.workspaceId};assert.deepEqual(await opened.find(r.payload.id),expected);assert.deepEqual(await opened.findConfirmed(r.payload.id),expected);visible++}
   if(section==='confirmed')confirmed+=actual.length;
  }
  assert.equal(checked,info.count);assert.equal(visible,25);assert.equal(confirmed,25);
  assert.equal(await opened.preference('theme'),'dark');assert.equal(await opened.preference('todo-v3-detail-save-mode'),null);
  const history=[{at,action:'create',goal}];
  assert.deepEqual(await all(opened.records('goals')),[{key:'project-goals',kind:'goals',payload:[goal]},{key:'project-goals:history',kind:'goals',payload:history}]);
  const restoredGoal=await opened.projectGoalModel('2026-12','2026-12-06',Intl.DateTimeFormat().resolvedOptions().timeZone,'1');
  assert.ok(restoredGoal.rows.some(r=>r.goal.id===goal.id));
  assert.deepEqual(restoredGoal.history,history);
  const content=Buffer.concat((await all(opened.attachment(attachment.id))).map(Buffer.from));
  assert.equal(createHash('sha256').update(content).digest('hex'),attachment.sha256);
  assert.deepEqual(content,Buffer.from('proof'));
  assert.equal((await opened.syncState()).pendingCount,0);assert.equal(await opened.nextPush(),null);
  assert.deepEqual(await opened.indexMaintenanceStatus(),Array(12).fill(true));
  assert.equal(restoredIndexFamilies.length,12);assert.equal((await opened.listActiveTasks(list.id)).length,1);
  assert.equal(await opened.pointsBalance(),0);await assert.rejects(opened.sync(),/no transport/);await assert.rejects(opened.execute(),/read-only/);
  // Run the real sync pump against the isolated persisted runtime using only
  // a fake transport; it may pull/ack, but cannot replay a source operation.
  const runtime={transact(_s,mode,fn){assert.equal(mode,'readonly');return store.transact(generation(key),mode,t=>fn({get:k=>t.get('runtime:'+k),scan:async(p,n,a)=>(await t.scan('runtime:'+p,n,a===undefined?undefined:'runtime:'+a)).map(([k,v])=>[k.slice(8),v]),put:()=>{throw Error('readonly')},remove:()=>{throw Error('readonly')}}))}};
  const repo=createV3Repository(runtime,root.identity);let pushes=0,pulls=0,acks=0;
  assert.deepEqual(await all(opened.records('bundles')),[{key:'bundle-templates',kind:'bundles',payload:[bundle]}]);
  const restored=await repo.bundleTemplateModel(await repo.catalogVersion());
  assert.deepEqual(restored.rows,[bundle]);assert.equal(restored.tags[tag.id],tag.name);
  assert.equal(restored.workspaceId,root.identity.workspaceId);
  const workflow=await repo.workflowWorkspace();
  assert.deepEqual(workflow.state,{rules:[legacyRule],auto:false,lastRun:'',snapshot:'none',snapshotAt:'21:00'});
  assert.deepEqual(workflow.logs,[]);
  const sync=createSyncEngine(repo,{async push(){pushes++;throw Error('unexpected replay')},async pull(cursor){pulls++;return {status:'ok',head:cursor,commits:[]}},async ack(){acks++},async bootstrap(){throw Error('unexpected bootstrap')}});
  await sync.sync();assert.equal(pushes,0);assert.equal(pulls,1);assert.equal(acks,1);
  assert.deepEqual(await image(store),old);assert.equal((await recovery.list()).roots.length,1);await assert.rejects(recovery.cleanup(key),/cannot clean published/);
  console.log('R704_RESTORE_RICH',JSON.stringify({sourceRecords:checked,visible,confirmed,kindCount:new Set(rows.map(r=>r.kind)).size,indexes:12,attachmentBytes:content.length,pushes,pulls,acks,sourceUnchanged:true}));
 }finally{store.destroy()}
});
test('organization full backup rejects a retired default section and restores the repaired preference and catalog intact',async()=>{
 const {saveCaptureDefaults,readCaptureDefaults,TASK_DEFAULTS_KEY}=await import('../../src/features/tasks/v3/task-defaults.ts');
 const {memoryPreferences}=await import('../../src/features/tasks/v3/ui-preferences.ts');
 const prefs=memoryPreferences(),store=sqliteFixture();
 try{
  const repo=createV3Repository(store,source),retired=base('section-tombstone',35);
  const catalog=[{...list,icon:'emoji:📚',color:'#6784da'},{...base('folder',11),name:'Folder',color:'#4d9a79'},
   {...tag,color:'#d45b5b'},{...base('section',13),listId:list.id,name:'Section'},task,retired];
  await repo.bootstrap({workspaceId:w,cursor:'1',rows:catalog});
  const saved={duration:90,priority:2,points:5,date:'today',reminderTime:'12:30',sectionId:retired.id};
  const opened=saveCaptureDefaults(prefs,list.id,saved);
  const initial=await image(store);
  const backup=async()=>{
   const stage=createBackupValidationStage(store,id(99)),output=[];
   try{
    await exportLocalBackup(store,source,lease,{preferences:()=>backupPreferences(prefs.getItem),attachmentMetadata:async function*(){}},
     id(91),at,async b=>output.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>{throw Error('unexpected attachment')}});
    return Buffer.concat(output);
   }finally{await stage.clear()}
  };
  await assert.rejects(backup(),/default section unavailable/);
  assert.deepEqual(readCaptureDefaults(prefs)[list.id],saved);
  const repaired={...saved,sectionId:task.sectionId};
  saveCaptureDefaults(prefs,list.id,repaired,opened);
  const file=await backup(),recovery=createIsolatedRecovery(store),key=await recovery.reserve();
  const root=await recovery.restore(key,chunks(file));
  store.close();store.reopen();
  const copy=await createIsolatedRecovery(store).open(key);
  assert.deepEqual(JSON.parse(await copy.preference(TASK_DEFAULTS_KEY)),{[list.id]:repaired});
  for(const row of catalog)assert.deepEqual(await copy.find(row.id),{...row,workspaceId:root.identity.workspaceId});
  assert.equal(await copy.nextPush(),null);assert.deepEqual(await image(store),initial);
 }finally{store.destroy()}
});

test('R7-04 browser seed round trips every record with and without project goal history',async()=>{
 for(const legacy of [true,false]){
  const store=sqliteFixture();
  try{
   const blobs=new Map(),output=[],stage=createBackupValidationStage(store,id(99));
   await fixture.seedBackupSource(store,async(row,blob)=>blobs.set(row.id,blob),legacy);
   const draft=noteDraftKey(fixture.task.id),prefs=new Map([['theme','dark'],['todo-v3-task-pins-v1',JSON.stringify([fixture.task.id])]]);
   saveNoteDraft({setItem:(k,v)=>prefs.set(k,v)},fixture.task.id,'文'.repeat(100000),'🧠'.repeat(100000),at,TASK_NOTES_LIMIT);
   const info=await exportLocalBackup(store,fixture.source,lease,{preferences:()=>backupPreferences(k=>prefs.get(k)??null,[draft]),attachmentMetadata:async function*(){}},id(91),at,
    async b=>output.push(Buffer.from(b)),undefined,{stage,readAttachment:async row=>blobs.get(row.id)});
   await stage.clear();
   const counts=Object.fromEntries(info.sections.filter(s=>s.count).map(s=>[s.section,s.count]));
   assert.deepEqual(counts,{confirmed:8,visible:8,metadata:1,goals:legacy?1:2,preferences:3,'attachment-metadata':2,'attachment-binary':5});
   const file=Buffer.concat(output),recovery=createIsolatedRecovery(store),key=await recovery.reserve();
   await recovery.restore(key,chunks(file,65536));
   const opened=await recovery.open(key),original=await inspectOriginal(file);
   assert.equal(opened.root.records,info.count);
   assert.equal(await opened.preference(draft),prefs.get(draft));
   for(const section of fullBackupSections){
    assert.deepEqual(await all(opened.records(section)),original.filter(r=>r.section===section).map(({key,kind,payload})=>({key,kind,payload})),section);
   }
   console.log('R704_BROWSER_SEED',JSON.stringify({legacy,records:info.count,counts}));
  }finally{store.destroy()}
 }
});

test('project goal history survives full restore with retired links and remains optional in legacy backups',async()=>{
 const store=sqliteFixture();
 try{
  const {file}=await sourceFile(store),records=await inspectOriginal(file),recovery=createIsolatedRecovery(store);
  const retired={...goal,id:id(71),listIds:[id(72)],taskIds:[id(30)]}; // absent list, task tombstone
  const history=[{at,action:'create',goal},{at,action:'create',goal:retired},{at,action:'delete',goal:retired}];
  for(const legacy of [false,true]){
   const output=[];
   await exportBackup(backupHeader(source,id(95),at,'full-local-v1'),async function*(section){
    for(const {key,kind,payload} of records.filter(r=>r.section===section)){
     if(key==='project-goals:history'){
      if(!legacy)yield {key,kind,payload:history};
     }else yield {key,kind,payload};
    }
   },async b=>output.push(Buffer.from(b)),async()=>{});
   const key=await recovery.reserve();
   await recovery.restore(key,chunks(Buffer.concat(output),65536));
   const opened=await recovery.open(key),model=await opened.projectGoalModel(goal.period,'2026-12-06','UTC','1');
   assert.deepEqual(model.allGoals,[goal]);assert.deepEqual(model.history,legacy?[]:history);
   assert.equal((await all(opened.records('goals'))).length,legacy?1:2);
   assert.equal(await opened.nextPush(),null);
  }
 }finally{store.destroy()}
});

test('R7-04 interruption, corrupt segment, valid-hash invalid graph, quota, before/within/after root publication',async()=>{
 const store=sqliteFixture();try{
  const {file}=await sourceFile(store),old=await image(store),recovery=createIsolatedRecovery(store);
  const previous=await recovery.reserve();await recovery.restore(previous,chunks(file,65536));
  const original=await inspectOriginal(file),bad=[];
  await exportBackup(backupHeader(source,id(96),at,'full-local-v1'),async function*(s){for(const r of original.filter(r=>r.section===s)){const {key,kind,payload}=r;yield {key,kind,payload:s==='visible'&&kind==='task'?{...payload,tagIds:[id(999)]}:payload}}},async b=>bad.push(Buffer.from(b)),async()=>{});
  const modes=['transaction-abort','corrupt-segment','invalid-graph','quota','before-root','root-transaction','after-root'];
  for(const mode of modes){
   const key=await recovery.reserve();let batches=0;
   const actual=mode==='corrupt-segment'?Buffer.from(file.toString().replace('Pending notes','Pending N0tes')):mode==='invalid-graph'?Buffer.concat(bad):file;
   const wrapped=mode==='quota'?{transact(s,m,fn){return store.transact(s,m,t=>fn({...t,async put(k,v){if(s===generation(key)&&k.startsWith('runtime:view:'))throw new DOMException('injected capacity','QuotaExceededError');return t.put(k,v)}}))}}:store;
   const worker=createIsolatedRecovery(wrapped);
   await assert.rejects(worker.restore(key,chunks(actual,65536),{checkpoint(phase){
    if(mode==='transaction-abort'&&phase==='batch'&&++batches===1)store.failNext();
    if(phase===mode)throw Error('simulated crash '+mode);
   }}),mode==='transaction-abort'?/injected local failure/:mode==='corrupt-segment'?/checksum/:mode==='invalid-graph'?/backup reference/:mode==='quota'?/injected capacity/:/simulated crash/);
   store.close();store.reopen();const restarted=createIsolatedRecovery(store),opened=await restarted.open(key);
   const roots=(await restarted.list()).roots;
   assert.ok(await restarted.open(previous));assert.deepEqual(await image(store),old);
   if(mode==='after-root'){
    assert.ok(opened);assert.equal(opened.root.visible,25);assert.deepEqual(await opened.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(roots.length,2);
    await assert.rejects(restarted.cleanup(key),/cannot clean published/);
   }else{
    assert.equal(opened,null);assert.equal(roots.length,1);
    assert.ok((await restarted.listPending()).attempts.some(e=>e.id===key));
    const before=await store.transact(generation(key),'readonly',t=>t.scan(''));
    if(mode==='transaction-abort')assert.equal(before.filter(([k])=>k.startsWith('source:confirmed:')||k.startsWith('source:visible:')).length,32);
    await restarted.cleanup(key);await restarted.cleanup(key);
    const remaining=await store.transact(generation(key),'readonly',t=>t.scan(''));
    assert.equal(remaining.length,1);assert.equal(remaining[0][0],'restore:state');assert.equal(JSON.parse(remaining[0][1]).state,'aborted');
    assert.equal(await restarted.open(key),null);assert.ok(!(await restarted.listPending()).attempts.some(e=>e.id===key));
   }
   console.log('R704_RESTORE_FAULT',mode,JSON.stringify({visible:opened?'complete-new':'old-only',oldUnchanged:true,reopen:true,cleanup:opened?'protected':'one-tombstone'}));
  }
 }finally{store.destroy()}
});
test('R7-04 10000-task full restore with streamed file, readback, indexes and storage overhead',async()=>{
 const store=sqliteFixture(),dir=mkdtempSync(join(tmpdir(),'todo-r704-restore-')),path=join(dir,'full.ndjson');let fd;
 try{
  const l={...list,folderId:null},make=i=>({...task,id:id(10000+i),listId:l.id,sectionId:null,tagIds:[],title:'Task '+i,sortKey:(0x1000000000000000n+BigInt(i)).toString(16)});
  fd=openSync(path,'w');
  const info=await exportBackup(backupHeader(source,id(99),at,'full-local-v1'),async function*(section){
   if(section==='confirmed'||section==='visible'){const prefix=section==='confirmed'?'confirmed:':'view:';yield {key:prefix+l.id,kind:l.kind,payload:l};for(let i=0;i<10000;i++){const row=make(i);yield {key:prefix+row.id,kind:row.kind,payload:row}}}
   if(section==='metadata')yield {key:'meta',kind:'metadata',payload:{format:5,cursor:'10',sequence:'0',viewVersion:'99',pendingCount:0}};
  },async b=>{writeSync(fd,b)},async()=>{});
  closeSync(fd);fd=undefined;global.gc?.();
  let peak=process.memoryUsage(),sampleCount=0,transactions=0,marks={},storagePhases={},diskPeak=store.diskBytes();
  const measure=()=>{const m=process.memoryUsage();for(const k of ['heapUsed','rss','external'])peak[k]=Math.max(peak[k],m[k]);diskPeak=Math.max(diskPeak,store.diskBytes());sampleCount++};
  const measured={async transact(s,m,fn){const r=await store.transact(s,m,fn);if(++transactions%100===0)measure();return r}};
  const recovery=createIsolatedRecovery(measured),key=await recovery.reserve(),base=process.memoryUsage(),diskBase=store.diskBytes();
  const sample=phase=>{measure();marks[phase]=Math.round(performance.now()-start);if(['verified','projected','indexes-ready','sealed','done'].includes(phase))storagePhases[phase]=store.storageStats(generation(key))};
  const start=performance.now(),root=await recovery.restore(key,createReadStream(path,{highWaterMark:65536}),{checkpoint:sample});sample('done');
  const opened=await recovery.open(key);assert.ok(opened);assert.equal(root.visible,10001);assert.equal(root.records,20003);assert.equal(root.sha256,info.sha256);assert.deepEqual(await opened.indexMaintenanceStatus(),Array(12).fill(true));
  let compared=0;for await(const r of opened.records('visible')){const expected=r.kind==='list'?l:make(Number(r.payload.id.slice(-12))-10000);assert.deepEqual(r.payload,expected);assert.deepEqual(await opened.find(expected.id),{...expected,workspaceId:root.identity.workspaceId});compared++}
  assert.equal(compared,10001);let after,sourceBytes=0,runtimeBytes=0,auxBytes=0,records=0;
  for(;;){const page=await store.transact(generation(key),'readonly',t=>t.scan('',32,after));if(!page.length)break;
   for(const [k,v] of page){const n=Buffer.byteLength(k)+Buffer.byteLength(v);if(k.startsWith('runtime:'))runtimeBytes+=n;else if(k.startsWith('source:'))sourceBytes+=n;else auxBytes+=n;records++}after=page.at(-1)[0];
  }
  console.log('R704_RESTORE_SCALE',JSON.stringify({tasks:10000,compared,sourceRecords:root.records,indexes:12,fileBytes:statSync(path).size,restoreMs:marks.done,phaseMs:marks,heapBaseline:base.heapUsed,heapPeak:peak.heapUsed,rssBaseline:base.rss,rssPeak:peak.rss,sampleCount,sourceBytes,runtimeBytes,auxBytes,logicalBytes:sourceBytes+runtimeBytes+auxBytes,physicalRecords:records,transactions,storagePhases,diskBase,diskPeak,diskFinal:store.diskBytes()}));
 }finally{if(fd!==undefined)closeSync(fd);store.destroy();rmSync(dir,{recursive:true,force:true})}
});

test('R7-04 cleanup wins against stale streaming writer and abandoned IDs are discoverable',async()=>{
 const store=sqliteFixture();try{
  const {file}=await sourceFile(store),old=await image(store),recovery=createIsolatedRecovery(store),key=await recovery.reserve();
  let resume,paused;const pause=new Promise(r=>{resume=r}),entered=new Promise(r=>{paused=r});
  async function* input(){yield file.subarray(0,Math.floor(file.length*0.8));paused();await pause;yield file.subarray(Math.floor(file.length*0.8))}
  const job=recovery.restore(key,input());await entered;
  assert.equal(await recovery.open(key),null);assert.ok((await recovery.listPending()).attempts.some(e=>e.id===key&&e.state==='building'));
  await recovery.cleanup(key);resume();
  await assert.rejects(job,/restore generation fence changed/);
  assert.deepEqual(await recovery.listPending(),{attempts:[],next:null});assert.deepEqual(await recovery.list(),{roots:[],next:null});
  assert.deepEqual(await image(store),old);
  assert.equal((await store.transact(generation(key),'readonly',t=>t.scan(''))).length,1);
  console.log('R704_RESTORE_CLEANUP_RACE',JSON.stringify({staleWriterRejected:true,discoverable:true,sourceUnchanged:true,onlyTombstone:true}));
 }finally{store.destroy()}
});
