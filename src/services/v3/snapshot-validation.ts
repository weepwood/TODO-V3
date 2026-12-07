import {validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {directRelationshipError,entityReferences} from '../../core/v3/task-domain.ts';
import {businessKey} from '../../core/v3/life-domain.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import type {RecordTransaction} from './record-store.ts';

// A bounded cache for reference lookups. The limit is a logical serialized
// byte budget, not a JS heap guarantee. Do not retain task bodies in the graph.
const CACHE_BYTES=4*1024*1024,CACHE_ROWS=256;
type CacheEntry={row:EntityRow|undefined;bytes:number};
function referenceReader(t:RecordTransaction,space:WorkspaceId){
 const cache=new Map<EntityId,CacheEntry>();let bytes=0;
 return async(id:EntityId)=>{
  const hit=cache.get(id);
  if(hit){cache.delete(id);cache.set(id,hit);return hit.row}
  const raw=await t.get('confirmed:'+id);
  const row:unknown=raw===undefined?undefined:JSON.parse(raw);
  if(row!==undefined){validateRow(row,space);if(row.id!==id)throw Error('invalid staged entity')}
  const size=raw===undefined?0:raw.length*2;
  if(size<=CACHE_BYTES){
   while(cache.size>=CACHE_ROWS||bytes+size>CACHE_BYTES){const oldest=cache.keys().next().value!;bytes-=cache.get(oldest)!.bytes;cache.delete(oldest)}
   cache.set(id,{row,bytes:size});bytes+=size;
  }
  return row as EntityRow|undefined;
 };
}
// A graph contains IDs and edges only. Iterative DFS keeps the recursion
// stack compact and visits each edge once, including deleted tasks.
export function hasReferenceCycle(graph:ReadonlyMap<EntityId,readonly EntityId[]>):boolean{
 const done=new Set<EntityId>(),active=new Set<EntityId>();
 for(const root of graph.keys()){
  if(done.has(root))continue;
  const stack:{id:EntityId;next:number}[]=[{id:root,next:0}];active.add(root);
  while(stack.length){
   const top=stack.at(-1)!,edges=graph.get(top.id)??[];
   if(top.next===edges.length){done.add(top.id);active.delete(top.id);stack.pop();continue}
   const id=edges[top.next++];if(active.has(id))return true;
   if(!done.has(id)){active.add(id);stack.push({id,next:0})}
  }
 }
 return false;
}

export async function validateStagedImage(t:RecordTransaction,p:SnapshotProgress):Promise<void>{
 const lookup=referenceReader(t,p.workspaceId);
 const graph=new Map<EntityId,EntityId[]>(),occurrences=new Map<EntityId,EntityId[]>();
 let after:string|undefined,bytes=0,count=0,last:EntityId|null=null;
 for(;;){
  const page=await t.scan('confirmed:',32,after);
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
   if(row.kind==='task'){
    const links=[...(row.parentId?[row.parentId]:[]),...row.dependsOn];
    if(links.some(id=>refs.get(id)?.kind!=='task'))throw Error('task-link-not-found');
    graph.set(row.id,links);
    if(row.occurrence?.mode==='completion')occurrences.set(row.id,row.occurrence.previousId?[row.occurrence.previousId]:[]);
   }
  }
  if(page.length<32)break;after=page.at(-1)![0];
 }
 if(count!==p.count||bytes!==p.bytes||last!==p.afterId)throw Error('snapshot stage mismatch');
 if(hasReferenceCycle(occurrences))throw Error('occurrence chain cycle');
 if(hasReferenceCycle(graph))throw Error('relationship-cycle');
}
