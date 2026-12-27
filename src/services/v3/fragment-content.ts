import {uuid,validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow} from '../../core/v3/contracts.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import {fragmentIds,fragmentRowKey,fragmentRows,newFragment} from './fragment-stage.ts';
import type {FragmentProgress} from './fragment-stage.ts';
import type {RecordTransaction} from './record-store.ts';

export const fragmentError={
 'fragment-extra-identity':'invalid staged change index size',
 'fragment-identity-count-mismatch':'invalid staged change index size',
 'fragment-identity-mismatch':'invalid staged change identity',
 'fragment-offset-mismatch':'invalid staged change order',
 'fragment-row-invalid':'invalid staged change row',
 'fragment-row-count-mismatch':'fragment stage mismatch',
 'fragment-byte-mismatch':'fragment stage byte mismatch',
};
type Issue=keyof typeof fragmentError;
type Positions={issue:Issue}|{issue:null;owners:EntityId[]};

// One frame has at most 1,000 IDs. Each index value is a position, not a
// body. Exact count and unique positions prove that there are no gaps.
async function readPositions(t:RecordTransaction,count:number):Promise<Positions>{
 const entries=await t.scan(fragmentIds,count+1);
 if(entries.length>count)return {issue:'fragment-extra-identity'};
 if(entries.length<count)return {issue:'fragment-identity-count-mismatch'};
 const owners=new Array<EntityId>(count);
 let previous=fragmentIds;
 for(const [k,raw] of entries){
  const n=Number(raw);
  if(k<=previous||!k.startsWith(fragmentIds)||!Number.isSafeInteger(n)||String(n)!==raw||n<0||n>=count||owners[n]!==undefined){
   return {issue:'fragment-identity-mismatch'};
  }
  try{owners[n]=uuid(k.slice(fragmentIds.length),'entity')}catch{return {issue:'fragment-identity-mismatch'}}
  previous=k;
 }
 return {issue:null,owners};
}

export async function checkFragmentAppend(t:RecordTransaction,offset:number,changes:readonly EntityRow[]){
 const ids=new Set(changes.map(row=>row.id));
 if(ids.size!==changes.length)throw Error('duplicate change');
 const after=offset===0?undefined:fragmentRowKey(offset-1);
 const [tail,index]=await Promise.allSettled([t.scan(fragmentRows,1,after),checkIdentities(t,offset,ids)]);
 if(tail.status==='rejected')throw tail.reason;
 if(index.status==='rejected')throw index.reason;
 if(tail.value.length)throw Error('duplicate change');
}

async function checkIdentities(t:RecordTransaction,offset:number,ids:ReadonlySet<EntityId>){
 // Never re-read the entire directory for a long sequence of tiny pages.
 // Ten full pages cover the largest frame allowed by the protocol.
 if(offset<=10*ids.size){
  const positions=await readPositions(t,offset);
  if(positions.issue!==null)throw Error(fragmentError[positions.issue]);
  if(positions.owners.some(id=>ids.has(id)))throw Error('duplicate change');
 }else{
  for(const id of ids)if(await t.get(fragmentIds+id)!==undefined)throw Error('duplicate change');
 }
}

// Partial inspections and complete assembly have identical integrity checks.
// Only the assembler retains bodies after each page.
export async function checkFragmentContent(
 t:RecordTransaction,p:FragmentProgress,accept?:(row:EntityRow)=>void,
):Promise<{checked:number;issue:Issue|null}>{
 const positions=await readPositions(t,p.offset);
 if(positions.issue!==null)return {checked:0,issue:positions.issue};
 let bytes=newFragment(p.workspaceId,{...p,status:'fragment-required'}).bytes;
 let after:string|undefined,checked=0;
 for(;;){
  const limit=Math.min(32,p.offset+1-checked);
  const page=await t.scan(fragmentRows,limit,after);
  if(page.length>limit)return {checked,issue:'fragment-offset-mismatch'};
  for(const [k,raw] of page){
   if(checked>=p.offset||k!==fragmentRowKey(checked))return {checked,issue:'fragment-offset-mismatch'};
   let row:unknown;
   try{row=JSON.parse(raw);validateRow(row,p.workspaceId)}catch{return {checked,issue:'fragment-row-invalid'}}
   if(row.id!==positions.owners[checked])return {checked,issue:'fragment-identity-mismatch'};
   bytes+=jsonBytes(row)+(checked?1:0);
   checked++;after=k;
   if(bytes>p.bytes)return {checked,issue:'fragment-byte-mismatch'};
   accept?.(row);
  }
  if(page.length<limit)break;
 }
 if(checked!==p.offset)return {checked,issue:'fragment-row-count-mismatch'};
 if(bytes!==p.bytes)return {checked,issue:'fragment-byte-mismatch'};
 return {checked,issue:null};
}
