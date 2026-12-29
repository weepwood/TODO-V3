import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical} from '../../src/core/v3/contracts.ts';
import {decide} from '../../src/core/v3/task-domain.ts';
import {createContentArchive,inspectContentArchive,archiveImportCandidates,archiveImportId,archiveRestoreCandidates} from '../../src/core/v3/content-archive.ts';
import {openV3Application} from '../../src/services/v3/application.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {accountUiPreferences,accountAppearancePreferences} from '../../src/platform/v3/ui-preferences.ts';
import {memoryPreferences} from '../../src/features/tasks/v3/ui-preferences.ts';
import {readCaptureDefaults,saveCaptureDefaults,captureTaskCommand} from '../../src/features/tasks/v3/task-defaults.ts';
import {defaultFocusCycle,saveFocusCycle,readFocusCycle} from '../../src/features/tasks/v3/focus-preferences.ts';
import {SHORTCUT_KEY,defaults,loadShortcuts} from '../../src/core/shortcuts.js';
import {sqliteFixture} from './sqlite-fixture.mjs';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),w=id(1),dest=id(2),at='2026-12-05T00:00:00.000Z';
const scope=(space,device)=>({workspaceId:space,deviceId:id(device),generation:'1'});
const s=scope(w,3),t=scope(dest,4);
const list={kind:'list',id:id(10),workspaceId:w,revision:'2',name:'Source',folderId:null},tag={kind:'tag',id:id(11),workspaceId:w,revision:'2',name:'Important'};
const task={kind:'task',id:id(12),workspaceId:w,listId:list.id,revision:'3',sectionId:null,parentId:null,tagIds:[tag.id],dependsOn:[],sortKey:'1000000000000000',start:{kind:'date',date:'2026-12-06'},deadline:{kind:'date',date:'2026-12-07'},durationMinutes:90,points:8,occurrence:null,title:'Archive original',notes:'Rich notes',priority:3,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const child={...task,id:id(13),revision:'2',title:'Archive child',parentId:task.id,sortKey:'2000000000000000'};
const done={...task,id:id(14),title:'Archive completed',status:'completed',completedAt:at,sortKey:'3000000000000000'};
const habit={kind:'habit',id:id(15),workspaceId:w,revision:'2',name:'Read',mode:'quantity',target:30,unit:'minutes',archived:false};
const checkin={kind:'checkin',id:id(16),workspaceId:w,revision:'2',habitId:habit.id,day:'2026-12-05',amount:20};
const focus={kind:'focus',id:id(17),workspaceId:w,revision:'2',taskId:task.id,ownerDeviceId:s.deviceId,startedAt:at,endedAt:'2026-12-05T00:10:00.000Z',status:'finished'};
const goal={id:id(18),period:'2026-12',title:'Archive goal',listIds:[list.id],taskIds:[task.id],completed:2,focusMinutes:90};
const rows=[list,tag,task,child,done,habit,checkin,focus],target={...list,id:id(19),workspaceId:dest,revision:'1',name:'Destination'};
const offline={bootstrap(){throw Error('unexpected bootstrap')},push(){throw Error('offline')},pull(){throw Error('offline')},ack(){throw Error('offline')}};
const count=rs=>Object.fromEntries([...new Set(rs.map(r=>r.kind))].sort().map(k=>[k,rs.filter(r=>r.kind===k).length]));
const byId=rs=>[...rs].sort((a,b)=>a.id.localeCompare(b.id));
const exportArchive=async app=>inspectContentArchive(await createContentArchive(await app.contentImage(),at));
test('V3 settings stay local to the account, only the resulting task enters the outbox',async()=>{
 const store=sqliteFixture(),storage=memoryPreferences(),owner=id(60),other=id(61);
 const prefs=accountUiPreferences(owner,storage),appearance=accountAppearancePreferences(owner,storage);
 const repo=createV3Repository(store,s),snapshot={workspaceId:w,cursor:'0',rows:[list]};
 let app;
 try{
  const acknowledged=[];
  app=await openV3Application(store,s,{...offline,bootstrap:async()=>snapshot,
   pull:async cursor=>({status:'ok',head:cursor,commits:[]}),ack:async cursor=>acknowledged.push(cursor)},()=>at);
  const before=await exportArchive(app);
  const cycle={...defaultFocusCycle,focusMinutes:42},bindings={...defaults(),command:'Mod+J'};
  saveFocusCycle(prefs,cycle);
  prefs.setItem(SHORTCUT_KEY,JSON.stringify(bindings));
  appearance.setItem('todo-appearance-v1','{"density":"compact"}');
  saveCaptureDefaults(prefs,list.id,{duration:45,priority:3,points:7,date:'tomorrow'});
  await app.sync(); // The offline push stub would reject any unexpected operation.
  assert.deepEqual(acknowledged,['0']);
  assert.equal(await repo.nextPush(),null);
  assert.deepEqual(await exportArchive(app),before);
  const separate=accountUiPreferences(other,storage);
  assert.equal(readCaptureDefaults(separate)[list.id],undefined);
  assert.deepEqual(readFocusCycle(separate),defaultFocusCycle);
  assert.deepEqual(loadShortcuts(separate),defaults());
  assert.equal(accountAppearancePreferences(other,storage).getItem('todo-appearance-v1'),null);

  const reopened=accountUiPreferences(owner,storage);
  assert.deepEqual(readFocusCycle(reopened),cycle);
  assert.deepEqual(loadShortcuts(reopened),bindings);
  assert.equal(accountAppearancePreferences(owner,storage).getItem('todo-appearance-v1'),'{"density":"compact"}');
  const command=captureTaskCommand(reopened,list.id,'2026-12-05',id(62),'New task',()=>id(63));
  await app.execute(command,id(64));
  assert.deepEqual((await repo.nextPush()).command,{type:'task.create',id:id(62),listId:list.id,title:'New task',notes:'',
   priority:3,initial:{durationMinutes:45,points:7,startDate:'2026-12-06'}});
  assert.equal((await app.contentImage()).pendingCount,1);
 }finally{await app?.dispose();store.destroy()}
});
test('V3 bootstrap and staged sync snapshots reject preferences without publishing partial data',async()=>{
 const store=sqliteFixture(),repo=createV3Repository(store,s);
 try{
  const preferences={theme:'dark'},image={workspaceId:w,cursor:'1',rows:[list]};
  await assert.rejects(repo.bootstrap({...image,preferences}),/invalid bootstrap/);
  const manifest={workspaceId:w,cursor:'1',snapshotId:id(65),total:1};
  await assert.rejects(repo.beginSnapshot({...manifest,preferences}),/invalid snapshot manifest/);
  const checkpoint=await repo.beginSnapshot(manifest),page={...manifest,status:'ok',rows:[list],next:null};
  await assert.rejects(repo.appendSnapshot(checkpoint,{...page,preferences}),/invalid snapshot page/);
  await assert.rejects(repo.appendSnapshot(checkpoint,{...page,rows:[{...list,preferences}]}),/invalid catalog row/);
  assert.deepEqual(await repo.snapshotProgress(),checkpoint);
  assert.equal(await repo.isInitialized(),false);
  await repo.publishSnapshot(await repo.appendSnapshot(checkpoint,page));
  assert.deepEqual((await repo.contentImage()).rows,[list]);
 }finally{store.destroy()}
});
test('R7-01 rich content export, limited new-workspace copy, same-space restore and fail-closed rejection',async()=>{
 const a=sqliteFixture(),b=sqliteFixture();let source,destination;
 try{
  const ra=createV3Repository(a,s),rb=createV3Repository(b,t);
  await ra.bootstrap({workspaceId:w,cursor:'0',rows});await rb.bootstrap({workspaceId:dest,cursor:'0',rows:[target]});
  source=await openV3Application(a,s,offline,()=>at);destination=await openV3Application(b,t,offline,()=>at);
  await source.saveProjectGoal(goal.id,goal,await source.catalogVersion());
  assert.deepEqual((await source.projectGoalModel('2026-12','2026-12-11','Asia/Tokyo',await source.catalogVersion())).rows[0].goal,goal);
  const archive=await exportArchive(source),text=canonical(archive);
  assert.deepEqual(byId(archive.image.rows),byId(rows));assert.ok(!text.includes(goal.id));
  const before=await destination.contentImage(),preview=await archiveImportCandidates(before,archive.image);
  assert.equal(preview.candidates.length,2);assert.equal(preview.excluded,1);
  for(const invalid of [text.slice(0,-10),text.replace('Rich notes','Altered notes'),JSON.stringify({...archive,version:2}),JSON.stringify({...archive,image:{...archive.image,rows:archive.image.rows.filter(r=>r.id!==tag.id)}})]){
   await assert.rejects(inspectContentArchive(invalid));assert.deepEqual(await destination.contentImage(),before);
  }
  await assert.rejects(destination.importArchiveTasks({...archive,sha256:'0'.repeat(64)},[task.id],target.id,before.viewVersion),/SHA-256/);
  await assert.rejects(destination.importArchiveTasks(archive,[task.id,done.id],target.id,before.viewVersion),/不支持导入/);
  b.failNext();await assert.rejects(destination.importArchiveTasks(archive,[task.id,child.id],target.id,before.viewVersion),/injected/);
  assert.deepEqual(await destination.contentImage(),before);
  const request=await destination.importArchiveTasks(archive,[task.id,child.id],target.id,before.viewVersion);
  const imported=[];
  for(const old of [task,child]){
   const copy=await destination.find(await archiveImportId(dest,w,old.id));imported.push(copy);
   for(const k of ['title','notes','priority'])assert.equal(copy[k],old[k]);
   assert.equal(copy.revision,'1');assert.equal(copy.listId,target.id);assert.equal(copy.workspaceId,dest);
   for(const k of ['parentId','start','deadline'])assert.equal(copy[k],null);
   assert.deepEqual(copy.tagIds,[]);assert.deepEqual(copy.dependsOn,[]);assert.equal(copy.points,0);assert.equal(copy.durationMinutes,30);
  }
  await rb.receiveReceipt({workspaceId:dest,deviceId:t.deviceId,generation:'1',operationId:request.operationId,status:'accepted',cursor:'1',reason:null,entityRevision:'1'});
  await rb.receiveCommit({workspaceId:dest,from:'0',to:'1',changes:imported});
  const after=await destination.contentImage();assert.deepEqual(count(after.rows),{list:1,task:2});
  assert.equal((await destination.projectGoalModel('2026-12','2026-12-11','Asia/Tokyo',await destination.catalogVersion())).rows.length,0);
  assert.equal((await archiveImportCandidates(after,archive.image)).reserved,2);
  await assert.rejects(destination.importArchiveTasks(archive,[task.id],target.id,after.viewVersion),/拒绝重复/);
  assert.deepEqual(await destination.contentImage(),after);
  // Confirm a changed source, then restore only a single field as a new revision.
  await ra.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task,title:'Current title',notes:'Keep current notes',revision:'4'}]});
  const current=await source.contentImage();assert.equal(archiveRestoreCandidates(current,archive.image).candidates.length,1);
  await source.restoreArchiveFields(archive,[{id:task.id,fields:['title']}],current.viewVersion);
  const restored=await source.find(task.id);
  assert.equal(restored.title,task.title);assert.equal(restored.notes,'Keep current notes');assert.equal(restored.revision,'5');assert.deepEqual(restored.tagIds,task.tagIds);assert.deepEqual(restored.start,task.start);
  await destination.dispose();destination=null;b.close();b.reopen();destination=await openV3Application(b,t,offline,()=>at);assert.deepEqual(await destination.contentImage(),after);
  console.log('R7_RICH',JSON.stringify({exported:count(archive.image.rows),bytes:Buffer.byteLength(text),exactRows:rows.length,goalExported:0,goalSource:1,goalDestination:0,imported:count(after.rows),newTaskCopies:2,fullIdentityMatches:0,invalidInputs:4,atomicRejects:3,restoredRevision:restored.revision}));
 }finally{await source?.dispose();await destination?.dispose();a.destroy();b.destroy()}
});
test('R7-01 10000-task archive exact comparison, bounded copy and over-limit refusal',async()=>{
 const a=sqliteFixture(),b=sqliteFixture();let source,destination;
 try{
  const ra=createV3Repository(a,s),rb=createV3Repository(b,t);
  const tasks=Array.from({length:10000},(_,i)=>({...task,id:id(10000+i),title:'Scale '+i,sortKey:(0x1000000000000000n+BigInt(i)*100n).toString(16)}));
  const fixture=[list,tag,...tasks];let start=performance.now();
  await ra.bootstrap({workspaceId:w,cursor:'0',rows:fixture});await rb.bootstrap({workspaceId:dest,cursor:'0',rows:[target]});
  const image=await ra.contentImage(),text=await createContentArchive(image,at),archive=await inspectContentArchive(text);
  assert.deepEqual(byId(archive.image.rows),byId(fixture));
  const before=await rb.contentImage(),preview=await archiveImportCandidates(before,archive.image);
  assert.equal(preview.candidates.length,10000);
  const extra={...task,id:id(25000),sortKey:'3000000000000000'},oversize={...image,rows:[...image.rows,extra]};
  await assert.rejects(archiveImportCandidates(before,(await inspectContentArchive(await createContentArchive(oversize,at))).image),/10000/);
  await assert.rejects(rb.importArchiveTasks(archive.image,tasks.slice(0,51).map(r=>r.id),target.id,before.viewVersion,id(29000),at),/1至50/);
  assert.deepEqual(await rb.contentImage(),before);
  const selected=tasks.slice(0,50);await rb.importArchiveTasks(archive.image,selected.map(r=>r.id),target.id,before.viewVersion,id(29001),at);
  const after=await rb.contentImage();assert.deepEqual(count(after.rows),{list:1,task:50});
  for(const old of selected){const copy=await rb.find(await archiveImportId(dest,w,old.id));for(const k of ['title','notes','priority'])assert.equal(copy[k],old[k]);assert.equal(copy.revision,'1');assert.deepEqual(copy.tagIds,[])}
  console.log('R7_SCALE',JSON.stringify({rows:fixture.length,bytes:Buffer.byteLength(text),exactRows:fixture.length,candidates:preview.candidates.length,copied:50,blockedPreview:10001,blockedBatch:51,elapsedMs:Math.round(performance.now()-start)}));
 }finally{await source?.dispose();await destination?.dispose();a.destroy();b.destroy()}
});
// Independent device stores; the synthetic authority uses the real domain
// decision function and immutable receipts, not a live database.
for(const mode of ['edit-edit','delete-edit'])test('R7-01 simulated two-device '+mode+' preserves rejected intent through restart',async()=>{
 const a=sqliteFixture(),b=sqliteFixture();let A,B;
 try{
  const sa=scope(w,31),sb=scope(w,32),seed=[list,tag,task],authority=new Map(seed.map(r=>[r.id,r])),frames=[],receipts=new Map();
  const transport={bootstrap:async()=>({workspaceId:w,cursor:String(frames.length),rows:[...authority.values()]}),push:async o=>{
   if(receipts.has(o.operationId))return receipts.get(o.operationId);
   const d=decide(o.command,w,id=>authority.get(id),at,o.deviceId,()=>undefined,0);
   if(d.status==='accepted'){const from=String(frames.length);for(const r of d.rows)authority.set(r.id,r);frames.push({workspaceId:w,from,to:String(frames.length+1),changes:d.rows})}
   const receipt={workspaceId:w,deviceId:o.deviceId,generation:o.generation,operationId:o.operationId,status:d.status,cursor:String(frames.length),reason:d.status==='accepted'?null:d.reason,entityRevision:d.status==='accepted'?authority.get(o.command.id).revision:null};receipts.set(o.operationId,receipt);return receipt;
  },pull:async cursor=>({status:'ok',head:String(frames.length),commits:frames.slice(Number(cursor))}),ack:async()=>{}};
  A=await openV3Application(a,sa,transport,()=>at);B=await openV3Application(b,sb,transport,()=>at);
  const edit={type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'Losing local intent'}};
  const loser=await B.execute(edit);await B.execute({type:'task.create',id:id(40),listId:list.id,title:'Queued successor',notes:'',priority:0});
  await A.execute(mode==='edit-edit'?{...edit,patch:{title:'Authority title'}}:{type:'task.delete',id:task.id,baseRevision:'3'});await A.sync();await B.sync();
  assert.equal((await B.status()).pending.length,2);assert.equal((await B.status()).pending[0].receipt.status,'conflict');
  assert.deepEqual(await B.findConfirmed(task.id),authority.get(task.id));
  await B.discardRejected();assert.equal((await B.status()).pending.length,0);assert.deepEqual(await B.find(task.id),authority.get(task.id));assert.equal(await B.find(id(40)),undefined);
  const evidence=await B.conflicts();assert.equal(evidence.length,2);const c=evidence.find(x=>x.operation.operationId===loser.operationId);assert.deepEqual(c.operation,loser);assert.equal(c.predicted[0].title,'Losing local intent');
  await B.dispose();B=null;b.close();b.reopen();B=await openV3Application(b,sb,transport,()=>at);assert.deepEqual(await B.conflicts(),evidence);
  const image=await B.contentImage(),archive=await exportArchive(B);assert.ok(!canonical(archive).includes('Losing local intent'));
  assert.equal((await B.archiveRestoreStatus()).hasConflicts,true);
  await assert.rejects(B.importArchiveTasks(archive,[task.id],list.id,image.viewVersion),/处理冲突/);
  // Manual user reconstruction is possible but is a fresh command, never a replay.
  const row=await B.find(task.id);if(mode==='edit-edit')await B.execute({type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'Losing local intent'}});else await B.execute({type:'task.create',id:id(41),listId:list.id,title:'Losing local intent',notes:'',priority:0});
  await B.sync();assert.equal((await B.status()).pending.length,0);assert.deepEqual(await B.conflicts(),evidence);assert.equal((await B.archiveRestoreStatus()).hasConflicts,true);
  console.log('R7_CONFLICT',JSON.stringify({mode,preserved:evidence.length,authorityRevision:row.revision,manualReconstruction:true,archiveBlockedAfterManual:true,conflictsInContentArchive:false}));
 }finally{await A?.dispose();await B?.dispose();a.destroy();b.destroy()}
});
test('R7-01 legacy protocol refuses before database, no implicit downgrade',async()=>{
 const {createSyncHandler}=await import('../../server/v3/handler.ts');
 const handler=createSyncHandler(new Proxy({}, {get(){throw Error('legacy reached database')}}),async()=>id(1));
 for(const action of ['push','pull','bootstrap-page','connect-account','attachment-upload','epoch3-push']){
  const response=await handler(new Request('https://fixture.invalid/v3/sync/'+action,{method:'POST',headers:{authorization:'Bearer fixture'},body:'{}'}));assert.equal(response.status,426);assert.deepEqual(await response.json(),{error:'client-upgrade-required'});
 }
 console.log('R7_LEGACY',JSON.stringify({rejected:6,databaseCalls:0}));
});
