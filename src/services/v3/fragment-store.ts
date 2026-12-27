import {canonical,uuid,validateCommit,validateRow} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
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

// One frame has at most 1,000 IDs. Their values are positions, not bodies.
// Requiring the complete bijection prevents gaps, duplicate slots and extras.
async function readPositions(t:RecordTransaction,total:number){
 const entries=await t.scan(fragmentIds,total+1);
 if(entries.length!==total)throw Error('invalid staged change index size');
 const owners=new Array<EntityId|undefined>(total);
 let previous=fragmentIds;
 for(const [k,raw] of entries){
  const offset=JSON.parse(raw);
  if(k<=previous||!k.startsWith(fragmentIds)||!Number.isSafeInteger(offset)||offset<0||offset>=total||owners[offset]!==undefined){
   throw Error('invalid staged change position');
  }
  owners[offset]=uuid(k.slice(fragmentIds.length),'entity');
  previous=k;
 }
 return owners;
}

async function assemble(t:RecordTransaction,p:FragmentProgress){
 if(p.offset!==p.total)throw Error('incomplete fragment stage');
 const owners=await readPositions(t,p.total),changes:EntityRow[]=[];
 let bytes=newFragment(p.workspaceId,{...p,status:'fragment-required'}).bytes;
 let after:string|undefined;
 for(;;){
  const limit=Math.min(32,p.total+1-changes.length);
  const page=await t.scan(fragmentRows,limit,after);
  if(page.length>limit)throw Error('invalid staged change page');
  for(const [k,raw] of page){
   const offset=changes.length;
   if(offset>=p.total||k!==fragmentRowKey(offset))throw Error('invalid staged change order');
   const row:unknown=JSON.parse(raw);
   validateRow(row,p.workspaceId);
   if(row.id!==owners[offset])throw Error('invalid staged change identity');
   bytes+=jsonBytes(row)+(offset?1:0);
   if(bytes>p.bytes)throw Error('fragment stage exceeds manifest');
   changes.push(row);after=k;
  }
  if(page.length<limit)break;
 }
 if(changes.length!==p.total||bytes!==p.bytes)throw Error('fragment stage mismatch');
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
   for(let i=0;i<page.changes.length;i++){
    const row=page.changes[i],k=fragmentRowKey(current.offset+i),idKey=fragmentIds+row.id;
    if(await t.get(k)!==undefined||await t.get(idKey)!==undefined)throw Error('duplicate change');
    await put(t,k,row);await put(t,idKey,current.offset+i);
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
