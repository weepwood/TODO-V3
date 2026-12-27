import type {EntityId,EntityRow} from '../../core/v3/contracts.ts';
import {directRelationshipError,entityReferences} from '../../core/v3/task-domain.ts';
import {createTaskReferenceGraph} from '../../core/v3/reference-graph.ts';
import {compareStagedImage} from './image-continuity.ts';
import type {PriorImage} from './image-continuity.ts';
import {confirmedReferenceReader} from './confirmed-references.ts';
import {checkSnapshotContent,snapshotError} from './snapshot-content.ts';
import {wallet} from './view-projection.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import type {RecordTransaction} from './record-store.ts';

export async function validateStagedImage(t:RecordTransaction,p:SnapshotProgress,prior?:PriorImage){
 const lookup=confirmedReferenceReader(t,p.workspaceId);
 const comparison=prior?await compareStagedImage(p.workspaceId,prior,lookup):null;
 const graph=createTaskReferenceGraph();
 const result=await checkSnapshotContent(t,p,await wallet(t),async row=>{
  const refs=new Map<EntityId,EntityRow>();
  for(const id of new Set(entityReferences(row))){
   const r=id===row.id?row:await lookup(id);if(r)refs.set(id,r);
  }
  const issue=directRelationshipError(row,id=>refs.get(id));if(issue)throw Error(issue);
  graph.add(row);
  if(comparison)await comparison.accept(row);
 });
 if(result.issue)throw Error(snapshotError[result.issue]);
 graph.check();
 return comparison?.finish()??[];
}
