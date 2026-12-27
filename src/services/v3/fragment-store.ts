import {canonical,validateCommit} from '../../core/v3/contracts.ts';
import type {Cursor,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {checkFragmentAppend,checkFragmentContent,fragmentError} from './fragment-content.ts';
import {get,put} from './record-json.ts';
import type {RecordTransaction,ScopedTransaction} from './record-store.ts';
import {
 advanceFragment,checkFragmentManifest,checkFragmentProgress,fragmentMeta,
 fragmentRows,fragmentIds,fragmentRowKey,matchFragmentManifest,newFragment,
} from './fragment-stage.ts';
import type {FragmentManifest,FragmentProgress} from './fragment-stage.ts';
import type {CommitFragment} from './transport.ts';

type Storage={
 read:ScopedTransaction;
 write:ScopedTransaction;
 meta:(t:RecordTransaction)=>Promise<{cursor:Cursor}>;
};

async function assemble(t:RecordTransaction,p:FragmentProgress){
 if(p.offset!==p.total)throw Error('incomplete fragment stage');
 const changes:EntityRow[]=[];
 const {issue}=await checkFragmentContent(t,p,row=>changes.push(row));
 if(issue)throw Error(fragmentError[issue]);
 const frame={workspaceId:p.workspaceId,from:p.from,to:p.to,changes};
 validateCommit(frame,p.workspaceId,p.from);
 return frame;
}

export function createFragmentStore(space:WorkspaceId,{read,write,meta}:Storage){
 async function readFragment(t:RecordTransaction){
  const p=await get<unknown>(t,fragmentMeta);
  if(p===undefined)return null;
  checkFragmentProgress(p,space);
  return p;
 }

 // Called inside the transaction publishing the authoritative image.
 async function clearFragment(t:RecordTransaction){
  const p=await readFragment(t);if(!p)return;
  for(let offset=0;offset<p.offset;offset++)await t.remove(fragmentRowKey(offset));
  for(const [k] of await t.scan(fragmentIds,1001)){
   if(!k.startsWith(fragmentIds))throw Error('invalid staged change key');
   await t.remove(k);
  }
  await t.remove(fragmentMeta);
 }

 async function matchProgress(t:RecordTransaction,expected:FragmentProgress){
  const p=await readFragment(t);
  if(!p||canonical(p)!==canonical(expected)||p.from!==(await meta(t)).cursor)throw Error('fragment stage changed');
  return p;
 }

 async function beginFragment(input:FragmentManifest){
  const manifest=structuredClone(input);
  return write(async t=>{
   checkFragmentManifest(manifest,(await meta(t)).cursor);
   const current=await readFragment(t);
   if(current){
    matchFragmentManifest(current,manifest);
    if(current.head===manifest.head)return current;
    const next={...current,head:manifest.head};await put(t,fragmentMeta,next);return next;
   }
   if((await t.scan(fragmentRows,1)).length||(await t.scan(fragmentIds,1)).length)throw Error('orphan fragment stage');
   const p=newFragment(space,manifest);await put(t,fragmentMeta,p);return p;
  });
 }

 async function appendFragment(expected:FragmentProgress,input:CommitFragment){
  const checkpoint=structuredClone(expected),page=structuredClone(input);
  return write(async t=>{
   const current=await matchProgress(t,checkpoint),next=advanceFragment(current,page);
   if(page.status!=='ok')throw Error('invalid commit fragment');
   await checkFragmentAppend(t,current.offset,page.changes);
   // Keys are unique and independent. Queue only a small window and
   // let all its writes finish before moving the durable checkpoint.
   for(let i=0;i<page.changes.length;i+=16){
    const batch=page.changes.slice(i,i+16);
    const writes=batch.map(async(row,j)=>{
     const offset=current.offset+i+j;
     await put(t,fragmentRowKey(offset),row);
     await put(t,fragmentIds+row.id,offset);
    });
    const failure=(await Promise.allSettled(writes)).find(r=>r.status==='rejected');
    if(failure)throw failure.reason;
   }
   await put(t,fragmentMeta,next);return next;
  });
 }

 async function stagedCommit(expected:FragmentProgress){
  const checkpoint=structuredClone(expected);
  return read(async t=>assemble(t,await matchProgress(t,checkpoint)));
 }
 return {beginFragment,appendFragment,stagedCommit,clearFragment};
}
