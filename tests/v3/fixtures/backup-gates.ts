import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {openV3AttachmentCache,describeV3Attachment} from '../../../src/services/v3/attachment-cache.ts';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import {openBackupWriter} from '../../../src/services/v3/backup-capture.ts';
import {exportBrowserBackup,inspectBrowserBackup,createBackupDownloadSink} from '../../../src/services/v3/backup-browser.ts';
import {accountUiPreferences} from '../../../src/platform/v3/ui-preferences.ts';
import {canonical} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,AttachmentRow,WorkspaceId,DeviceId,EntityId} from '../../../src/core/v3/contracts.ts';
const id=(n:number)=>('46000000-0000-4000-8000-'+String(n).padStart(12,'0')) as EntityId;
const owner=id(1) as string,w=id(2) as unknown as WorkspaceId,device=id(3) as unknown as DeviceId,at='2026-12-05T00:00:00.000Z';
const source={workspaceId:w,deviceId:device,generation:'1'},scope=canonical([w,device,'1']);
const row=(kind:string,n:number)=>({kind,id:id(n),workspaceId:w,revision:'1'});
const list={...row('list',10),name:'List',folderId:null};
const tag={...row('tag',11),name:'Tag'};
const task={...row('task',12),listId:list.id,sectionId:null,parentId:null,tagIds:[tag.id],dependsOn:[],sortKey:'1000000000000000',start:{kind:'date',date:'2026-12-06'},deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Backup task',notes:'Synthetic',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const habit={...row('habit',13),name:'Read',mode:'quantity',target:30,unit:'minutes',archived:false};
const checkin={...row('checkin',14),habitId:habit.id,day:'2026-12-05',amount:20};
const focus={...row('focus',15),taskId:task.id,ownerDeviceId:device,startedAt:at,endedAt:'2026-12-05T00:10:00.000Z',status:'finished'};
const attachments:AttachmentRow[]=[];
const controls=window as unknown as {fixture:unknown;fixtureError?:string};
let reportedQuota:number|undefined;
let sink:Awaited<ReturnType<typeof createBackupDownloadSink>>|undefined,releasePause:(()=>void)|undefined;
const result=document.getElementById('result')!;
const fail=(e:unknown)=>{result.textContent='ERROR '+String(e)};
const memory=()=>((performance as unknown as {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize??null);
async function seed(){
 const writer=await openBackupWriter(owner),store=await openV3IndexedDB(owner),cache=await openV3AttachmentCache(owner,w);
 try{
  for(const [i,size] of [300001,530009].entries()){
   const blob=new Blob([Uint8Array.from({length:size},(_,j)=>(j*31+i)%251)]),desc=await describeV3Attachment('proof-'+i+'.bin',blob);
   const r={...row('attachment',20+i),taskId:task.id,...desc,archived:false} as AttachmentRow;
   await cache.put(r,blob);attachments.push({...r,archived:i===1});
  }
  const repo=createV3Repository(store,source as Parameters<typeof createV3Repository>[1]);
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,tag,task,habit,checkin,focus,...attachments] as EntityRow[]});
  await repo.saveProjectGoal(id(30),{id:id(30),period:'2026-12',title:'Goal',listIds:[list.id],taskIds:[task.id],completed:1,focusMinutes:30},await repo.catalogVersion());
  const preferences=accountUiPreferences(owner,localStorage,writer.assertHeld);preferences.setItem('todo-v3-task-pins-v1',JSON.stringify([task.id]));
  localStorage.setItem('todo-v3-theme:'+owner,'dark');
 }finally{cache.close();store.close();await writer.close()}
}
async function attemptWriter(){
 const writer=await openBackupWriter(owner),store=await openV3IndexedDB(owner),cache=await openV3AttachmentCache(owner,w);
 try{await store.transact(scope,'readwrite',t=>t.put('notification-history','[]'));await cache.evict(id(20));accountUiPreferences(owner,localStorage,writer.assertHeld).setItem('todo-v3-task-pins-v1','[]');return true}
 finally{cache.close();store.close();await writer.close()}
}
async function change(mode:string){
 const writer=await openBackupWriter(owner),store=await openV3IndexedDB(owner),cache=await openV3AttachmentCache(owner,w);
 try{
  if(mode==='missing')await cache.evict(id(20));
  if(mode==='dangling')await store.transact(scope,'readwrite',t=>t.put('view:'+task.id,canonical({...task,tagIds:[id(999)]})));
  if(mode==='corrupt'){
   const db=await new Promise<IDBDatabase>((res,rej)=>{const r=indexedDB.open('todo-v3-attachment-cache',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
   try{await new Promise<void>((res,rej)=>{const t=db.transaction('blobs','readwrite'),s=t.objectStore('blobs'),req=s.get([JSON.stringify([owner,w]),id(20)]);req.onsuccess=()=>{const r=req.result;new Uint8Array(r.bytes)[0]^=255;s.put(r)};t.oncomplete=()=>res();t.onabort=()=>rej(t.error)})}finally{db.close()}
  }
 }finally{cache.close();store.close();await writer.close()}
}
let pause=false,heldWriter:Awaited<ReturnType<typeof openBackupWriter>>|undefined;
async function addLargeAttachment(){
 const writer=await openBackupWriter(owner),store=await openV3IndexedDB(owner),cache=await openV3AttachmentCache(owner,w);
 try{
  const blob=new Blob([Uint8Array.from({length:9*1024*1024},(_,j)=>j%251)]),desc=await describeV3Attachment('large.bin',blob),r={...row('attachment',22),taskId:task.id,...desc,archived:false} as AttachmentRow;
  await cache.put(r,blob);
  // Synthetic source only, consistent dual image. Existing small fixtures
  // exercise real repository commands; no real workspace is involved.
  await store.transact(scope,'readwrite',async t=>{await t.put('confirmed:'+r.id,canonical(r));await t.put('view:'+r.id,canonical(r))});
 }finally{cache.close();store.close();await writer.close()}
}

document.getElementById('export')!.onclick=async()=>{
 result.textContent='exporting';const start=performance.now(),before=memory();let peak=before,frames=0;
 try{
  await sink?.dispose();sink=await createBackupDownloadSink();
  const info=await exportBrowserBackup(owner,source,crypto.randomUUID(),at,async b=>{
   if(pause&&frames===0){result.textContent='paused';await new Promise<void>(r=>{releasePause=r})}
   await sink!.write(b);frames++;const m=memory();if(m!==null)peak=Math.max(peak??0,m);
  },undefined,reportedQuota===undefined?undefined:async()=>({usage:1000,quota:1000+reportedQuota!}));
  const file=await sink.seal();const a=document.createElement('a');a.href=file.url;a.download='backup.todov3backup';a.click();
  result.textContent=JSON.stringify({mode:file.mode,bytes:file.size,count:info.count,frames,elapsedMs:Math.round(performance.now()-start),heapBefore:before,heapPeak:peak});
 }catch(e){await sink?.dispose();fail(e)}
};
(document.getElementById('file') as HTMLInputElement).onchange=async e=>{
 const file=(e.target as HTMLInputElement).files?.[0];if(!file)return;
 try{const start=performance.now(),r=await inspectBrowserBackup(owner,file);result.textContent=JSON.stringify({parsed:r.count,profile:r.header.profile,elapsedMs:Math.round(performance.now()-start)})}catch(e){fail(e)}
};
controls.fixture={setReportedQuota(v:number|undefined){reportedQuota=v},seed,attemptWriter,change,addLargeAttachment,async holdWriter(){heldWriter=await openBackupWriter(owner)},async releaseWriter(){await heldWriter?.close();heldWriter=undefined},async repairAttachments(){const writer=await openBackupWriter(owner),cache=await openV3AttachmentCache(owner,w);try{await cache.put({...attachments[0],archived:false},new Blob([Uint8Array.from({length:attachments[0].size},(_,j)=>(j*31)%251)]))}finally{cache.close();await writer.close()}},setPause(v:boolean){pause=v},resume(){releasePause?.()},get attachments(){return attachments},async cleanup(){await sink?.dispose()}};
