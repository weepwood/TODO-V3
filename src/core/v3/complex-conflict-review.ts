// Review-only disposition for conflict shapes that cannot safely be replayed
// as a local single-task edit. No sync command or entity mutation is implied.
import {canonical,counter,exact,instant,uuid,validText,nextCounter} from './contracts.ts';
import type {Command,Cursor,DeviceId,EntityId,EntityRow,OperationId,WorkspaceId} from './contracts.ts';
import {commandTargets,entityReferences} from './task-domain.ts';
export const complexCategories=['multi-entity','hard-tombstone','cross-list-move','attachment-reference'] as const;
export type ComplexCategory=typeof complexCategories[number];
export type ComplexReviewAudit={version:2;eventId:string;operationId:OperationId;actorDeviceId:DeviceId;workspaceId:WorkspaceId;at:string;basis:string;from:'unresolved';to:'ignored';viewVersion:Cursor;resultVersion:Cursor;evidenceSha256:string;choice:{kind:'retain-baseline'};categories:ComplexCategory[];comparisonSha256:string};
const maxReviewRows=512;
type Lookup=(id:EntityId)=>Promise<EntityRow|undefined>;
const normalized=(row:EntityRow|null)=>{if(!row)return null;const {workspaceId,...value}=row;return value};
export async function complexReview(command:Command,predictions:EntityRow[],remote:Lookup,current:Lookup,digest:(value:unknown)=>string){
 const targets=[...new Set(commandTargets(command))].sort();
 if(targets.length>maxReviewRows||predictions.length>maxReviewRows)throw Error('complex review budget exceeded');
 const local=new Map(predictions.map(row=>[row.id,row])),rows:{id:EntityId;local:EntityRow|null;remote:EntityRow|null;current:EntityRow|null}[]=[];
 const references=new Set<EntityId>();
 for(const id of targets){
  const l=local.get(id)??null,r=await remote(id)??null,c=await current(id)??null;
  rows.push({id,local:l,remote:r,current:c});
  for(const row of [l,r,c])if(row)for(const ref of entityReferences(row))if(!targets.includes(ref)){references.add(ref);if(targets.length+references.size>maxReviewRows)throw Error('complex review budget exceeded')}
 }
 const context:{id:EntityId;remote:EntityRow|null;current:EntityRow|null}[]=[];
 for(const id of [...references].sort())context.push({id,remote:await remote(id)??null,current:await current(id)??null});
 const all=[...rows.flatMap(r=>[r.local,r.remote]),...context.map(r=>r.remote)];
 const leaves=command.type==='transaction.apply'?command.commands:[command];
 const categories:ComplexCategory[]=complexCategories.filter(kind=>{
  if(kind==='multi-entity')return targets.length>1||predictions.length>1;
  if(kind==='hard-tombstone')return all.some(r=>r?.kind.endsWith('-tombstone'));
  if(kind==='cross-list-move')return rows.some(r=>r.local?.kind==='task'&&r.remote?.kind==='task'&&r.local.listId!==r.remote.listId)||leaves.some(c=>c.type==='task.organize'&&rows.some(r=>r.id===c.id&&r.remote?.kind==='task'&&r.remote.listId!==c.listId));
  return leaves.some(c=>c.type.startsWith('attachment.'))||all.some(r=>r?.kind==='attachment'||r?.kind==='attachment-tombstone');
 });
 const comparisonSha256=digest({categories,rows:rows.map(r=>({...r,current:normalized(r.current)})),context:context.map(r=>({...r,current:normalized(r.current)}))});
 return {categories,rows,context,comparisonSha256};
}
export function validateComplexReviewAudit(v:unknown):asserts v is ComplexReviewAudit{
 if(!exact(v,['version','eventId','operationId','actorDeviceId','workspaceId','at','basis','from','to','viewVersion','resultVersion','evidenceSha256','choice','categories','comparisonSha256'])||v.version!==2||v.from!=='unresolved'||v.to!=='ignored'||!instant(v.at)||!validText(v.basis,2000,true)||!exact(v.choice,['kind'])||v.choice.kind!=='retain-baseline'||!Array.isArray(v.categories)||!v.categories.length||canonical(v.categories)!==canonical(complexCategories.filter(c=>(v.categories as unknown[]).includes(c)))||typeof v.evidenceSha256!=='string'||! /^[a-f0-9]{64}$/.test(v.evidenceSha256)||typeof v.comparisonSha256!=='string'||! /^[a-f0-9]{64}$/.test(v.comparisonSha256))throw Error('invalid complex review audit');
 uuid(v.eventId,'decision');uuid(v.operationId,'operation');uuid(v.actorDeviceId,'device');uuid(v.workspaceId,'workspace');
 if(v.eventId===v.operationId||nextCounter(counter(v.viewVersion,'cursor'),'cursor')!==counter(v.resultVersion,'cursor'))throw Error('invalid complex review version');
}
