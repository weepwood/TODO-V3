import {canonical,retiredKind} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {checkImmutable} from './entity-continuity.ts';
import {checkEntityRecord} from './entity-record.ts';
import type {RecordTransaction} from './record-store.ts';

type Lookup=(id:EntityId)=>Promise<EntityRow|undefined>;
export type PriorImage={current:RecordTransaction;exact:boolean};

async function* previousRows(t:RecordTransaction,space:WorkspaceId){
 let after:string|undefined;
 for(;;){
  const page=await t.scan('confirmed:',32,after);
  if(page.length>32)throw Error('invalid confirmed page size');
  for(const [k,raw] of page){
   if(after!==undefined&&k<=after)throw Error('invalid confirmed row order');
   after=k;
   yield checkEntityRecord(JSON.parse(raw),k,space,'confirmed:');
  }
  if(page.length<32)return;
 }
}

function missing(exact:boolean):never{
 throw Error(exact?'divergent bootstrap':'bootstrap loses confirmed data');
}

// Identical cursors require the exact same image. A newer snapshot can add
// rows but cannot drop a previous identity, change its history or roll it back.
async function checkReplacement(
 previous:EntityRow,next:EntityRow|undefined,exact:boolean,lookup:Lookup,retired:EntityRow[],
){
 if(!next||next.id!==previous.id)missing(exact);
 if(next.revision===previous.revision){
  if(canonical(next)!==canonical(previous))missing(exact);
  return;
 }
 if(exact||BigInt(next.revision)<BigInt(previous.revision)
  ||next.kind!==previous.kind&&retiredKind(next.kind)!==previous.kind)missing(exact);
 checkImmutable(previous,next,true);
 if(retiredKind(next.kind)===previous.kind&&(previous.kind==='reminder'||previous.kind==='field-value')
  &&(await lookup(previous.taskId))?.kind!=='task-tombstone')throw Error('child retirement requires parent retirement');
 if(next.kind==='task-tombstone'&&previous.kind==='task')retired.push(next);
}

export async function compareBootstrap(space:WorkspaceId,{current,exact}:PriorImage,rows:ReadonlyMap<EntityId,EntityRow>){
 const retired:EntityRow[]=[];
 let count=0;
 const lookup:Lookup=async id=>rows.get(id);
 for await(const previous of previousRows(current,space)){
  await checkReplacement(previous,rows.get(previous.id),exact,lookup,retired);
  count++;
 }
 if(exact&&count!==rows.size)missing(true);
 return retired;
}

// The staged validator already visits the candidate in strict ID order.
// Match it against a single forward cursor over the previous image.
export async function compareStagedImage(space:WorkspaceId,{current,exact}:PriorImage,lookup:Lookup){
 const retired:EntityRow[]=[];
 const previous=previousRows(current,space);
 let head=await previous.next();
 async function accept(row:EntityRow){
  if(head.done||row.id<head.value.id){
   if(exact)missing(true);
   return;
  }
  await checkReplacement(head.value,row,exact,lookup,retired);
  head=await previous.next();
 }
 function finish(){
  if(!head.done)missing(exact);
  return retired;
 }
 return {accept,finish};
}
