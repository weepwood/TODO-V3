import {canonical,exact,uuid,counter} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,WorkspaceId,DeviceId} from '../../core/v3/contracts.ts';
import {applySeriesRequest,checkSeriesBytes,historyFor,migrateSeriesImage,validateSeriesImage,SERIES_FORMAT,SERIES_EPOCH} from '../../core/v3/series-epoch3.ts';
import type {SeriesImage,SeriesRequest} from '../../core/v3/series-epoch3.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
const marker={format:SERIES_FORMAT,syncEpoch:SERIES_EPOCH,isolated:'series-prototype'};
const digest=(v:unknown)=>bytesToHex(sha256(new TextEncoder().encode(canonical(v))));
type Scope={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
// Explicitly test-only isolated host, never used by AccountRoot or transport.ts.
// Same namespace shape as the old repository, with an incompatible meta marker
// so a mistaken old host open fails closed instead of seeing an empty store.
export function isolatedSeriesEpoch3(store:RecordStore,scope:Scope,authorization:'synthetic-isolated'){
 if(authorization!=='synthetic-isolated')throw Error('isolated authorization required');
 const w=uuid(scope.workspaceId,'workspace');uuid(scope.deviceId,'device');counter(scope.generation,'revision');
 const namespace=canonical([w,scope.deviceId,scope.generation]);
 const read=async(t:RecordTransaction)=>{
  const m=await t.get('meta');if(m===undefined||canonical(JSON.parse(m))!==canonical(marker))throw Error('unsupported isolated series format');
  const raw=await t.get('series-epoch3-image');if(raw===undefined)throw Error('missing isolated series image');
  const image:unknown=JSON.parse(raw);validateSeriesImage(image,w);return image;
 };
 const init=(image:SeriesImage)=>store.transact(namespace,'readwrite',async t=>{
  if((await t.scan('',1)).length)throw Error('isolated target not empty');
  validateSeriesImage(image,w);if(!image.devices.some(d=>d.deviceId===scope.deviceId&&d.generation===scope.generation))throw Error('scope-or-generation-mismatch');
  await t.put('meta',canonical(marker));await t.put('series-epoch3-image',canonical(image));
 });
 const snapshot=()=>store.transact(namespace,'readonly',read);
 return {
  initialize:(rows:EntityRow[],devices:{deviceId:DeviceId;generation:string}[]=[{deviceId:scope.deviceId,generation:scope.generation}])=>init(migrateSeriesImage(w,devices,rows)),
  snapshot,
  history:(id:EntityId)=>store.transact(namespace,'readonly',async t=>historyFor(await read(t),id)),
  preview:(request:SeriesRequest)=>store.transact(namespace,'readonly',async t=>applySeriesRequest(await read(t),structuredClone(request)).receipt),
  // Simulated authority: all writes and receipt publication in one transaction.
  // Rejects stale proposals rather than rebasing or replaying them silently.
  apply:(request:SeriesRequest)=>{const q=structuredClone(request);return store.transact(namespace,'readwrite',async t=>{
   const before=await read(t),{image,receipt}=applySeriesRequest(before,q);
   if(image!==before)await t.put('series-epoch3-image',canonical(image));return receipt;
  })},
  export:async()=>{const image=await snapshot(),payload={format:'todo-v3-isolated-series',version:1,syncEpoch:SERIES_EPOCH,image};return canonical({...payload,sha256:digest(payload)})},
  restore:async(text:string)=>{
   if(typeof text!=='string'||text.length>4*1024*1024+1024)throw Error('series-isolation-byte-budget');
   const value:unknown=JSON.parse(text);
   if(!exact(value,['format','version','syncEpoch','image','sha256'])||value.format!=='todo-v3-isolated-series'||value.version!==1||value.syncEpoch!==SERIES_EPOCH||typeof value.sha256!=='string')throw Error('unsupported isolated series archive');
   const {sha256:hash,...payload}=value;checkSeriesBytes(value.image);
   if(digest(payload)!==hash)throw Error('series archive hash mismatch');
   validateSeriesImage(value.image,w);await init(value.image);
  }
 };
}
