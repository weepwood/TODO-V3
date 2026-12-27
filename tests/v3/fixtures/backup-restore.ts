import './backup-gates.ts';
import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {backupFileChunks} from '../../../src/services/v3/backup-browser.ts';
import {openBackupWriter} from '../../../src/services/v3/backup-capture.ts';
import {accountUiPreferences} from '../../../src/platform/v3/ui-preferences.ts';
import {noteDraftKey,parseNoteDraft,saveNoteDraft} from '../../../src/core/note-draft.ts';
import {canonical,uuid,TASK_NOTES_LIMIT} from '../../../src/core/v3/contracts.ts';
import {fullBackupSections} from '../../../src/core/v3/backup-registry.ts';
const id=(n:number)=>'46000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner=id(1),scope=canonical([id(2),id(3),'1']);
const result=document.getElementById('recovery-result')!;
let phase='';
async function withStore<T>(work:(store:Awaited<ReturnType<typeof openV3IndexedDB>>)=>Promise<T>){
 const store=await openV3IndexedDB(owner);try{return await work(store)}finally{store.close()}
}
async function start(key:string,mode:string){
 const file=(document.getElementById('restore-file') as HTMLInputElement).files?.[0];if(!file)throw Error('missing fixture file');
 result.textContent='running';phase='';
 try{
  const root=await withStore(async store=>{
   async function* input(){for await(const chunk of backupFileChunks(file!)){if(mode==='close-tab'&&phase==='batch'){result.textContent='interrupted-at-batch';await new Promise<void>(()=>{})}yield chunk}}
   return createIsolatedRecovery(store).restore(key,input(),{checkpoint(p){phase=p;if(p===mode)throw Error('simulated renderer interruption '+p)}});
  });result.textContent=JSON.stringify({published:root.id});
 }catch(e){result.textContent='ERROR '+String(e)}
}
const draftBase='文'.repeat(100000),draftText='🧠'.repeat(100000);
const api={
 async retainDraft(){
  const writer=await openBackupWriter(owner);
  try{
   saveNoteDraft(accountUiPreferences(owner,localStorage,writer.assertHeld),id(12),draftBase,draftText,'2026-12-05T00:00:00.000Z',TASK_NOTES_LIMIT);
  }finally{await writer.close()}
 },
 reserve:()=>withStore(store=>createIsolatedRecovery(store).reserve()),
 start,
 async status(key:string){return withStore(async store=>{
  const recovery=createIsolatedRecovery(store),opened=await recovery.open(key),list=await recovery.list();
  const current=await store.transact(scope,'readonly',t=>t.scan(''));
  if(!opened)return {published:false,roots:list.roots.length,current};
  let records=0;for(const s of fullBackupSections)for await(const _r of opened.records(s))records++;
  const hashes:string[]=[];for(const n of [20,21]){
   const parts:Uint8Array<ArrayBuffer>[]=[];for await(const b of opened.attachment(uuid(id(n),'entity')))parts.push(b.slice());
   const hash=await crypto.subtle.digest('SHA-256',await new Blob(parts).arrayBuffer());hashes.push(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''));
  }
  let syncRejected=false;try{await opened.sync()}catch{syncRejected=true}
  const draft=parseNoteDraft(await opened.preference(noteDraftKey(id(12))),TASK_NOTES_LIMIT);
  const draftMatches=draft?.base===draftBase&&draft.text===draftText;
  return {published:true,roots:list.roots.length,current,records,draftMatches,visible:opened.root.visible,indexes:await opened.indexMaintenanceStatus(),pending:(await opened.syncState()).pendingCount,nextPush:await opened.nextPush(),hashes,theme:await opened.preference('theme'),syncRejected};
 })},
 cleanup:(key:string)=>withStore(async store=>{
  const recovery=createIsolatedRecovery(store);await recovery.cleanup(key);await recovery.cleanup(key);
  return store.transact('backup-restore-generation:'+key,'readonly',t=>t.scan(''));
 }),
};
(window as unknown as {recoveryFixture:typeof api}).recoveryFixture=api;
