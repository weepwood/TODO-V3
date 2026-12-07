import {canonical,counter,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {Cursor,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import {businessKey} from '../../core/v3/life-domain.ts';
import {activeImageKey,retiredImageKey,imageTransaction} from './image-generation.ts';
import {checkFragmentProgress,fragmentMeta,fragmentRows,fragmentIds,fragmentRowKey,newFragment} from './fragment-stage.ts';
import type {FragmentProgress} from './fragment-stage.ts';
import {checkSnapshotProgress,snapshotMeta,snapshotRows} from './snapshot-stage.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import type {RecordTransaction} from './record-store.ts';

type State='absent'|'partial'|'complete'|'legacy'|'invalid'|'stale';
type StageReport={state:State;checked:number;expected:number|null;issues:string[]};
const report=(state:State,checked=0,expected:number|null=null,issues:string[]=[]):StageReport=>({state,checked,expected,issues});
const invalid=(code:string,checked=0,expected:number|null=null)=>report('invalid',checked,expected,[code]);
function rowFrom(raw:string|undefined,space:WorkspaceId):EntityRow|null{
 try{const row:unknown=JSON.parse(raw??'null');validateRow(row,space);return row}catch{return null}
}
function pointer(raw:string|undefined,allowNull:boolean){
 if(raw===undefined)return {valid:true,id:null,present:false};
 try{const value:unknown=JSON.parse(raw);return {valid:true,id:value===null&&allowNull?null:uuid(value,'image'),present:true}}catch{return {valid:false,id:null,present:true}}
}
async function fragment(t:RecordTransaction,space:WorkspaceId,cursor:Cursor|null):Promise<StageReport>{
 const raw=await t.get(fragmentMeta);
 if(raw===undefined)return (await t.scan(fragmentRows,1)).length||(await t.scan(fragmentIds,1)).length?invalid('orphan-fragment-records'):report('absent');
 let p:FragmentProgress;
 try{const value:unknown=JSON.parse(raw);checkFragmentProgress(value,space);p=value}catch{return invalid('fragment-checkpoint-invalid')}
 if(cursor===null)return invalid('fragment-without-live-header',0,p.offset);
 if(p.from!==cursor)return report('stale',0,p.offset,['fragment-cursor-mismatch']);
 let bytes=newFragment(space,{...p,status:'fragment-required'}).bytes,checked=0,after:string|undefined;
 for(;;){
  const page=await t.scan(fragmentRows,32,after);
  for(const [k,raw] of page){
   if(checked>=p.offset||k!==fragmentRowKey(checked))return invalid('fragment-offset-mismatch',checked,p.offset);
   const row=rowFrom(raw,space);if(!row)return invalid('fragment-row-invalid',checked,p.offset);
   if(await t.get(fragmentIds+row.id)!==JSON.stringify(checked))return invalid('fragment-identity-mismatch',checked,p.offset);
   bytes+=jsonBytes(row)+(checked?1:0);checked++;
   if(bytes>p.bytes)return invalid('fragment-byte-mismatch',checked,p.offset);
  }
  if(page.length<32)break;after=page.at(-1)![0];
 }
 if(checked!==p.offset)return invalid('fragment-row-count-mismatch',checked,p.offset);
 if(bytes!==p.bytes)return invalid('fragment-byte-mismatch',checked,p.offset);
 // Every row has one verified index entry, so a count detects extras.
 let indices=0;after=undefined;
 for(;;){
  const page=await t.scan(fragmentIds,32,after);indices+=page.length;
  if(indices>p.offset)return invalid('fragment-extra-identity',checked,p.offset);
  if(page.length<32)break;after=page.at(-1)![0];
 }
 if(indices!==p.offset)return invalid('fragment-identity-count-mismatch',checked,p.offset);
 return report(p.offset===p.total?'complete':'partial',checked,p.offset);
}
async function snapshot(t:RecordTransaction,space:WorkspaceId,cursor:Cursor|null,active:ReturnType<typeof pointer>,retired:ReturnType<typeof pointer>):Promise<StageReport>{
 const raw=await t.get(snapshotMeta),legacy=(await t.scan(snapshotRows,1)).length>0;
 if(raw===undefined)return legacy?invalid('orphan-legacy-snapshot'):report('absent');
 let p:SnapshotProgress;
 try{const value:unknown=JSON.parse(raw);checkSnapshotProgress(value,space);p=value}catch{return invalid('snapshot-checkpoint-invalid')}
 if(!active.valid||!retired.valid||active.id===p.snapshotId||retired.present&&retired.id===p.snapshotId)return invalid('snapshot-pointer-conflict',0,p.count);
 if(cursor!==null&&BigInt(p.cursor)<BigInt(cursor))return report('stale',0,p.count,['snapshot-cursor-behind-live']);
 const candidate=imageTransaction(t,p.snapshotId),wallet=await candidate.get('wallet:balance');
 if(wallet===undefined)return report(legacy?'legacy':'invalid',0,p.count,[legacy?'legacy-snapshot-layout':'snapshot-wallet-missing']);
 try{if(!Number.isSafeInteger(JSON.parse(wallet)))return invalid('snapshot-wallet-invalid',0,p.count)}catch{return invalid('snapshot-wallet-invalid',0,p.count)}
 if(legacy)return invalid('mixed-snapshot-layout',0,p.count);
 let after:string|undefined,last:string|null=null,checked=0,bytes=0;
 for(;;){
  const page=await candidate.scan('confirmed:',32,after);
  for(const [k,raw] of page){
   const row=rowFrom(raw,space);
   if(!row||k!=='confirmed:'+row.id||last!==null&&row.id<=last)return invalid('snapshot-row-invalid',checked,p.count);
   if(checked>=p.count)return invalid('snapshot-row-count-mismatch',checked,p.count);
   const view=rowFrom(await candidate.get('view:'+row.id),space);
   if(!view||canonical(view)!==canonical(row))return invalid('snapshot-view-mismatch',checked,p.count);
   const business=businessKey(row);
   if(business!==null&&await candidate.get('confirmed-business:'+business)!==JSON.stringify(row.id))return invalid('snapshot-business-index-mismatch',checked,p.count);
   bytes+=jsonBytes(row)+2;checked++;last=row.id;
   if(bytes>p.bytes)return invalid('snapshot-byte-mismatch',checked,p.count);
  }
  if(page.length<32)break;after=page.at(-1)![0];
 }
 if(checked!==p.count)return invalid('snapshot-row-count-mismatch',checked,p.count);
 if(bytes!==p.bytes||last!==p.afterId)return invalid('snapshot-checkpoint-mismatch',checked,p.count);
 return report(p.complete?'complete':'partial',checked,p.count);
}
// A consistent local read only. No network authorization, hash authenticity,
// full projection-index verification, repair, or guarantee of publishability.
export async function inspectStaging(t:RecordTransaction,space:WorkspaceId){
 const active=pointer(await t.get(activeImageKey),false),retired=pointer(await t.get(retiredImageKey),true);
 let cursor:Cursor|null=null,headerValid=true;
 const raw=await t.get('meta');
 if(raw!==undefined){try{const m=JSON.parse(raw);cursor=counter(m.cursor,'cursor')}catch{headerValid=false}}
 const issues:string[]=[];
 if(!headerValid)issues.push('live-cursor-invalid');
 if(!active.valid)issues.push('active-pointer-invalid');
 if(!retired.valid)issues.push('retired-pointer-invalid');
 if(retired.present&&retired.valid&&active.valid&&retired.id===active.id)issues.push('retired-pointer-aliases-live');
 if(active.present&&raw===undefined)issues.push('active-pointer-without-header');
 return {issues,fragment:await fragment(t,space,cursor),snapshot:await snapshot(t,space,cursor,active,retired)};
}
