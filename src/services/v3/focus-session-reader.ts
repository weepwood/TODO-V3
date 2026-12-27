import {counter,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,FocusRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {focusSessionSummary,focusRecoveryFacts} from '../../core/v3/focus-session-history.ts';
import {confirmedUnlocked,lookupEntity} from './entity-record.ts';
import {get} from './record-json.ts';
import {runningFocus} from './focus-reader.ts';
import type {createFocusQueueReader} from './focus-queue-reader.ts';
import type {RecordTransaction} from './record-store.ts';
import {focusTimeIndex,sessionRootIndex,sessionRootPrefix,sessionPhasePrefix,sessionReady} from './view-projection.ts';
import {readAtVersion,type ReportRows,type WorkspaceRead,type ViewMeta} from './workspace-read.ts';

type RecoveryBudget=ReturnType<typeof createFocusQueueReader>['recoveryBudget'];
const pageSize=20,scanLimit=100000,maxPhases=39;

export function createFocusSessionReader(space:WorkspaceId,read:WorkspaceRead,meta:ViewMeta,reportRows:ReportRows,recoveryBudget:RecoveryBudget){
 async function session(t:RecordTransaction,id:EntityId,error:string){
  const row=await lookupEntity(t,id,space);
  if(row?.kind!=='focus'||row.queuePlan?.sessionId!==row.id)throw Error(error);
  return row;
 }

 // The root directory is ordered newest first. Its exact total includes
 // rows before the anchor. Only load one page plus the next root's body.
 async function rootsAt(version:Cursor,after?:EntityId,signal?:AbortSignal){
  const load=readAtVersion(read,meta,version,signal);
  const {indexed,anchor}=await load(async t=>({
   indexed:await t.get(sessionReady)==='1',
   anchor:after?await session(t,after,'invalid session history anchor'):null
  }));
  const roots:FocusRow[]=[];
  let total=0;
  if(indexed){
   const start=anchor?sessionRootIndex(anchor):null;
   let found=start===null,cursor:string|undefined;
   for(;;){
    const next=await load(async t=>{
     if(await t.get(sessionReady)!=='1')throw Error('view-changed');
     const keys=await t.scan(sessionRootPrefix,201,cursor);
     if(keys.length>201)throw Error('invalid session root index');
     let last=cursor??sessionRootPrefix;
     for(const [key] of keys){
      if(key<=last||!key.startsWith(sessionRootPrefix))throw Error('invalid session root index');
      last=key;
     }
     for(const [k,raw] of keys.slice(0,200)){
      if(++total>scanLimit)throw Error('连续会话历史超过100000条根节点读取预算');
      const id=uuid(JSON.parse(raw),'entity'),suffix=k.slice(sessionRootPrefix.length);
      if(!/^\d{16}:/.test(suffix)||suffix.slice(17)!==id)throw Error('invalid session root index');
      if(k===start)found=true;
      if(roots.length>pageSize||start&&k<=start)continue;
      const row=await session(t,id,'invalid session root index');
      if(sessionRootIndex(row)!==k)throw Error('invalid session root index');
      roots.push(row);
     }
     return keys.length>200?keys[199][0]:undefined;
    });
    if(!next)break;
    cursor=next;
   }
   if(!found)throw Error('invalid session history anchor');
  }else{
   const start=anchor?focusTimeIndex(anchor):null;
   let examined=0,found=start===null;
   for await(const row of reportRows('view-kind:focus:',version,signal)){
    if(++examined>scanLimit)throw Error('连续会话历史超过100000条计时读取预算');
    if(row.kind!=='focus')throw Error('invalid focus history index');
    if(row.queuePlan?.sessionId!==row.id)continue;
    total++;
    if(row.id===anchor?.id)found=true;
    if(start&&focusTimeIndex(row)!<=start)continue;
    roots.push(row);
    roots.sort((a,b)=>focusTimeIndex(a)!.localeCompare(focusTimeIndex(b)!));
    if(roots.length>pageSize+1)roots.pop();
   }
   if(!found)throw Error('invalid session history anchor');
  }
  return {roots,total,indexed};
 }

 // During an index backfill, scan all timers once for the selected roots.
 async function phases(page:FocusRow[],indexed:boolean,version:Cursor,signal?:AbortSignal){
  const selected=new Map(page.map(row=>[row.id,[] as FocusRow[]]));
  if(!page.length)return selected;
  const prefixes=indexed?page.map(row=>sessionPhasePrefix+row.id+':'):['view-kind:focus:'];
  let examined=0;
  for(const prefix of prefixes)for await(const row of reportRows(prefix,version,signal)){
   if(++examined>scanLimit)throw Error('连续会话历史超过100000条计时读取预算');
   if(row.kind!=='focus')throw Error('invalid focus history index');
   const bucket=row.queuePlan&&selected.get(row.queuePlan.sessionId);
   if(!bucket)continue;
   if(bucket.length>=maxPhases)throw Error('invalid focus session phase count');
   bucket.push(row);
  }
  return selected;
 }

 async function focusSessionHistory(version:Cursor,after?:EntityId,signal?:AbortSignal){
  counter(version,'cursor');
  if(after!==undefined)uuid(after,'entity');
  const load=readAtVersion(read,meta,version,signal);
  const {roots,total,indexed}=await rootsAt(version,after,signal);
  const page=roots.slice(0,pageSize),selected=await phases(page,indexed,version,signal);
  const summaries=page.map(row=>focusSessionSummary(row,selected.get(row.id)!));
  const ids=[...new Set(summaries.flatMap(r=>r.tasks.map(task=>task.id)))];
  const titles=new Map<EntityId,string>();
  for(let i=0;i<ids.length;i+=25){
   await load(async t=>{
    for(const id of ids.slice(i,i+25)){
     const row=await lookupEntity(t,id,space);
     titles.set(id,row?.kind==='task'?row.title:'任务已不可读取');
    }
   });
  }
  await load(async()=>{});
  const rows=summaries.map(r=>({...r,tasks:r.tasks.map(task=>({...task,title:titles.get(task.id)!}))}));
  return {viewVersion:version,total,next:roots.length>pageSize?page.at(-1)!.id:null,rows};
 }

 async function focusRecoveryModel(sessionId:EntityId,today:string,timeZone:string,version:Cursor,signal?:AbortSignal){
  uuid(sessionId,'entity');counter(version,'cursor');
  const load=readAtVersion(read,meta,version,signal);
  const {root,indexed}=await load(async t=>{
   if(await runningFocus(t,space))throw Error('请先结束当前计时');
   const root=await session(t,sessionId,'invalid recovery session');
   const indexed=await t.get(sessionReady)==='1';
   if(indexed&&await get(t,sessionRootIndex(root)!)!==root.id)throw Error('invalid session root index');
   return {root,indexed};
  });
  const records=(await phases([root],indexed,version,signal)).get(sessionId)!;
  await load(async t=>{
   for(const row of records)if(!await confirmedUnlocked(t,row))throw Error('原会话尚未同步确认');
  });
  const summary=focusSessionSummary(root,records);
  if(summary.status==='running'||summary.status==='goal-reached')throw Error('会话仍在运行或已达计划目标');
  if(!summary.endedAt)throw Error('invalid recovery end');
  const model=await recoveryBudget(summary.tasks.map(task=>task.id),today,timeZone,version,summary.endedAt,signal);
  await load(async()=>{});
  return {viewVersion:version,sessionId,rows:focusRecoveryFacts(summary,model.rows),previouslyBound:!!root.habitBinding,split:root.queuePlan?.split===true};
 }
 return {focusSessionHistory,focusRecoveryModel};
}
