import type {EntityId,EntityRow} from './contracts.ts';

// A graph contains IDs and edges only. Iterative DFS keeps the recursion
// stack compact and visits each edge once, including deleted tasks.
export function hasReferenceCycle(graph:ReadonlyMap<EntityId,readonly EntityId[]>):boolean{
 const done=new Set<EntityId>(),active=new Set<EntityId>();
 for(const root of graph.keys()){
  if(done.has(root)||!graph.get(root)?.length)continue;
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

// Predecessors and ordinary parent/dependency links are different graphs.
// Keep only task IDs and edges so long notes can leave the read cache.
export function createTaskReferenceGraph(){
 const graph=new Map<EntityId,readonly EntityId[]>(),occurrences=new Map<EntityId,readonly EntityId[]>();
 function add(row:EntityRow){
  if(row.kind!=='task')return;
  graph.set(row.id,row.parentId?[row.parentId,...row.dependsOn]:row.dependsOn);
  if(row.occurrence?.mode==='completion'&&row.occurrence.previousId){
   occurrences.set(row.id,[row.occurrence.previousId]);
  }
 }
 function check(){
  for(const edges of graph.values())for(const id of edges)if(!graph.has(id))throw Error('task-link-not-found');
  if(hasReferenceCycle(occurrences))throw Error('occurrence chain cycle');
  if(hasReferenceCycle(graph))throw Error('relationship-cycle');
 }
 return {add,check};
}
