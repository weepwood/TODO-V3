import {canonical,validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {businessKey,walletContribution} from '../../core/v3/life-domain.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import type {RecordTransaction} from './record-store.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';

export const snapshotError={
 'snapshot-row-invalid':'invalid staged entity',
 'snapshot-row-count-mismatch':'snapshot stage mismatch',
 'snapshot-view-mismatch':'snapshot view mismatch',
 'snapshot-business-index-mismatch':'duplicate business identity or invalid index',
 'snapshot-byte-mismatch':'snapshot stage exceeds manifest',
 'snapshot-checkpoint-mismatch':'snapshot stage mismatch',
 'snapshot-wallet-mismatch':'snapshot wallet mismatch',
};
type Result={checked:number;issue:keyof typeof snapshotError|null};

function decode(raw:string,space:WorkspaceId){
 try{
  const row:unknown=JSON.parse(raw);
  validateRow(row,space);
  return row;
 }catch{return null}
}

function matchingView(view:readonly [string,string]|undefined,raw:string,row:EntityRow){
 if(!view||view[0]!=='view:'+row.id)return false;
 if(view[1]===raw)return true;
 const other=decode(view[1],row.workspaceId);
 return other!==null&&canonical(other)===canonical(row);
}

function ownedBy(raw:string|undefined,id:EntityId){
 if(raw===undefined)return false;
 try{return JSON.parse(raw)===id}catch{return false}
}

// A candidate has not replayed local operations yet. The view and confirmed
// rows must match in both directions, including the tail of a full page.
// Diagnostics also inspect partially downloaded candidates, where references
// may not have arrived yet. Only publication supplies the graph visitor.
export async function checkSnapshotContent(
 t:RecordTransaction,p:SnapshotProgress,balance:number,visit?:(row:EntityRow)=>Promise<void>,
):Promise<Result>{
 let last:EntityId|null=null,bytes=0,checked=0,points=0;
 for(;;){
  const confirmed=await t.scan('confirmed:',32,last===null?undefined:'confirmed:'+last);
  const views=await t.scan('view:',32,last===null?undefined:'view:'+last);
  if(confirmed.length>32)return {checked,issue:'snapshot-row-invalid'};
  for(let i=0;i<confirmed.length;i++){
   const [k,raw]=confirmed[i],row=decode(raw,p.workspaceId);
   if(!row||k!=='confirmed:'+row.id||last!==null&&row.id<=last)return {checked,issue:'snapshot-row-invalid'};
   if(checked>=p.count)return {checked,issue:'snapshot-row-count-mismatch'};
   if(!matchingView(views[i],raw,row))return {checked,issue:'snapshot-view-mismatch'};
   const business=businessKey(row);
   if(business!==null&&(!ownedBy(await t.get('confirmed-business:'+business),row.id)
    ||!ownedBy(await t.get('view-business:'+business),row.id)))return {checked,issue:'snapshot-business-index-mismatch'};
   points+=walletContribution(row);
   if(!Number.isSafeInteger(points))return {checked,issue:'snapshot-wallet-mismatch'};
   bytes+=jsonBytes(row)+2;
   checked++;last=row.id;
   if(bytes>p.bytes)return {checked,issue:'snapshot-byte-mismatch'};
   if(visit)await visit(row);
  }
  if(views.length!==confirmed.length)return {checked,issue:'snapshot-view-mismatch'};
  if(confirmed.length<32)break;
 }
 if(checked!==p.count)return {checked,issue:'snapshot-row-count-mismatch'};
 if(bytes!==p.bytes||last!==p.afterId)return {checked,issue:'snapshot-checkpoint-mismatch'};
 if(points!==balance)return {checked,issue:'snapshot-wallet-mismatch'};
 return {checked,issue:null};
}
