import {uuid,validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,TaskRow,WorkspaceId} from '../../core/v3/contracts.ts';
import type {RecordTransaction} from './record-store.ts';
import type {WorkspaceRead} from './workspace-read.ts';
import {get,key} from './record-json.ts';
import type {CatalogKind} from './view-projection.ts';
import {viewIndex,lifecycleIndex,focusTimeIndex,isCatalogKind} from './view-projection.ts';

const children=['checklist','reminder','field-value','attachment'] as const;
type Index=(row:EntityRow)=>string|null;
type Source='view:'|'confirmed:';

export function createEntityReader(space:WorkspaceId,read:WorkspaceRead){
 function checked(value:unknown,k:string,source:Source){
  validateRow(value,space);
  if(key(source,value.id)!==k)throw Error(source==='view:'?'invalid view row identity':'invalid confirmed row identity');
  return value;
 }
 const checkViewRow=(value:unknown,k:string)=>checked(value,k,'view:');
 async function lookup(t:RecordTransaction,id:EntityId,source:Source='view:'){
  uuid(id,'entity');
  const k=key(source,id),value=await get<unknown>(t,k);
  return value===undefined?undefined:checked(value,k,source);
 }
 async function readView(t:RecordTransaction,id:EntityId){
  const k=key('view:',id);
  return checkViewRow(await get(t,k),k);
 }
 const find=(id:EntityId)=>read(t=>lookup(t,id));
 const findConfirmed=(id:EntityId)=>read(t=>lookup(t,id,'confirmed:'));
 const list=()=>read(async t=>(await t.scan('view:')).map(([k,raw])=>checkViewRow(JSON.parse(raw),k)));

 // The owner, stored index value and reconstructed key must agree. An
 // exclusive anchor must still be a member of the requested index.
 async function page(t:RecordTransaction,prefix:string,limit:number,afterId:EntityId|undefined,index:Index){
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid query limit');
  let after:string|undefined;
  if(afterId!==undefined){
   const owner=await lookup(t,afterId),anchor=owner&&index(owner);
   if(!anchor||!anchor.startsWith(prefix)||await get(t,anchor)!==afterId)throw Error('invalid page anchor');
   after=anchor;
  }
  const result:EntityRow[]=[];
  let previous=after??prefix;
  for(const [k,raw] of await t.scan(prefix,limit,after)){
   if(!k.startsWith(prefix)||k<=previous||result.length>=limit)throw Error('invalid index order');
   const row=await readView(t,uuid(JSON.parse(raw),'entity'));
   if(index(row)!==k)throw Error('invalid view index');
   result.push(row);previous=k;
  }
  return result;
 }
 const queryIndex=(t:RecordTransaction,prefix:string,limit:number,afterId?:EntityId)=>page(t,prefix,limit,afterId,viewIndex);
 const readFocusPage=(t:RecordTransaction,limit:number,afterId?:EntityId)=>page(t,'view-focus:',limit,afterId,focusTimeIndex);
 async function tasks(t:RecordTransaction,prefix:string,limit:number,afterId:EntityId|undefined,index:Index){
  const rows=await page(t,prefix,limit,afterId,index);
  if(!rows.every((r):r is TaskRow=>r.kind==='task'))throw Error('invalid task index');
  return rows;
 }
 const readLifecyclePage=(t:RecordTransaction,prefix:string,limit:number,afterId?:EntityId)=>tasks(t,prefix,limit,afterId,lifecycleIndex);
 const listTasks=(listId:EntityId,limit=100,afterId?:EntityId)=>read(t=>{
  uuid(listId,'entity');
  return tasks(t,'view-list:'+listId+':',limit,afterId,viewIndex);
 });
 const listActiveTasks=(listId:EntityId,limit=100,afterId?:EntityId)=>read(t=>{
  uuid(listId,'entity');
  return readLifecyclePage(t,'view-active:'+listId+':',limit,afterId);
 });
 const listTrash=(limit=100,afterId?:EntityId)=>read(t=>readLifecyclePage(t,'view-trash:',limit,afterId));
 const listCatalog=(kind:CatalogKind,limit=100,afterId?:EntityId)=>read(t=>{
  if(!isCatalogKind(kind))throw Error('invalid catalog kind');
  return queryIndex(t,'view-kind:'+kind+':',limit,afterId);
 });
 const listChildren=(taskId:EntityId,kind:typeof children[number],limit=100,afterId?:EntityId)=>read(t=>{
  uuid(taskId,'entity');
  if(!children.includes(kind))throw Error('invalid child kind');
  return queryIndex(t,'view-child:'+taskId+':'+kind+':',limit,afterId);
 });
 const listCheckins=(habitId:EntityId,limit=100,afterId?:EntityId)=>read(t=>{
  uuid(habitId,'entity');
  return queryIndex(t,'view-checkin:'+habitId+':',limit,afterId);
 });
 return {find,findConfirmed,list,listTasks,listCatalog,listChildren,listCheckins,listActiveTasks,listTrash,
  lookup,readView,checkViewRow,queryIndex,readFocusPage,readLifecyclePage};
}
