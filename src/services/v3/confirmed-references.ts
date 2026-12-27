import type {EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {createTaskReferenceGraph} from '../../core/v3/reference-graph.ts';
import {directRelationshipError,entityReferences} from '../../core/v3/task-domain.ts';
import {checkEntityRecord} from './entity-record.ts';
import type {RecordTransaction} from './record-store.ts';

// A bounded cache for reference lookups. The limit is a logical serialized
// byte budget, not a JS heap guarantee. Do not retain task bodies in the graph.
const CACHE_BYTES=4*1024*1024,CACHE_ROWS=256;
type CacheEntry={row:EntityRow|undefined;bytes:number};
export function confirmedReferenceReader(t:RecordTransaction,space:WorkspaceId){
 const cache=new Map<EntityId,CacheEntry>();let bytes=0;
 return async(id:EntityId)=>{
  const hit=cache.get(id);
  if(hit){cache.delete(id);cache.set(id,hit);return hit.row}
  const raw=await t.get('confirmed:'+id);
  const row=raw===undefined?undefined:checkEntityRecord(JSON.parse(raw),'confirmed:'+id,space,'confirmed:');
  const size=(raw?.length??0)*2;
  if(size<=CACHE_BYTES){
   while(cache.size>=CACHE_ROWS||bytes+size>CACHE_BYTES){
    const oldest=cache.keys().next().value!;
    bytes-=cache.get(oldest)!.bytes;
    cache.delete(oldest);
   }
   cache.set(id,{row,bytes:size});bytes+=size;
  }
  return row;
 };
}

// A frame supersedes previous versions irrespective of their order in the
// message. Validate every changed row's direct references, then walk shared
// transitive dependencies once. Never retain this cache across transactions.
export async function validateChangedReferences(
 rows:ReadonlyMap<EntityId,EntityRow>,prior:ReturnType<typeof confirmedReferenceReader>,
){
 const graph=createTaskReferenceGraph(),seen=new Set(rows.keys()),pending=new Set<EntityId>();
 function include(row:EntityRow){
  if(seen.has(row.id))return;
  seen.add(row.id);
  graph.add(row);
  for(const id of entityReferences(row))if(!seen.has(id))pending.add(id);
 }
 for(const row of rows.values()){
  graph.add(row);
  const refs=new Map<EntityId,EntityRow>();
  for(const id of new Set(entityReferences(row))){
   const target=rows.get(id)??await prior(id);
   if(target){refs.set(id,target);include(target)}
  }
  const issue=directRelationshipError(row,id=>refs.get(id));
  if(issue)throw Error(issue);
 }
 // Set iteration also visits the newly discovered IDs appended by include.
 for(const id of pending){
  if(seen.has(id))continue;
  const target=await prior(id);
  if(target)include(target);
 }
 graph.check();
}
