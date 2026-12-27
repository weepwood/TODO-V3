import {validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow} from '../../core/v3/contracts.ts';
import {directRelationshipError,entityReferences} from '../../core/v3/task-domain.ts';
import {createTaskReferenceGraph} from '../../core/v3/reference-graph.ts';
import {compareStagedImage} from './image-continuity.ts';
import type {PriorImage} from './image-continuity.ts';
import {confirmedReferenceReader} from './confirmed-references.ts';
import {businessKey} from '../../core/v3/life-domain.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import type {RecordTransaction} from './record-store.ts';

export async function validateStagedImage(t:RecordTransaction,p:SnapshotProgress,prior?:PriorImage){
 const lookup=confirmedReferenceReader(t,p.workspaceId);
 const comparison=prior?await compareStagedImage(p.workspaceId,prior,lookup):null;
 const graph=createTaskReferenceGraph();
 let after:string|undefined,bytes=0,count=0,last:EntityId|null=null;
 for(;;){
  const page=await t.scan('confirmed:',32,after);
  if(page.length>32)throw Error('invalid staged page size');
  for(const [k,raw] of page){
   const row:unknown=JSON.parse(raw);validateRow(row,p.workspaceId);
   if(k!=='confirmed:'+row.id||last!==null&&row.id<=last)throw Error('invalid staged entity');
   last=row.id;bytes+=jsonBytes(row)+2;count++;
   if(count>p.count||bytes>p.bytes)throw Error('snapshot stage exceeds manifest');
   const business=businessKey(row);
   // The prebuilt unique index is part of the candidate, and its ownership
   // must agree with every row (duplicate identities cannot both match).
   if(business!==null&&JSON.parse(await t.get('confirmed-business:'+business)??'null')!==row.id)throw Error('duplicate business identity or invalid index');
   const refs=new Map<EntityId,EntityRow>();
   for(const id of new Set(entityReferences(row))){
    const r=id===row.id?row:await lookup(id);if(r)refs.set(id,r);
   }
   const issue=directRelationshipError(row,id=>refs.get(id));if(issue)throw Error(issue);
   graph.add(row);
   if(comparison)await comparison.accept(row);
  }
  if(page.length<32)break;after=page.at(-1)![0];
 }
 if(count!==p.count||bytes!==p.bytes||last!==p.afterId)throw Error('snapshot stage mismatch');
 graph.check();
 return comparison?.finish()??[];
}
