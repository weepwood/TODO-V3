import {counter,exact,validateRow} from '../../core/v3/contracts.ts';
import type {Bootstrap,Cursor,EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {businessKey} from '../../core/v3/life-domain.ts';
import {createTaskReferenceGraph} from '../../core/v3/reference-graph.ts';
import {directRelationshipError} from '../../core/v3/task-domain.ts';
import {imagePrefixes} from './image-generation.ts';
import {imageIndexPrefixes,resetImageIndexState} from './index-lifecycle.ts';
import {listAggregatePrefix} from './list-statistics-aggregate.ts';
import {baselinePrefix} from './plan-baseline-reader.ts';
import {key,put} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {reviewPartitionPrefix} from './review-partitions.ts';
import {aggregatePrefix,aggregateState,newAggregateState} from './statistics-aggregate.ts';
import {evidencePrefix} from './statistics-evidence.ts';
import {partitionPrefix} from './statistics-partitions.ts';
import {updateBusiness,writeView} from './view-projection.ts';

// Only a missing workspace is initialized from scratch. Look for the whole
// image namespace, including indexes written by versions we don't recognize.
export async function requireEmpty(t:RecordTransaction){
 for(const prefix of [
  ...imagePrefixes,'outbox:','identity:','tail:','finished:','conflict:','conflict-resolution:','conflict-audit:',
  'batch-lock:','history:','prediction:','workflow-config','workflow-run:','observed-task:',baselinePrefix,
  'plan-baseline-count','project-goals','bundle-templates','project-archive:',
 ]){
  if((await t.scan(prefix,1)).length)throw Error('incomplete local workspace');
 }
}

export function prepareBootstrap(space:WorkspaceId,input:Bootstrap){
 if(!exact(input,['workspaceId','cursor','rows'])||input.workspaceId!==space||!Array.isArray(input.rows))throw Error('invalid bootstrap');
 const cursor=counter(input.cursor,'cursor'),rows=new Map<EntityId,EntityRow>();
 // Take ownership before the first await, including nested collections.
 for(const row of structuredClone(input.rows)){
  validateRow(row,space);
  if(rows.has(row.id))throw Error('duplicate bootstrap row');
  rows.set(row.id,row);
 }
 const graph=createTaskReferenceGraph(),unique=new Set<string>();
 for(const row of rows.values()){
  const k=businessKey(row);
  if(k){if(unique.has(k))throw Error('duplicate business identity');unique.add(k)}
  const issue=directRelationshipError(row,id=>rows.get(id));if(issue)throw Error(issue);
  graph.add(row);
 }
 graph.check();
 return {cursor,rows};
}

// Replacing an initialized image only resets known projections. History,
// pending operations and other shared data must survive the replay.
const replacementPrefixes=[
 'confirmed:','view:','view-list:','view-child:','view-kind:','view-checkin:','view-auto-series:','view-focus:',
 'view-active:','view-trash:','view-business:',...imageIndexPrefixes,
 aggregatePrefix,listAggregatePrefix,partitionPrefix,evidencePrefix,reviewPartitionPrefix,'confirmed-business:',
];

export async function clearBootstrapRows(t:RecordTransaction){
 await resetImageIndexState(t);
 for(const prefix of replacementPrefixes){
  let after:string|undefined;
  for(;;){
   const page=await t.scan(prefix,100,after);
   if(page.length>100)throw Error('invalid bootstrap page size');
   for(const [k] of page){
    if(!k.startsWith(prefix))throw Error('invalid bootstrap key');
    if(after!==undefined&&k<=after)throw Error('invalid bootstrap order');
    await t.remove(k);
    after=k;
   }
   if(page.length<100)break;
  }
 }
}

export async function writeBootstrapRows(t:RecordTransaction,rows:Iterable<EntityRow>,version:Cursor){
 await put(t,'wallet:balance',0);
 await put(t,aggregateState,newAggregateState(version,'ready'));
 for(const row of rows){
  await put(t,key('confirmed:',row.id),row);
  await updateBusiness(t,'confirmed-business:',undefined,row);
  await writeView(t,row);
 }
}
