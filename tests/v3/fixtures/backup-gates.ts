import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {openV3AttachmentCache,describeV3Attachment} from '../../../src/services/v3/attachment-cache.ts';
import {openBackupWriter} from '../../../src/services/v3/backup-capture.ts';
import {exportBrowserBackup,inspectBrowserBackup,createBackupDownloadSink} from '../../../src/services/v3/backup-browser.ts';
import {accountUiPreferences} from '../../../src/platform/v3/ui-preferences.ts';
import {canonical} from '../../../src/core/v3/contracts.ts';
import type {AttachmentRow} from '../../../src/core/v3/contracts.ts';
import {at,id,owner,row,scope,seedBackupSource,source,task,w} from './backup-source.ts';
const attachments:AttachmentRow[]=[];
const controls=window as unknown as {fixture:unknown;fixtureError?:string};
let reportedQuota:number|undefined;
let sink:Awaited<ReturnType<typeof createBackupDownloadSink>>|undefined,releasePause:(()=>void)|undefined;
const result=document.getElementById('result')!;
const fail=(e:unknown)=>{result.textContent='ERROR '+String(e)};
const memory=()=>((performance as unknown as {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize??null);
async function seed(legacy=false){
 const writer=await openBackupWriter(owner),store=await openV3IndexedDB(owner),cache=await openV3AttachmentCache(owner,w);
 try{
  attachments.push(...await seedBackupSource(store,cache.put,legacy));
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
