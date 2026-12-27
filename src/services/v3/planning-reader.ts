import {canonical,counter,exact,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {CalendarRow,CatalogRow,Cursor,EntityId,EntityRow,ListRow,TaskRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {planningMatcher,validatePlanningQuery} from '../../core/v3/planning.ts';
import type {PlanningQuery} from '../../core/v3/planning.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import {BROWSE_BUDGET} from '../../core/v3/task-query.ts';
import {planningReady,planningBuckets,planningCandidates} from './planning-index.ts';
import {get,key} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import {lifecycleIndex,viewIndex} from './view-projection.ts';
import {withReadSignal} from './workspace-read.ts';
import type {WorkspaceRead,ViewMeta} from './workspace-read.ts';

export type PlanningToken={viewVersion:Cursor;query:PlanningQuery;taskAfter:EntityId|null;eventAfter:EntityId|null;tasksDone:boolean;eventsDone:boolean};
const pageSize=50,windowRows=1000,windowBytes=8*1024*1024;

function resume(query:PlanningQuery,token:PlanningToken|null){
 if(token===null)return null;
 if(!exact(token,['viewVersion','query','taskAfter','eventAfter','tasksDone','eventsDone'])||
    canonical(token.query)!==canonical(query)||typeof token.tasksDone!=='boolean'||
    typeof token.eventsDone!=='boolean'||token.tasksDone&&token.eventsDone)throw Error('invalid planning token');
 counter(token.viewVersion,'cursor');
 if(token.taskAfter!==null)uuid(token.taskAfter,'entity');
 if(token.eventAfter!==null)uuid(token.eventAfter,'entity');
 return {...token,query};
}

type PlanningSource={t:RecordTransaction;space:WorkspaceId;listId:EntityId|null;buckets:string[]|null};
async function stream<K extends TaskRow|CalendarRow>(
 {t,space,listId,buckets}:PlanningSource,kind:K['kind'],anchor:EntityId|null,done:boolean,predicate:(r:K)=>boolean
){
 const rows:K[]=[];
 if(done)return {rows,examined:0,after:anchor,done:true};
 const base=kind==='task'?'view-active:':'view-kind:calendar:';
 const prefix=kind==='task'&&listId!==null?base+listId+':':base;
 const index=kind==='task'?lifecycleIndex:viewIndex;
 let after:string|undefined;
 if(anchor){
  const row=await get<EntityRow>(t,key('view:',anchor));
  if(!row||row.id!==anchor||row.kind!==kind)throw Error('invalid planning anchor');
  validateRow(row,space);
  after=index(row)??undefined;
  if(!after?.startsWith(prefix))throw Error('invalid planning anchor');
 }
 const candidates=buckets
  ?(await planningCandidates(t,kind,buckets,listId,after?.slice(base.length),BROWSE_BUDGET+1)).map(([suffix,id])=>[base+suffix,JSON.stringify(id)] as const)
  :await t.scan(prefix,BROWSE_BUDGET+1,after);
 let examined=0,last=anchor;
 for(const [k,raw] of candidates.slice(0,BROWSE_BUDGET)){
  const id=uuid(JSON.parse(raw),'entity'),row=await get<EntityRow>(t,key('view:',id));
  validateRow(row,space);
  if(row.id!==id||row.kind!==kind||index(row)!==k)throw Error('invalid planning index');
  examined++;last=id;
  if(predicate(row as K))rows.push(row as K);
  if(rows.length===pageSize)break;
 }
 return {rows,examined,after:last,done:examined===candidates.length};
}

export function createPlanningReader(space:WorkspaceId,read:WorkspaceRead,meta:ViewMeta){
 // Both streams use the same read transaction and version. The continuation
 // records the last examined identity, including pages without matches.
 function prepare(input:PlanningQuery,signal?:AbortSignal){
  signal?.throwIfAborted();
  validatePlanningQuery(input);
  const query={...input},match=planningMatcher(query);
  const {listId,mode}=query,board=mode==='board'||mode==='matrix';
  const readPage=withReadSignal(read,signal),range=board?null:planningBuckets(query);
  async function page(token:PlanningToken|null,expected?:Cursor){
   const result=await readPage(async t=>{
    const {viewVersion}=await meta(t);
    if((expected!==undefined&&expected!==viewVersion)||(token&&token.viewVersion!==viewVersion))return {status:'restart' as const,viewVersion};
    const buckets=range&&await t.get(planningReady)==='1'?range:null;
    const source={t,space,listId,buckets};
    const a=await stream<TaskRow>(source,'task',token?.taskAfter??null,token?.tasksDone??false,match.task);
    const b=await stream<CalendarRow>(source,'calendar',token?.eventAfter??null,board||!!token?.eventsDone,match.event);
    const labels=board||mode==='month'||mode==='week'?await boardLabels(t,a.rows,listId):{boardLists:[],boardTags:[]};
    const next:PlanningToken|null=a.done&&b.done?null:{viewVersion,query,taskAfter:a.after,eventAfter:b.after,tasksDone:a.done,eventsDone:b.done};
    return {status:'ok' as const,viewVersion,tasks:a.rows,events:b.rows,...labels,examinedTasks:a.examined,examinedEvents:b.examined,next};
   });
   if(result.status==='ok')match.assertZone();
   return result;
  }
  return {query,page};
 }
 async function boardLabels(t:RecordTransaction,tasks:TaskRow[],listId:EntityId|null){
  const boardLists:ListRow[]=[],boardTags:CatalogRow[]=[];
  const lists=new Set(tasks.map(r=>r.listId));
  if(listId)lists.add(listId);
  for(const id of lists){
   const row=await get<EntityRow>(t,key('view:',id));
   validateRow(row,space);
   if(row.id!==id||row.kind!=='list')throw Error('invalid board list');
   boardLists.push(row);
  }
  for(const id of new Set(tasks.flatMap(r=>r.tagIds))){
   const row=await get<EntityRow>(t,key('view:',id));
   validateRow(row,space);
   if(row.id!==id||row.kind!=='tag')throw Error('invalid board tag');
   boardTags.push(row);
  }
  return {boardLists,boardTags};
 }
 async function planningPage(input:PlanningQuery,token:PlanningToken|null=null,signal?:AbortSignal){
  const {query,page}=prepare(input,signal);
  return page(resume(query,token));
 }
 // A window returns every row or the original first page with its exact
 // continuation. Never present a truncated aggregate as a complete count.
 async function boardWindow(input:PlanningQuery,expected:Cursor,signal?:AbortSignal){
  if(!['board','matrix','month','week'].includes(input.mode))throw Error('invalid planning window query');
  counter(expected,'cursor');
  const {page}=prepare(input,signal);
  const first=await page(null,expected);
  if(first.status==='restart'||!first.next)return first;
  const tasks=[...first.tasks],events=[...first.events];
  const lists=new Map(first.boardLists.map(r=>[r.id,r])),tags=new Map(first.boardTags.map(r=>[r.id,r]));
  let next:PlanningToken|null=first.next,examinedTasks=first.examinedTasks,examinedEvents=first.examinedEvents,bytes=jsonBytes(first);
  while(next){
   if(tasks.length+events.length>=windowRows||bytes>=windowBytes||examinedTasks+examinedEvents>=windowRows)return first;
   const part=await page(next,expected);
   if(part.status==='restart')return part;
   bytes+=jsonBytes(part);
   examinedTasks+=part.examinedTasks;examinedEvents+=part.examinedEvents;
   if(tasks.length+events.length+part.tasks.length+part.events.length>windowRows||bytes>windowBytes||examinedTasks+examinedEvents>windowRows)return first;
   tasks.push(...part.tasks);events.push(...part.events);
   for(const row of part.boardLists)lists.set(row.id,row);
   for(const row of part.boardTags)tags.set(row.id,row);
   next=part.next;
  }
  return {...first,tasks,events,boardLists:[...lists.values()],boardTags:[...tags.values()],examinedTasks,examinedEvents,next:null};
 }
 return {planningPage,boardWindow};
}
