import {canonical,uuid} from '../../core/v3/contracts.ts';
import {backupRecordFamilies,backupPreferenceKeys,backupSections,classifyBackupRecord,validateBackupRecord} from '../../core/v3/backup-registry.ts';
import type {BackupRecord,BackupSection,BackupSource} from '../../core/v3/backup-registry.ts';
import {attachmentChunks} from './backup-validation.ts';
import type {BackupValidationStage} from './backup-validation.ts';
import type {AttachmentRow} from '../../core/v3/contracts.ts';
import {backupHeader,exportBackup,inspectBackup} from './backup-codec.ts';
import {activeImage,imageTransaction} from './image-generation.ts';
import {capacityPlan,checkBackupCapacity,utf8Bytes} from './backup-capacity.ts';
import type {CapacityEstimate} from './backup-capacity.ts';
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
export async function exportLocalBackup(store:RecordStore,source:BackupSource,lease:BackupCaptureLease,external:BackupExternalSource,backupId:string,createdAt:string,sink:(chunk:Uint8Array)=>Promise<void>,signal?:AbortSignal,full?:{stage:BackupValidationStage;readAttachment:(row:AttachmentRow)=>Promise<Blob|undefined>;capacity?:CapacityEstimate}){
 const scope=canonical([source.workspaceId,source.deviceId,source.generation]);
 return lease.run(async assertHeld=>{
  await assertHeld();
  const initial=await store.transact(scope,'readonly',async t=>({image:await activeImage(t),meta:await t.get('meta'),hasResolution:(await t.scan('conflict-resolution:',1)).length>0||(await t.scan('conflict-audit:',1)).length>0}));
  if(initial.hasResolution&&!full)throw Error('conflict processing requires full backup');
  const header=backupHeader(source,backupId,createdAt,full?(initial.hasResolution?'full-local-v2':'full-local-v1'):'logical-metadata-v1');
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
  let after:string|undefined,archiveBytes=16384;
  for(;;){
   const page=await checked<readonly (readonly [string,string])[]>(t=>t.scan('',1,after));
   if(!page.length)break;
   for(const [k,raw] of page){
    if(full?.capacity){
     archiveBytes+=utf8Bytes(k)+utf8Bytes(raw)+256;
     const key=k.startsWith('image:')?k.split(':').slice(2).join(':'):k;
     if(/^(confirmed|view|prediction):/.test(key)){const row=JSON.parse(raw);if(row.kind==='attachment'&&Number.isSafeInteger(row.size)&&row.size>=0)archiveBytes+=Math.ceil(row.size/3)*4+Math.ceil(row.size/262144)*512+512;}
    }
    if(k.startsWith('image:')){
     const parts=k.split(':');uuid(parts[1],'image');
     if(parts[1]===initial.image)classifyBackupRecord(parts.slice(2).join(':'));
    }else classifyBackupRecord(k);
   }
   after=page[page.length-1][0];
  }
  async function* records(section:BackupSection):AsyncIterable<BackupRecord>{
   if(section==='preferences'){yield* external.preferences();return}
   if(section==='attachment-metadata'){if(full){for await(const row of full.stage.manifests())yield {key:row.id,kind:'attachment',payload:row}}else yield* external.attachmentMetadata();return}
   if(section==='attachment-binary'){if(!full)throw Error('full backup required');for await(const row of full.stage.manifests()){await assertHeld();yield* attachmentChunks(row,await full.readAttachment(row))}return}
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
  const capacity=full?.capacity?await (async()=>{
   for await(const r of external.preferences())archiveBytes+=utf8Bytes(canonical(r))+256;
   return checkBackupCapacity(capacityPlan('backup',archiveBytes),full.capacity!);
  })():undefined;
  async function* staged(section:BackupSection){for await(const r of records(section)){if(full){validateBackupRecord(section,r,source);await full.stage.stage(section,r)}yield r}}
  return {...await exportBackup(header,staged,sink,async()=>{if(full)await full.stage.verify(source);await checked(async()=>undefined);await assertHeld()},signal),capacity};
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

export async function inspectFullBackup(chunks:AsyncIterable<Uint8Array>,stage:BackupValidationStage,signal?:AbortSignal){
 const result=await inspectBackup(chunks,stage.stage,signal,h=>stage.verify(h.source));
 if(result.header.profile==='logical-metadata-v1')throw Error('not a full backup');return result;
}
