import type {EntityId,EntityRow,Cursor} from '../../core/v3/contracts.ts';
import {uuid} from '../../core/v3/contracts.ts';
import {statisticsFocus} from '../../core/v3/statistics.ts';
import type {RecordTransaction} from './record-store.ts';
import {get,put} from './record-json.ts';
import {aggregateDateOf,aggregateVector,parseAggregateState,currentAggregateState,localZone,newAggregateState,readStatisticsOverview,readActivityDay} from './statistics-aggregate.ts';

export const listAggregateState='view-list-aggregate-state',listAggregatePrefix='view-list-aggregate:';
const scopePrefix=(id:EntityId)=>listAggregatePrefix+'list:'+id+':';
const taskPrefix=(id:EntityId)=>listAggregatePrefix+'task:'+id+':';
const marker=(id:EntityId)=>listAggregatePrefix+'seen:'+id;
const queuePrefix=listAggregatePrefix+'move:';
type Bucket={listId:EntityId|null;slots:number[]};
type Move={after:string|null};
const taskScope=(r:EntityRow|undefined)=>r?.kind==='task'&&r.status!=='deleted'?r.listId:null;
const signature=(r:EntityRow|undefined)=>{
 if(r?.kind==='task'&&r.status!=='deleted')return 'task:'+r.listId+':'+r.status+':'+(r.completedAt??'');
 if(r?.kind==='focus'){const f=statisticsFocus(r);if(f?.taskId)return 'focus:'+f.taskId+':'+f.startedAt+':'+Math.round(f.seconds*1000)}
 return '';
};
const monthKey=(list:EntityId,month:string)=>scopePrefix(list)+'month:'+month;
async function bump(t:RecordTransaction,k:string,delta:number[]){
 if(delta.every(n=>n===0))return;
 const v=aggregateVector(await t.get(k),delta.length).map((n,i)=>n+delta[i]);
 if(!v.every(n=>Number.isSafeInteger(n)&&n>=0)||v.length===2&&v[1]>v[0])throw Error('invalid list aggregate delta');
 if(v.every(n=>n===0))await t.remove(k);else await put(t,k,v);
}
function readBucket(raw:string):Bucket{
 const b=JSON.parse(raw);
 if(b.listId!==null)uuid(b.listId,'entity');
 return {listId:b.listId,slots:aggregateVector(JSON.stringify(b.slots),62)};
}
function focusDelta(slots:number[],sign:number){
 const v=Array<number>(93).fill(0);
 for(let i=0;i<31;i++){v[i*3+1]=sign*slots[i*2];v[i*3+2]=sign*slots[i*2+1]}
 return v;
}
async function changeTask(t:RecordTransaction,r:EntityRow|undefined,zone:string,sign:number){
 const list=taskScope(r);if(!list||r?.kind!=='task')return;
 await bump(t,scopePrefix(list)+'totals',[sign,r.status==='pending'?sign:0]);
 if(r.status==='completed'&&r.completedAt){
  const day=aggregateDateOf(zone,r.completedAt),v=Array<number>(93).fill(0);v[(Number(day.slice(8))-1)*3]=sign;
  await bump(t,monthKey(list,day.slice(0,7)),v);
 }
}
async function changeFocus(t:RecordTransaction,r:EntityRow|undefined,zone:string,sign:number){
 if(r?.kind!=='focus')return;
 const f=statisticsFocus(r);if(!f?.taskId)return;
 const date=aggregateDateOf(zone,f.startedAt),month=date.slice(0,7),k=taskPrefix(f.taskId)+month,i=(Number(date.slice(8))-1)*2;
 const raw=await t.get(k),bucket=raw===undefined?{listId:taskScope(await get<EntityRow>(t,'view:'+f.taskId)),slots:Array<number>(62).fill(0)}:readBucket(raw);
 const delta=Array<number>(62).fill(0);delta[i]=sign;delta[i+1]=sign*Math.round(f.seconds*1000);
 bucket.slots=bucket.slots.map((n,j)=>n+delta[j]);
 if(!bucket.slots.every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('invalid task focus subtotal');
 if(bucket.listId)await bump(t,monthKey(bucket.listId,month),focusDelta(delta,1));
 if(bucket.slots.every(n=>n===0))await t.remove(k);else{
  await put(t,k,bucket);
  if(raw===undefined&&await t.get(marker(f.taskId))===undefined)await put(t,marker(f.taskId),1);
 }
}
export async function updateListStatisticsAggregate(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 if(signature(old)===signature(row))return;
 const s=parseAggregateState(await t.get(listAggregateState));if(!s||s.phase==='clean')return;
 const id=(row??old)!.id;
 // The focus subtotal may already exist even when the task's entity key
 // is ahead of the backfill checkpoint. Always schedule its redistribution.
 if(taskScope(old)!==taskScope(row)&&await t.get(marker(id))!==undefined)await put(t,queuePrefix+id,{after:null} satisfies Move);
 if(s.phase==='fill'&&(s.after===null||'view:'+id>s.after))return;
 await changeTask(t,old,s.zone,-1);await changeTask(t,row,s.zone,1);
 await changeFocus(t,old,s.zone,-1);await changeFocus(t,row,s.zone,1);
}
export async function addListAggregateRow(t:RecordTransaction,row:EntityRow,zone:string){
 await changeTask(t,row,zone,1);await changeFocus(t,row,zone,1);
}
export async function listAggregateReady(t:RecordTransaction,version:Cursor){
 return (await currentAggregateState(t,version,localZone(),listAggregateState))?.phase==='ready'&&(await t.scan(queuePrefix,1)).length===0;
}
export async function maintainListAggregate(t:RecordTransaction,version:Cursor,batch:number,validate:(row:unknown,k:string)=>EntityRow){
 let s=await currentAggregateState(t,version,localZone(),listAggregateState);
 if(!s){s=newAggregateState(version);await put(t,listAggregateState,s)}
 if(s.phase==='clean'){
  const page=await t.scan(listAggregatePrefix,batch+1);
  for(const [k] of page.slice(0,batch))await t.remove(k);
  if(page.length<=batch)await put(t,listAggregateState,{...s,phase:'fill'});
  return false;
 }
 // Drain only one bounded task-month page per maintenance transaction.
 // A second move resets the cursor transactionally, including during fill.
 const pending=await t.scan(queuePrefix,1);
 if(pending.length){
  const [q,raw]=pending[0],id=uuid(q.slice(queuePrefix.length),'entity'),move:Move=JSON.parse(raw),prefix=taskPrefix(id);
  if(move.after!==null&&(typeof move.after!=='string'||!move.after.startsWith(prefix)))throw Error('invalid list migration cursor');
  const desired=taskScope(await get<EntityRow>(t,'view:'+id)),page=await t.scan(prefix,batch+1,move.after??undefined);
  for(const [k,body] of page.slice(0,batch)){
   const b=readBucket(body),month=k.slice(prefix.length);
   if(b.listId===desired)continue;
   if(b.listId)await bump(t,monthKey(b.listId,month),focusDelta(b.slots,-1));
   if(desired)await bump(t,monthKey(desired,month),focusDelta(b.slots,1));
   await put(t,k,{...b,listId:desired});
  }
  if(page.length<=batch)await t.remove(q);else await put(t,q,{after:page[batch-1][0]} satisfies Move);
  return false;
 }
 if(s.phase==='ready')return true;
 const page=await t.scan('view:',batch+1,s.after??undefined);
 for(const [k,raw] of page.slice(0,batch))await addListAggregateRow(t,validate(JSON.parse(raw),k),s.zone);
 const done=page.length<=batch;
 await put(t,listAggregateState,{...s,phase:done?'ready':'fill',after:done?null:page[batch-1][0]});
 return done;
}
export const readListStatisticsOverview=(t:RecordTransaction,version:Cursor,today:string,zone:string,balance:number,listId:EntityId)=>readStatisticsOverview(t,version,today,zone,balance,scopePrefix(listId));
export const readListActivityDay=(t:RecordTransaction,date:string,listId:EntityId)=>readActivityDay(t,date,scopePrefix(listId));
