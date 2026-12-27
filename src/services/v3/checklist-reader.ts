import {uuid,validRank} from '../../core/v3/contracts.ts';
import type {ChecklistRow,EntityId,TaskRow} from '../../core/v3/contracts.ts';
import {checklistRankWindow,checklistWindowCommand} from '../../core/v3/checklist-order.ts';
import {commandTargets} from '../../core/v3/task-domain.ts';
import type {createEntityReader} from './entity-reader.ts';
import type {RecordTransaction} from './record-store.ts';
import {key} from './record-json.ts';

type Entry=Pick<ChecklistRow,'id'|'sortKey'>;
type Entities=Pick<ReturnType<typeof createEntityReader>,'readView'|'queryIndex'>;
const prefixFor=(id:EntityId)=>'view-child:'+id+':checklist:';
const itemLimit=10000,pageSize=100;

// Determine whether an exact summary is possible before reading item bodies.
// Retain only the UUID and rank for each entry. One more key proves overflow.
async function directory(t:RecordTransaction,taskId:EntityId){
 const prefix=prefixFor(taskId),entries:Entry[]=[],seen=new Set([taskId]);
 let after:string|undefined;
 for(;;){
  const limit=Math.min(201,itemLimit+1-entries.length);
  const page=await t.scan(prefix,limit,after);
  if(page.length>limit)throw Error('invalid checklist index page');
  for(const [k,raw] of page){
   const id=uuid(JSON.parse(raw),'entity'),sortKey=k.slice(prefix.length,prefix.length+16);
   if(seen.has(id)||!validRank(sortKey)||k!==prefix+sortKey+':'+id||k<=(after??prefix))throw Error('invalid checklist index');
   if(entries.length===itemLimit)return null;
   seen.add(id);
   entries.push({id,sortKey});
   after=k;
  }
  if(page.length<limit)return entries;
 }
}

async function unlocked(t:RecordTransaction,id:EntityId){
 return await t.get(key('tail:',id))===undefined&&await t.get(key('batch-lock:',id))===undefined;
}

export function createChecklistReader({readView,queryIndex}:Entities){
 async function item(t:RecordTransaction,taskId:EntityId,entry:Entry){
  const row=await readView(t,entry.id);
  if(row.kind!=='checklist'||row.taskId!==taskId||row.sortKey!==entry.sortKey)throw Error('invalid checklist owner or rank');
  return row;
 }

 async function detail(t:RecordTransaction,task:TaskRow,after?:EntityId){
  if(after!==undefined)uuid(after,'entity');
  const entries=await directory(t,task.id);
  const checklist:ChecklistRow[]=[];
  let summary:{total:number;done:number}|null=null,following:EntityId|null=null;
  if(entries){
   const start=after===undefined?0:entries.findIndex(r=>r.id===after)+1;
   if(after!==undefined&&!start)throw Error('invalid page anchor');
   let done=0;
   for(let i=0;i<entries.length;i++){
    const row=await item(t,task.id,entries[i]);
    if(row.done)done++;
    if(i>=start&&i<start+pageSize)checklist.push(row);
   }
   following=entries[start+pageSize]?.id??null;
   summary={total:entries.length,done};
  }else{
   // An oversized list can still be paged, including beyond the summary cap.
   const page=await queryIndex(t,prefixFor(task.id),pageSize+1,after);
   for(const row of page.slice(0,pageSize)){
    if(row.kind!=='checklist')throw Error('invalid checklist');
    checklist.push(row);
   }
   following=page[pageSize]?.id??null;
  }
  let ready=summary!==null&&task.status!=='deleted'&&await unlocked(t,task.id);
  if(ready)for(const row of checklist)if(!await unlocked(t,row.id)){ready=false;break}
  return {checklist,checklistSummary:summary,checklistOrderReady:ready,previousChecklist:after??null,
   followingChecklist:following,nextChecklist:following?checklist.at(-1)!.id:null};
 }

 async function order(t:RecordTransaction,task:TaskRow,from:EntityId|null,to:EntityId|null){
  const entries=await directory(t,task.id);
  if(!entries)throw Error('检查清单超过10000项排序预算');
  const window=checklistRankWindow(task,entries,from,to);
  if(!window)return null;
  const left=window.left?await item(t,task.id,window.left):null;
  const right=window.right?await item(t,task.id,window.right):null;
  const members=[];
  for(const {row,sortKey} of window.members)members.push({row:await item(t,task.id,row),sortKey});
  const command=checklistWindowCommand(task,{left,right,members});
  for(const target of commandTargets(command))if(!await unlocked(t,target))throw Error('检查项或边界尚有待确认修改，请先同步');
  return command;
 }
 return {detail,order};
}
