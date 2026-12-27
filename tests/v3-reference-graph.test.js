import assert from 'node:assert/strict';
import test from 'node:test';
import {createTaskReferenceGraph,hasReferenceCycle} from '../src/core/v3/reference-graph.ts';
import {confirmedReferenceReader} from '../src/services/v3/confirmed-references.ts';

const workspaceId='10000000-0000-4000-8000-000000000001';
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const task=(n,dependsOn=[],parentId=null,previousId=null)=>({
 kind:'task',id:id(n),dependsOn,parentId,occurrence:previousId?{mode:'completion',previousId}:null,
});

test('长链检查不依赖递归，允许前序关系与父级依赖的方向相反',()=>{
 const count=15000;
 for(const mode of ['valid','ancestor','occurrence','missing']){
  const graph=createTaskReferenceGraph();
  for(let n=0;n<count;n++){
   const last=n===count-1;
   const links=last?(mode==='ancestor'?[id(0)]:mode==='missing'?[id(count)]:[]):[id(n+1)];
   const previous=n>0?id(n-1):mode==='occurrence'?id(count-1):null;
   graph.add(n%2?task(n,links,null,previous):task(n,[],links[0]??null,previous));
  }
  if(mode==='valid')assert.doesNotThrow(()=>graph.check());
  else assert.throws(()=>graph.check(),mode==='missing'?/task-link-not-found/:mode==='ancestor'?/relationship-cycle/:/occurrence chain cycle/);
 }
});

test('共享前置任务与多入口环的结果符合按入度消除的独立计算',()=>{
 let seed=381;
 const random=n=>(seed=seed*48271%2147483647)%n;
 for(let sample=0;sample<600;sample++){
  const size=1+random(36),graph=new Map(),incoming=new Map();
  for(let i=0;i<size;i++)incoming.set(id(i),0);
  for(let i=0;i<size;i++){
   const edges=new Set();
   for(let k=random(6);k>0;k--){
    const j=random(size);
    if(sample%2||j>i)edges.add(id(j));
   }
   for(const k of edges)incoming.set(k,incoming.get(k)+1);
   graph.set(id(i),[...edges]);
  }
  const ready=[...incoming.keys()].filter(k=>!incoming.get(k));
  let removed=0;
  while(ready.length){
   removed++;
   for(const next of graph.get(ready.pop())){
    incoming.set(next,incoming.get(next)-1);
    if(incoming.get(next)===0)ready.push(next);
   }
  }
  assert.equal(hasReferenceCycle(graph),removed!==size,'样本 '+sample);
 }
});

test('引用缓存限制条数及长正文体积，逐出后重新验证，下一事务不保留命中',async()=>{
 const counts=new Map();
 let wrong=false;
 const t={async get(k){
  counts.set(k,1+(counts.get(k)??0));
  const target=k.slice('confirmed:'.length);
  if(target===id(9900))return undefined;
  const common={workspaceId,revision:'1',id:wrong?id(9999):target};
  if(target<id(1000))return JSON.stringify({...common,kind:'tag',name:'标签'});
  return JSON.stringify({...common,kind:'template',name:'模板',title:'条目',notes:'文'.repeat(100000),listId:id(9000),priority:1,durationMinutes:45,points:0,archived:false});
 }};
 const count=n=>counts.get('confirmed:'+id(n));
 const read=confirmedReferenceReader(t,workspaceId);
 for(let n=0;n<256;n++)await read(id(n));
 await read(id(0));await read(id(256));await read(id(0));await read(id(1));
 assert.equal(count(0),1);assert.equal(count(1),2);
 for(let n=1000;n<1024;n++)await read(id(n));
 await read(id(1023));assert.equal(count(1023),1);
 assert.equal(await read(id(9900)),undefined);assert.equal(await read(id(9900)),undefined);assert.equal(count(9900),1);
 wrong=true;
 await assert.rejects(read(id(1000)),/confirmed row identity/);
 await assert.rejects(confirmedReferenceReader(t,workspaceId)(id(1023)),/confirmed row identity/);
 assert.equal(count(1000),2);assert.equal(count(1023),2);
});
