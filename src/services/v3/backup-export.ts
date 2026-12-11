import {canonical,uuid} from '../../core/v3/contracts.ts';
import {backupRecordFamilies,backupPreferenceKeys,backupSections,classifyBackupRecord,validateBackupRecord} from '../../core/v3/backup-registry.ts';
import type {BackupRecord,BackupSection,BackupSource} from '../../core/v3/backup-registry.ts';
import {backupHeader,exportBackup} from './backup-codec.ts';
import {activeImage,imageTransaction} from './image-generation.ts';
import type {RecordStore} from './record-store.ts';

// Infrastructure only: caller must provide a genuinely exclusive capture lease
// covering every writer, including external preference and attachment stores.
// Do not expose as full backup until those adapters and durable fence exist.
export interface BackupCaptureLease{
 run<T>(work:(assertHeld:()=>Promise<void>)=>Promise<T>):Promise<T>;
}
export type BackupExternalSource={
 preferences:()=>AsyncIterable<BackupRecord>;
 attachmentMetadata:()=>AsyncIterable<BackupRecord>;
};
export async function exportLocalBackup(store:RecordStore,source:BackupSource,lease:BackupCaptureLease,external:BackupExternalSource,backupId:string,createdAt:string,sink:(chunk:Uint8Array)=>Promise<void>,signal?:AbortSignal){
 const header=backupHeader(source,backupId,createdAt),scope=canonical([source.workspaceId,source.deviceId,source.generation]);
 return lease.run(async assertHeld=>{
  await assertHeld();
  const initial=await store.transact(scope,'readonly',async t=>({image:await activeImage(t),meta:await t.get('meta')}));
  if(initial.meta===undefined)throw Error('backup requires initialized workspace');
  const meta=JSON.parse(initial.meta);
  validateBackupRecord('metadata',{key:'meta',kind:'metadata',payload:meta},source);
  const checked=async<T>(fn:Parameters<RecordStore['transact']>[2])=>{
   signal?.throwIfAborted();await assertHeld();
   return store.transact(scope,'readonly',async t=>{
    if(await activeImage(t)!==initial.image||await t.get('meta')!==initial.meta)throw Error('backup capture changed');
    return fn(t) as Promise<T>;
   });
  };
  // Audit every physical key, including unknown families. Active image keys
  // must themselves be classified; retired/staged images are excluded.
  let after:string|undefined;
  for(;;){
   const page=await checked<readonly (readonly [string,string])[]>(t=>t.scan('',1,after));
   if(!page.length)break;
   for(const [k] of page){
    if(k.startsWith('image:')){
     const parts=k.split(':');uuid(parts[1],'image');
     if(parts[1]===initial.image)classifyBackupRecord(parts.slice(2).join(':'));
    }else classifyBackupRecord(k);
   }
   after=page[page.length-1][0];
  }
  async function* records(section:BackupSection):AsyncIterable<BackupRecord>{
   if(section==='preferences'){yield* external.preferences();return}
   if(section==='attachment-metadata'){yield* external.attachmentMetadata();return}
   const family=Object.entries(backupRecordFamilies).find(([,s])=>s===section)?.[0];
   if(!family)throw Error('unregistered section');
   let cursor:string|undefined;
   // Single-record reads bound memory even for unusually large history frames.
   for(;;){
    const page=await checked<readonly (readonly [string,string])[]>(t=>imageTransaction(t,initial.image).scan(family,1,cursor));
    if(!page.length)return;
    const [key,raw]=page[0];if(classifyBackupRecord(key)!==section)return;
    const payload=JSON.parse(raw),kind=section==='confirmed'||section==='visible'||section==='prediction'?payload.kind:section;
    yield {key,kind,payload};cursor=key;
   }
  }
  return exportBackup(header,records,sink,async()=>{await checked(async()=>undefined);await assertHeld()},signal);
 });
}
// Use only with an already isolated, frozen preference adapter. Values are
// kept verbatim, including the difference between unset and empty string.
export async function* backupPreferences(read:(key:string)=>string|null,draftKeys:readonly string[]=[]):AsyncIterable<BackupRecord>{
 for(const key of [...new Set([...backupPreferenceKeys,...draftKeys])].sort()){
  const payload=read(key);if(payload!==null)yield {key,kind:'preference',payload};
 }
}
export const localBackupSections=backupSections;
