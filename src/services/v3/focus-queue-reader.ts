import {canonical,counter,focusActiveMs,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,DeviceId,EntityId,FocusRow,TaskRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {executionHeld} from '../../core/v3/next-action.ts';
import {dayProjector} from '../../core/v3/planning.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {browsePrefix,browseReady,browseCandidate} from './browse-index.ts';
import {confirmedUnlocked,lookupEntity} from './entity-record.ts';
import {runningFocus} from './focus-reader.ts';
import type {RecordTransaction} from './record-store.ts';
import {statisticsPrefix,statisticsReady,statisticsRecord,readStatisticsTask} from './statistics-index.ts';
import {taskFocusPrefix,taskFocusReady} from './view-projection.ts';
import {readAtVersion,type ReportRows,type WorkspaceRead,type ViewMeta} from './workspace-read.ts';

export function focusMembers(input:EntityId[]){
 if(!Array.isArray(input)||input.length>100)throw Error('invalid focus queue query');
 const ids=input.slice();
 if(new Set(ids).size!==ids.length)throw Error('invalid focus queue query');
 for(const id of ids)uuid(id,'entity');
 return ids;
}

// Only keep compact confirmation facts. A queue may contain 100 tasks,
// each with 100 prerequisites whose notes may be large. These facts live
// for one readonly transaction and never outlive its lock checks.
async function queueSnapshot(t:RecordTransaction,space:WorkspaceId,device:DeviceId,ids:EntityId[],today:string){
 const dependencies=new Map<EntityId,'blocked'|'unconfirmed'|'confirmed'>();
 async function dependency(id:EntityId){
  const known=dependencies.get(id);
  if(known)return known;
  const row=await lookupEntity(t,id,space);
  const state=row?.kind!=='task'||row.status!=='completed'?'blocked':await confirmedUnlocked(t,row)?'confirmed':'unconfirmed';
  dependencies.set(id,state);
  return state;
 }

 const rows=[];
 for(const id of ids){
  const row=await lookupEntity(t,id,space);
  if(row?.kind!=='task'){
   rows.push({id,title:'已移除任务',status:'missing' as const,budget:0,blocked:true,revision:null,confirmed:false});
   continue;
  }
  let confirmed=await confirmedUnlocked(t,row),blocked=false;
  const held=row.status==='pending'&&executionHeld(row,today);
  for(const dep of row.dependsOn){
   const state=await dependency(dep);
   if(state==='blocked'){blocked=true;break}
   if(state==='unconfirmed')confirmed=false;
  }
  rows.push({id,title:row.title,status:row.status,budget:row.durationMinutes*60,blocked,held,revision:row.revision,confirmed});
 }
 const timer=await runningFocus(t,space);
 const switchReady=timer?.ownerDeviceId===device&&await confirmedUnlocked(t,timer);
 return {rows,switchReady};
}

export function createFocusQueueReader(space:WorkspaceId,device:DeviceId,read:WorkspaceRead,meta:ViewMeta,reportRows:ReportRows){
 // Use the same fenced reader for detail, queue and recovery budget.
 // During incremental upgrade, a complete fallback scan is mandatory.
 async function* taskFocusRows(ids:EntityId[],expectedVersion:Cursor,signal?:AbortSignal){
  if(!ids.length)return;
  signal?.throwIfAborted();
  const load=readAtVersion(read,meta,expectedVersion,signal);
  const ready=await load(async t=>await t.get(taskFocusReady)==='1');
  const wanted=new Set(ids);
  for(const prefix of ready?ids.map(id=>taskFocusPrefix+id+':'):['view-kind:focus:']){
   for await(const r of reportRows(prefix,expectedVersion,signal)){
    signal?.throwIfAborted();if(r.kind!=='focus')throw Error('invalid focus index');
    // Yield examined rows as well so both paths retain their scan budget.
    yield {row:r,matched:!!r.taskId&&wanted.has(r.taskId)&&r.status==='finished'&&!!r.endedAt&&r.cycle?.phase!=='break'};
   }
  }
 }
 // Compact statistics facts preserve list/rank/id order. Only skip rows
 // proven irrelevant to BOTH title matches and the independent backlog count.
 // Hold status is absent from these facts: verify all possible contributors.
 async function* focusCandidateRows(today:string,day:ReturnType<typeof dayProjector>,wanted:Set<EntityId>,needle:string,expectedVersion:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();
  const load=readAtVersion(read,meta,expectedVersion,signal);
  const flags=await load(async t=>({
   stats:needle!==''&&await t.get(statisticsReady)==='1',browse:await t.get(browseReady)==='1'
  }));
  if(!flags.stats){
   for await(const r of reportRows(flags.browse?browsePrefix+'pending:':'view-active:',expectedVersion,signal)){
    signal?.throwIfAborted();if(r.kind!=='task')throw Error('invalid focus task index');yield r;
   }
   return;
  }
  // Both indexes share the list/rank/id suffix. When both are ready,
  // enumerate only pending keys and point-read their compact statistics facts.
  // This narrows the existing scan budget rather than increasing it.
  const statPrefix=statisticsPrefix+'task:',pendingPrefix=browsePrefix+'pending:',prefix=flags.browse?pendingPrefix:statPrefix;let after:string|undefined;
  for(;;){
   signal?.throwIfAborted();
   const page=await load(async t=>{
    if(await t.get(statisticsReady)!=='1'||flags.browse&&await t.get(browseReady)!=='1')throw Error('view-changed');
    const keys=await t.scan(prefix,201,after),rows:(TaskRow|null)[]=[];
    for(const [indexKey,indexRaw] of keys.slice(0,200)){
     signal?.throwIfAborted();
     const k=flags.browse?statPrefix+indexKey.slice(pendingPrefix.length):indexKey;
     const raw=flags.browse?await t.get(k):indexRaw;
     if(raw===undefined)throw Error('missing focus candidate fact');
     const f=readStatisticsTask(k,raw);
     if(flags.browse){
      const candidate=browseCandidate(indexKey,indexRaw,'pending');
      if(f.status!=='pending'||candidate.id!==f.id||candidate.facts.listId!==f.listId||canonical(candidate.facts.start)!==canonical(f.start))throw Error('inconsistent focus candidate indexes');
     }
     const date=day(f.start),matches=f.title.normalize('NFC').toLocaleLowerCase().includes(needle);
     if(f.status!=='pending'||wanted.has(f.id)||!matches&&(!date||date>today)){rows.push(null);continue}
     const r=await lookupEntity(t,f.id,space);
     if(!r)throw Error('invalid focus candidate fact');
     const fact=statisticsRecord(r);
     if(r.kind!=='task'||fact?.key!==k||canonical(fact.value)!==raw)throw Error('invalid focus candidate fact');
     rows.push(r);
    }
    return {rows,next:keys.length>200?keys[199][0]:undefined};
   });
   yield* page.rows;
   if(!page.next)break;after=page.next;
  }
 }
 const focusQueueModel=(ids:EntityId[],today:string,timeZone:string,text:string,expectedVersion:Cursor,signal?:AbortSignal,since?:string)=>readFocusQueue(ids,today,timeZone,text,expectedVersion,signal,since,true);
 async function readFocusQueue(members:EntityId[],today:string,timeZone:string,text:string,expectedVersion:Cursor,signal?:AbortSignal,since?:string,includeCandidates=true){
  counter(expectedVersion,'cursor');
  if(!civilDay(today)||typeof text!=='string'||text.length>200)throw Error('invalid focus queue query');
  const ids=focusMembers(members);
  const day=dayProjector(timeZone),wanted=new Set(ids),needle=text.normalize('NFC').trim().toLocaleLowerCase();
  const load=readAtVersion(read,meta,expectedVersion,signal);
  const snapshot=await load(t=>queueSnapshot(t,space,device,ids,today));
  const choices:{id:EntityId;title:string;day:string|null}[]=[],backlog:EntityId[]=[],totals=new Map<EntityId,number>(),subsequent=new Map<EntityId,number>();let matched=0,backlogCount=0,examined=0;
  const count=()=>{if(++examined>100000)throw Error('专注队列超过安全读取上限，请缩小工作空间；未生成不完整预算')};
  if(includeCandidates)for await(const r of focusCandidateRows(today,day,wanted,needle,expectedVersion,signal)){
   signal?.throwIfAborted();count();
   if(!r||r.status!=='pending'||wanted.has(r.id)||executionHeld(r,today))continue;
   const date=day(r.start);if(date&&date<=today){backlogCount++;if(backlog.length<100)backlog.push(r.id)}
   if(!r.title.normalize('NFC').toLocaleLowerCase().includes(needle))continue;
   matched++;if(choices.length<100)choices.push({id:r.id,title:r.title,day:date});
  }
  for await(const {row:r,matched} of taskFocusRows(ids,expectedVersion,signal)){
   count();
   if(matched&&r.taskId){
    const ms=focusActiveMs(r);totals.set(r.taskId,(totals.get(r.taskId)??0)+ms);
    if(since&&r.startedAt>=since)subsequent.set(r.taskId,(subsequent.get(r.taskId)??0)+ms);
   }
  }
  await load(async()=>{});
  return {viewVersion:expectedVersion,switchReady:snapshot.switchReady,rows:snapshot.rows.map(r=>({...r,actual:Math.floor((totals.get(r.id)??0)/1000),actualMs:totals.get(r.id)??0,...(since?{subsequentMs:subsequent.get(r.id)??0}:{})})),choices,matched,backlog,backlogCount};
 }
 // Explicit task-detail query: all saved effective focus, with only the
 // newest 20 source rows retained. Same budget semantics as the focus queue.
 async function taskFocusModel(id:EntityId,expectedVersion:Cursor,signal?:AbortSignal){
  uuid(id,'entity');counter(expectedVersion,'cursor');signal?.throwIfAborted();
  const load=readAtVersion(read,meta,expectedVersion,signal);
  const task=await load(async t=>{
   const row=await lookupEntity(t,id,space);
   if(row?.kind!=='task')throw Error('invalid focus task');
   return {id:row.id,revision:row.revision,budgetMs:row.durationMinutes*60000};
  });
  type Source={id:EntityId;startedAt:string;endedAt:string;activeMs:number;habitCredit:FocusRow['habitCredit']|null};
  const recent:Source[]=[];let actualMs=0,count=0,examined=0;
  for await(const {row:r,matched} of taskFocusRows([id],expectedVersion,signal)){
   if(++examined>100000)throw Error('任务专注超过100000条读取预算，未生成不完整结果');
   if(!matched||!r.endedAt)continue;
   const activeMs=focusActiveMs(r);actualMs+=activeMs;count++;
   if(!Number.isSafeInteger(actualMs))throw Error('专注累计溢出');
   recent.push({id:r.id,startedAt:r.startedAt,endedAt:r.endedAt,activeMs,habitCredit:r.habitCredit??null});
   recent.sort((a,b)=>b.startedAt.localeCompare(a.startedAt)||a.id.localeCompare(b.id));if(recent.length>20)recent.pop();
  }
  await load(async()=>{});
  return {viewVersion:expectedVersion,...task,actualMs,count,remainingMs:Math.max(0,task.budgetMs-actualMs),overrunMs:Math.max(0,actualMs-task.budgetMs),recent};
 }

 const recoveryBudget=(ids:EntityId[],today:string,timeZone:string,version:Cursor,since:string,signal?:AbortSignal)=>
  readFocusQueue(ids,today,timeZone,'',version,signal,since,false);
 return {focusQueueModel,taskFocusModel,recoveryBudget};
}
