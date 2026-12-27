import {canonical,counter,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {activeImage,activeImageKey,retiredImageKey,imagePrefix,imagePrefixes,imageTransaction} from './image-generation.ts';
import {derivedStageCount,derivedVersion,invalidateDerived,markImageIndexesReady} from './index-lifecycle.ts';
import {get,key,put} from './record-json.ts';
import type {RecordTransaction,ScopedTransaction} from './record-store.ts';
import {advanceSnapshot,checkSnapshotManifest,checkSnapshotProgress,snapshotMeta,snapshotRows} from './snapshot-stage.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import {validateStagedImage} from './snapshot-validation.ts';
import type {SnapshotManifest,SnapshotPage} from './transport.ts';
import {insertImageBatch,wallet} from './view-projection.ts';

type ImageMeta={cursor:Cursor;viewVersion:Cursor};
type Storage<M extends ImageMeta>={
 readRaw:ScopedTransaction;
 writeRaw:ScopedTransaction;
 meta:(t:RecordTransaction)=>Promise<M>;
 clearFragment:(t:RecordTransaction)=>Promise<void>;
 priorMeta:(t:RecordTransaction,cursor:Cursor)=>Promise<M|null>;
 finishBootstrap:(t:RecordTransaction,cursor:Cursor,old:M|null,retired:EntityRow[])=>Promise<void>;
};

export function createSnapshotStore<M extends ImageMeta>(
 space:WorkspaceId,{readRaw,writeRaw,meta,clearFragment,priorMeta,finishBootstrap}:Storage<M>,
){
 async function readSnapshot(t:RecordTransaction){
  const p=await get<unknown>(t,snapshotMeta);
  if(p===undefined){
   if((await t.scan(snapshotRows,1)).length)throw Error('orphan snapshot stage');
   return null;
  }
  checkSnapshotProgress(p,space);
  if(await activeImage(t)===p.snapshotId)throw Error('snapshot points to active image');
  return p;
 }

 async function matchSnapshot(t:RecordTransaction,expected:SnapshotProgress){
  const current=await readSnapshot(t);
  if(!current||canonical(current)!==canonical(expected))throw Error('snapshot stage changed');
  if(await t.get(retiredImageKey)!==undefined)throw Error('invalid retired image state');
  return current;
 }

 async function clearLegacySnapshot(t:RecordTransaction){
  let after:string|undefined;
  for(;;){
   const page=await t.scan(snapshotRows,100,after);
   for(const [k] of page){
    if(!k.startsWith(snapshotRows)||k<=(after??snapshotRows))throw Error('invalid legacy snapshot key');
    await t.remove(k);after=k;
   }
   if(page.length<100)return;
  }
 }

 async function retireCandidate(t:RecordTransaction,p:SnapshotProgress){
  if(await t.get(retiredImageKey)!==undefined||await activeImage(t)===p.snapshotId)throw Error('invalid retired image state');
  await put(t,retiredImageKey,p.snapshotId);
  await t.remove(snapshotMeta);
  await clearLegacySnapshot(t);
 }

 // Always recheck both pointers in the transaction that deletes each batch.
 async function collectRetired(maxBatches=Infinity){
  for(let batch=0;batch<maxBatches;batch++){
   const more=await writeRaw(async t=>{
    const raw=await t.get(retiredImageKey);if(raw===undefined)return false;
    const value:unknown=JSON.parse(raw),active=await activeImage(t);
    const id=value===null?null:uuid(value,'retired image');
    if(id===active)throw Error('cannot reclaim active image');
    const p=await readSnapshot(t);
    if(id!==null&&p?.snapshotId===id)throw Error('cannot reclaim staged image');
    for(const prefix of id===null?imagePrefixes:[imagePrefix(id)]){
     const page=await t.scan(prefix,100);
     if(page.length>100)throw Error('invalid retired image batch');
     for(const [k] of page){
      if(!k.startsWith(prefix))throw Error('invalid retired image key');
      await t.remove(k);
     }
     if(page.length)return true;
    }
    await t.remove(retiredImageKey);
    return false;
   });
   if(!more)return;
  }
 }

 async function bestEffortCollect(maxBatches=Infinity){
  try{await collectRetired(maxBatches)}catch{/* keep the durable marker for the next attempt */}
 }

 async function maintainLocalImages(){
  try{if(await readRaw(t=>t.get(retiredImageKey))!==undefined)await bestEffortCollect(4)}
  catch{/* a maintenance failure cannot prevent opening the live image */}
 }

 async function replaceCurrent(apply:(current:RecordTransaction)=>Promise<void>){
  await collectRetired();
  await writeRaw(async t=>{
   const current=imageTransaction(t,await activeImage(t));
   await apply(current);
   await clearFragment(current);
   const p=await readSnapshot(t);
   if(p)await retireCandidate(t,p);
  });
  await bestEffortCollect();
 }

 async function snapshotProgress(){
  await collectRetired();
  return writeRaw(async t=>{
   const p=await readSnapshot(t);
   // Pre-release stages held flat rows. Restart only those older downloads.
   if(p&&await imageTransaction(t,p.snapshotId).get('wallet:balance')===undefined){
    if((await t.scan(imagePrefix(p.snapshotId),1)).length||p.count>0&&!(await t.scan(snapshotRows,1)).length)throw Error('invalid snapshot image');
    await clearLegacySnapshot(t);await t.remove(snapshotMeta);return null;
   }
   return p;
  });
 }

 async function beginSnapshot(input:SnapshotManifest){
  const m=structuredClone(input);
  checkSnapshotManifest(m,space,counter('0','cursor'));
  await collectRetired();
  return writeRaw(async t=>{
   if(await readSnapshot(t)||await activeImage(t)===m.snapshotId||await t.get(retiredImageKey)!==undefined
    ||(await t.scan(imagePrefix(m.snapshotId),1)).length)throw Error('snapshot stage already exists');
   if(await t.get('meta')!==undefined&&BigInt(m.cursor)<BigInt((await meta(t)).cursor))throw Error('stale snapshot');
   const p:SnapshotProgress={...m,count:0,bytes:0,afterId:null,complete:false};
   const candidate=imageTransaction(t,m.snapshotId);
   await put(candidate,'wallet:balance',0);
   await markImageIndexesReady(candidate);
   await put(candidate,derivedStageCount,0);
   await put(t,snapshotMeta,p);
   return p;
  });
 }

 async function appendSnapshot(expected:SnapshotProgress,input:SnapshotPage){
  const checkpoint=structuredClone(expected),page=structuredClone(input);
  return writeRaw(async t=>{
   const current=await matchSnapshot(t,checkpoint),next=advanceSnapshot(current,page);
   if(page.status!=='ok'||current.complete&&page.rows.length)throw Error('invalid snapshot append');
   const candidate=imageTransaction(t,current.snapshotId);
   const balance=await wallet(candidate);
   // advanceSnapshot guarantees strictly increasing IDs. Both ranges
   // beyond the checkpoint must be empty before we insert the whole page.
   for(const prefix of ['confirmed:','view:']){
    const after=current.afterId===null?undefined:key(prefix,current.afterId);
    if((await candidate.scan(prefix,1,after)).length)throw Error('duplicate staged row');
   }
   const updated=await insertImageBatch(candidate,page.rows,balance);
   if(updated!==balance)await put(candidate,'wallet:balance',updated);
   if(await candidate.get(derivedStageCount)===JSON.stringify(current.count))await put(candidate,derivedStageCount,next.count);
   else await candidate.remove(derivedStageCount);
   await put(t,snapshotMeta,next);
   return next;
  });
 }

 async function discardSnapshot(expected:SnapshotProgress){
  const checkpoint=structuredClone(expected);
  await collectRetired();
  await writeRaw(async t=>retireCandidate(t,await matchSnapshot(t,checkpoint)));
  await bestEffortCollect();
 }

 async function publishSnapshot(expected:SnapshotProgress){
  const checkpoint=structuredClone(expected);
  await writeRaw(async t=>{
   const p=await matchSnapshot(t,checkpoint);
   if(!p.complete)throw Error('incomplete snapshot stage');
   const prior=await activeImage(t),candidate=imageTransaction(t,p.snapshotId);
   await wallet(candidate);
   const current=imageTransaction(t,prior),old=await priorMeta(current,p.cursor);
   const retired=await validateStagedImage(candidate,p,old?{current,exact:old.cursor===p.cursor}:undefined);
   // The history and outbox are shared. Rebase, publication and the cursor
   // change are committed together, before reclaiming any old records.
   await finishBootstrap(candidate,p.cursor,old,retired);
   if(await candidate.get(derivedStageCount)!==JSON.stringify(p.count))await invalidateDerived(candidate);
   await candidate.remove(derivedStageCount);
   await put(candidate,derivedVersion,(await meta(candidate)).viewVersion);
   await clearFragment(t);
   await put(t,activeImageKey,p.snapshotId);
   await put(t,retiredImageKey,prior);
   await t.remove(snapshotMeta);
  });
  await bestEffortCollect();
 }
 return {maintainLocalImages,replaceCurrent,snapshotProgress,beginSnapshot,appendSnapshot,discardSnapshot,publishSnapshot};
}
