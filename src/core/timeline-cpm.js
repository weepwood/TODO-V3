import {timelineTaskWindow} from './project-timeline.js';
import {periodDays} from './task-period.ts';
export const MAX_CPM_TASKS=5000,MAX_CPM_EDGES=50000;
export const cpmEdgeKey=(from,to)=>JSON.stringify([from,to]);
// Unfinished work only. This is a precedence-only model, not a calendar forecast.
// Full planned duration (not percentage-adjusted); all roots available at t=0.
export function analyzeCPM(tasks,{scope='',periods=false,assumeOneDay=false}={}){
 const empty={nodes:[],criticalIds:new Set(),criticalEdges:new Set(),path:[],duration:null,issues:[],ignored:0,assumed:0};
 if(!scope)return {...empty,state:'scope'};
 const pending=tasks.filter(t=>t.listId===scope&&!t.deletedAt&&t.status==='pending');
 if(!pending.length)return {...empty,state:'empty'};
 if(pending.length>MAX_CPM_TASKS)return {...empty,state:'limit'};
 const all=new Map(tasks.map(t=>[t.id,t])),nodes=new Map(),issues=[];
 let ignored=0,assumed=0,edges=0;
 for(const t of pending){
  const span=timelineTaskWindow(t,periods);
  const explicit=span?.kind==='period';
  const duration=explicit?periodDays(span):assumeOneDay&&span?.kind==='plan'?1:null;
  if(!duration)issues.push({type:'duration',task:t});
  else if(!explicit)assumed++;
  if(nodes.has(t.id))return {...empty,state:'invalid'};
  nodes.set(t.id,{task:t,duration,pre:[],next:[],es:0,ef:0,ls:0,lf:0,float:0});
 }
 for(const n of nodes.values()){
  for(const id of new Set(n.task.dependsOn||[])){
   if(++edges>MAX_CPM_EDGES)return {...empty,state:'limit'};
   const t=all.get(id);
   if(!t||t.deletedAt){ignored++;continue}
   if(t.status==='completed')continue;
   const pre=nodes.get(id);
   if(!pre){issues.push({type:t.status==='skipped'?'skipped':'external',task:n.task,related:t});continue}
   n.pre.push(id);pre.next.push(n.task.id);
  }
 }
 // Kahn's algorithm; do not report downstream residual vertices as proven cycle members.
 const degree=new Map([...nodes].map(([id,n])=>[id,n.pre.length]));
 const queue=[...nodes.keys()].filter(id=>degree.get(id)===0),order=[];
 for(let i=0;i<queue.length;i++){
  const id=queue[i],n=nodes.get(id);order.push(id);
  for(const child of n.next){const d=degree.get(child)-1;degree.set(child,d);if(d===0)queue.push(child)}
 }
 if(order.length!==nodes.size)issues.push({type:'cycle',count:nodes.size-order.length});
 if(issues.length)return {...empty,state:'incomplete',issues,ignored,assumed,total:nodes.size};
 let duration=0;
 for(const id of order){
  const n=nodes.get(id);for(const p of n.pre)n.es=Math.max(n.es,nodes.get(p).ef);
  n.ef=n.es+n.duration;duration=Math.max(duration,n.ef);
 }
 for(let i=order.length-1;i>=0;i--){
  const n=nodes.get(order[i]);n.lf=duration;
  for(const id of n.next)n.lf=Math.min(n.lf,nodes.get(id).ls);
  n.ls=n.lf-n.duration;n.float=n.ls-n.es;
 }
 const criticalIds=new Set(order.filter(id=>nodes.get(id).float===0)),criticalEdges=new Set();
 for(const id of criticalIds){const n=nodes.get(id);for(const child of n.next)if(criticalIds.has(child)&&n.ef===nodes.get(child).es)criticalEdges.add(cpmEdgeKey(id,child))}
 // One representative path; all tied zero-float paths remain highlighted.
 let id=order.find(id=>nodes.get(id).ef===duration),path=[];
 while(id!==undefined){path.push(id);const n=nodes.get(id);id=n.pre.find(p=>criticalEdges.has(cpmEdgeKey(p,n.task.id)))}
 path.reverse();
 return {state:'ready',duration,nodes:order.map(id=>nodes.get(id)),criticalIds,criticalEdges,path,issues,ignored,assumed,total:nodes.size};
}

// A single-task duration perturbation on an already validated DAG.
// Recompute max-plus earliest times; never shift persisted calendar dates.
export function simulateCPMDelay(analysis,id,days){
 if(analysis.state!=='ready'||!Number.isInteger(days)||days<1||days>365||!analysis.nodes.some(n=>n.task.id===id))return null;
 const ends=new Map(),affected=[];let duration=0;
 for(const n of analysis.nodes){
  const es=n.pre.reduce((max,p)=>Math.max(max,ends.get(p)??0),0),ef=es+n.duration+(n.task.id===id?days:0);
  ends.set(n.task.id,ef);duration=Math.max(duration,ef);
  if(ef>n.ef)affected.push({id:n.task.id,title:n.task.title,listId:n.task.listId,sectionId:n.task.sectionId??null,startDelay:es-n.es,endDelay:ef-n.ef,originalEnd:n.ef,simulatedEnd:ef});
 }
 const chosen=analysis.nodes.find(n=>n.task.id===id);
 return {id,days,baseline:analysis.duration,duration,projectDelay:duration-analysis.duration,availableFloat:chosen.float,affected};
}
