import type {Cursor,EntityId,EntityRow,TaskRow} from '../../core/v3/contracts.ts';
import {canonical,exact,uuid,validRank,instant} from '../../core/v3/contracts.ts';
import {dayProjector,shiftDay} from '../../core/v3/planning.ts';
import {statisticsFocus} from '../../core/v3/statistics.ts';
import type {StatisticsFocus} from '../../core/v3/statistics.ts';
import type {RecordTransaction} from './record-store.ts';
import {get,put} from './record-json.ts';
import {aggregateDateOf,currentAggregateState,localZone,newAggregateState,parseAggregateState} from './statistics-aggregate.ts';
import {readStatisticsFocus,statisticsPrefix} from './statistics-index.ts';

export const evidenceState='view-p3-aggregate-state',evidencePrefix='view-p3-aggregate:';
const drillPrefix=(kind:'task'|'focus',scope:EntityId|null,day:string)=>evidencePrefix+'drill:'+kind+':'+(scope??'all')+':'+day+':';
const ownerMarker=(id:EntityId)=>evidencePrefix+'seen:'+id;
export const ownerPrefix=(id:EntityId)=>evidencePrefix+'owner:'+id+':';
const queuePrefix=evidencePrefix+'queue:';
const sampleOwner=(id:EntityId)=>evidencePrefix+'sample-owner:'+id;
const sampleScope=(scope:EntityId|null)=>evidencePrefix+'sample:'+(scope??'all')+':';
const samplePrefix=(scope:EntityId|null,day:string)=>sampleScope(scope)+day+':';
const activeScope=(r:EntityRow|undefined)=>r?.kind==='task'&&r.status!=='deleted'?r.listId:null;
const eligible=(r:EntityRow|undefined):r is TaskRow&{completedAt:string}=>r?.kind==='task'&&r.status==='completed'&&!!r.completedAt&&r.durationMinutes>0;
const taskKeys=(r:EntityRow|undefined,zone:string)=>eligible(r)?[null,r.listId].map(list=>drillPrefix('task',list,aggregateDateOf(zone,r.completedAt))+r.listId+':'+r.sortKey+':'+r.id):[];
const fKey=(f:StatisticsFocus,zone:string,list:EntityId|null)=>drillPrefix('focus',list,aggregateDateOf(zone,f.startedAt))+f.id;
const ownedKey=(f:StatisticsFocus)=>ownerPrefix(f.taskId!)+new Date(f.startedAt).toISOString()+':'+new Date(f.endedAt).toISOString()+':'+f.id;
type Owned={scope:EntityId|null;fact:StatisticsFocus};
export type DurationEvidence={id:EntityId;date:string;completedAt:number;estimate:number;actual:number;firstFocus:number};
type Published={scope:EntityId;sample:DurationEvidence};
type Work={after:string|null;first:number|null;end:number|null;actual:number;overlap:boolean};
const fresh=():Work=>({after:null,first:null,end:null,actual:0,overlap:false});
const queue=(t:RecordTransaction,id:EntityId)=>put(t,queuePrefix+id,fresh());
function taskSignature(r:EntityRow|undefined){return r?.kind==='task'?canonical([r.status,r.listId,r.sortKey,r.completedAt,r.durationMinutes]):''}
function focusFact(r:EntityRow|undefined){return r?.kind==='focus'?statisticsFocus(r):null}
export function parseOwned(k:string,raw:string,id:EntityId):Owned{
 const v=JSON.parse(raw) as Owned;
 const f=readStatisticsFocus(statisticsPrefix+'focus:'+v.fact.id,JSON.stringify(v.fact));
 if(f.taskId!==id||ownedKey(f)!==k)throw Error('invalid P3 focus owner');
 if(v.scope!==null)uuid(v.scope,'entity');
 return {scope:v.scope,fact:f};
}
async function changeFocus(t:RecordTransaction,f:StatisticsFocus|null,zone:string,remove:boolean){
 if(!f)return;
 const global=fKey(f,zone,null);
 if(remove)await t.remove(global);else await put(t,global,f.id);
 if(!f.taskId)return;
 const k=ownedKey(f);
 if(remove){
  const raw=await t.get(k);if(raw===undefined)throw Error('missing P3 focus owner');
  const prior=parseOwned(k,raw,f.taskId);
  if(prior.scope!==null)await t.remove(fKey(f,zone,prior.scope));
  await t.remove(k);
 }else{
  const scope=activeScope(await get<EntityRow>(t,'view:'+f.taskId));
  if(scope!==null)await put(t,fKey(f,zone,scope),f.id);
  await put(t,k,{scope,fact:f} satisfies Owned);await put(t,ownerMarker(f.taskId),1);
 }
 // Do not scan history in a foreground write. Restart any in-flight work
 // so an insertion/deletion on either side of its anchor cannot be lost.
 const owner=await get<EntityRow>(t,'view:'+f.taskId);
 if(eligible(owner)||await t.get(queuePrefix+f.taskId)!==undefined||await t.get(sampleOwner(f.taskId))!==undefined)await queue(t,f.taskId);
}
async function changeTask(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined,zone:string,project:boolean){
 const a=taskKeys(old,zone),b=taskKeys(row,zone),id=(row??old)!.id;
 if(project){
  for(const k of a)if(!b.includes(k))await t.remove(k);
  for(const k of b)if(!a.includes(k))await put(t,k,id);
 }
 // A task key may be ahead of the entity fill cursor while its focus
 // rows are already indexed. Scope changes must still restart their work.
 const evidenceChanged=activeScope(old)!==activeScope(row)||eligible(old)!==eligible(row)||eligible(old)&&eligible(row)&&(old.completedAt!==row.completedAt||old.durationMinutes!==row.durationMinutes);
 if(evidenceChanged&&(await t.get(ownerMarker(id))!==undefined||await t.get(sampleOwner(id))!==undefined))await queue(t,id);
}
export async function updateStatisticsEvidence(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 const a=focusFact(old),b=focusFact(row),taskChanged=taskSignature(old)!==taskSignature(row);
 if(!taskChanged&&canonical(a)===canonical(b))return;
 const s=parseAggregateState(await t.get(evidenceState));if(!s||s.phase==='clean')return;
 const id=(row??old)!.id,project=s.phase==='ready'||s.after!==null&&'view:'+id<=s.after;
 if(taskChanged)await changeTask(t,old,row,s.zone,project);
 if(project&&canonical(a)!==canonical(b)){await changeFocus(t,a,s.zone,true);await changeFocus(t,b,s.zone,false)}
}
function sampleKeys(s:Published){return [null,s.scope].map(list=>samplePrefix(list,s.sample.date)+new Date(s.sample.completedAt).toISOString()+':'+s.sample.id)}
async function publish(t:RecordTransaction,id:EntityId,owner:TaskRow|undefined,work:Work,zone:string){
 const old=await get<Published>(t,sampleOwner(id));
 if(old){for(const k of sampleKeys(old))await t.remove(k);await t.remove(sampleOwner(id))}
 if(!eligible(owner)||work.overlap||work.first===null||work.actual<=0)return;
 const sample:DurationEvidence={id,date:aggregateDateOf(zone,owner.completedAt),completedAt:Date.parse(owner.completedAt),estimate:owner.durationMinutes,actual:work.actual,firstFocus:work.first};
 const p={scope:owner.listId,sample};for(const k of sampleKeys(p))await put(t,k,sample);await put(t,sampleOwner(id),p);
}
export async function evidenceReady(t:RecordTransaction,version:Cursor,zone=localZone()){
 return (await currentAggregateState(t,version,zone,evidenceState))?.phase==='ready'&&(await t.scan(queuePrefix,1)).length===0;
}
export async function maintainStatisticsEvidence(t:RecordTransaction,version:Cursor,batch:number,validate:(row:unknown,k:string)=>EntityRow){
 let s=await currentAggregateState(t,version,localZone(),evidenceState);
 if(!s){s=newAggregateState(version);await put(t,evidenceState,s)}
 if(s.phase==='clean'){
  const page=await t.scan(evidencePrefix,batch+1);for(const [k] of page.slice(0,batch))await t.remove(k);
  if(page.length<=batch)await put(t,evidenceState,{...s,phase:'fill'});return false;
 }
 if(s.phase==='fill'){
  const page=await t.scan('view:',batch+1,s.after??undefined);
  for(const [k,raw] of page.slice(0,batch)){
   const r=validate(JSON.parse(raw),k);
   if(r.kind==='task')await changeTask(t,undefined,r,s.zone,true);
   if(r.kind==='focus')await changeFocus(t,statisticsFocus(r),s.zone,false);
  }
  const done=page.length<=batch;await put(t,evidenceState,{...s,phase:done?'ready':'fill',after:done?null:page[batch-1][0]});return false;
 }
 // Share the adaptive budget across queue headers and owned focus rows.
 // A partial owner keeps its original checkpoint and ends this transaction.
 // Time is a soft boundary between owners, not an interruption of IDB I/O.
 const started=performance.now();
 let remaining=batch,owners=0;
 while(remaining>=2&&owners<32){
  if(owners>0&&performance.now()-started>=20)break;
  const pending=await t.scan(queuePrefix,1);if(!pending.length)return true;
  remaining--;owners++;
  const [q,raw]=pending[0],id=uuid(q.slice(queuePrefix.length),'entity'),prefix=ownerPrefix(id),work=JSON.parse(raw) as Work;
  if(work.after!==null&&(typeof work.after!=='string'||!work.after.startsWith(prefix))||!Number.isFinite(work.actual)||work.actual<0||typeof work.overlap!=='boolean'||work.first!==null&&!Number.isFinite(work.first)||work.end!==null&&!Number.isFinite(work.end))throw Error('invalid P3 queue');
  const body=await t.get('view:'+id),r=body===undefined?undefined:validate(JSON.parse(body),'view:'+id),task=r?.kind==='task'?r:undefined,scope=activeScope(task),limit=remaining,page=await t.scan(prefix,limit+1,work.after??undefined);
  for(const [k,value] of page.slice(0,limit)){
   const record=parseOwned(k,value,id),f=record.fact;
   if(record.scope!==scope){
    if(record.scope!==null)await t.remove(fKey(f,s.zone,record.scope));
    if(scope!==null)await put(t,fKey(f,s.zone,scope),f.id);
    await put(t,k,{...record,scope});
   }
   if(!eligible(task)||work.overlap)continue;
   const start=Date.parse(f.startedAt),end=Date.parse(f.endedAt),active=Math.round(f.seconds*1000);
   if(end<=start||active<=0||active>end-start||end>Date.parse(task.completedAt))continue;
   if(work.end!==null&&start<work.end){work.overlap=true;continue}
   work.first??=start;work.end=end;work.actual+=active/60000;
  }
  if(page.length>limit){work.after=page[limit-1][0];await put(t,q,work)}
  else{await publish(t,id,task,work,s.zone);await t.remove(q)}
  remaining-=Math.min(page.length,limit);
  if(page.length>limit)break;
 }
 return false;
}

export type DrillKind='task'|'focus';
export type DrillCursor={version:Cursor;zone:string;date:string;listId:EntityId|null;kind:DrillKind;after:string};
export function validateDrillCursor(cursor:DrillCursor|null,version:Cursor,zone:string,date:string,listId:EntityId|null,kind:DrillKind){
 const prefix=drillPrefix(kind,listId,date);
 if(cursor===null)return prefix;
 if(!exact(cursor,['version','zone','date','listId','kind','after'])||cursor.version!==version||
    cursor.zone!==zone||cursor.date!==date||cursor.listId!==listId||cursor.kind!==kind||
    typeof cursor.after!=='string'||!cursor.after.startsWith(prefix))throw Error('invalid or stale drill cursor');
 const parts=cursor.after.slice(prefix.length).split(':');
 if(kind==='task'){
  if(parts.length!==3||!validRank(parts[1])||listId!==null&&parts[0]!==listId)throw Error('invalid drill cursor');
  uuid(parts[0],'entity');uuid(parts[2],'entity');
 }else{
  if(parts.length!==1)throw Error('invalid drill cursor');
  uuid(parts[0],'entity');
 }
 return prefix;
}
export async function readDrillPage(t:RecordTransaction,version:Cursor,zone:string,date:string,listId:EntityId|null,kind:DrillKind,limit:number,cursor:DrillCursor|null,validate:(row:unknown,k:string)=>EntityRow,signal?:AbortSignal){
 const prefix=validateDrillCursor(cursor,version,zone,date,listId,kind);
 const page=await t.scan(prefix,limit+1,cursor?.after),rows=[];
 const day=dayProjector(zone),owners=new Map<EntityId,EntityRow|undefined>();
 let bytes=0;
 const charge=(key:string,raw:string|undefined)=>{bytes+=(key.length+(raw?.length??0))*4;if(bytes>24*1024*1024)throw Error('日期明细超过安全读取预算')};
 const entity=async(id:EntityId)=>{
  const key='view:'+id,raw=await t.get(key);charge(key,raw);
  return raw===undefined?undefined:validate(JSON.parse(raw),key);
 };
 for(const [k,raw] of page)charge(k,raw);
 for(const [k,raw] of page.slice(0,limit)){
  signal?.throwIfAborted();const id=uuid(JSON.parse(raw),'entity'),row=await entity(id);
  if(kind==='task'){
   if(!eligible(row)||!taskKeys(row,zone).includes(k))throw Error('invalid P3 drill task');
   rows.push({id:row.id,title:row.title,listId:row.listId,status:row.status,deletedAt:null,completedAt:row.completedAt,date:day(row.start)??'',duration:row.durationMinutes,points:row.points});
  }else{
   if(row?.kind!=='focus')throw Error('invalid P3 drill focus');
   const f=statisticsFocus(row);if(!f||fKey(f,zone,listId)!==k)throw Error('invalid P3 drill focus');
   if(f.taskId&&!owners.has(f.taskId))owners.set(f.taskId,await entity(f.taskId));
   const owner=f.taskId?owners.get(f.taskId):undefined,available=owner?.kind==='task'&&owner.status!=='deleted';
   if(listId!==null&&activeScope(owner)!==listId)throw Error('invalid P3 drill scope');
   rows.push({...f,title:available?owner.title||'未绑定或已移除任务':'未绑定或已移除任务',availableTask:available});
  }
 }
 signal?.throwIfAborted();
 return {viewVersion:version,zone,date,scopeListId:listId,kind,rows,next:page.length>limit?{version,zone,date,listId,kind,after:page[limit-1][0]} satisfies DrillCursor:null};
}
export class EvidenceBudgetExceeded extends Error {}
export class EvidenceBudget{
 private count=0;private bytes=0;
 take(k:string,raw:string|undefined){if(++this.count>100000||(this.bytes+=(k.length+(raw?.length??0))*4)>24*1024*1024)throw new EvidenceBudgetExceeded('预测证据超过安全读取预算')}
}
// The store supports a prefix and an exclusive lower bound. Use a month
// prefix up to each complete month end. Split the final partial month into
// complete groups of days (01–09, 10–19, 20–29) and single days. This never
// reads records from the future, even for a historical report.
function* sampleRanges(scope:string,since:string,today:string){
 const end=shiftDay(today,1);
 for(let date=since;date<end;){
  const month=date.slice(0,8),nextMonth=shiftDay(month+'01',31).slice(0,8)+'01';
  if(nextMonth<=end){
   yield {prefix:scope+month,after:scope+date};
   date=nextMonth;
   continue;
  }
  const group=date.slice(0,9);
  if(group+'9'<=today){
   yield {prefix:scope+group,after:scope+date};
   date=shiftDay(group+'9',1);
   continue;
  }
  yield {prefix:scope+date+':',after:undefined};
  date=shiftDay(date,1);
 }
}

export async function readDurationEvidence(t:RecordTransaction,today:string,zone:string,listId:EntityId|null,budget:EvidenceBudget,signal?:AbortSignal){
 const samples:DurationEvidence[]=[];
 const scope=sampleScope(listId),since=shiftDay(today,-179);
 let previous='',inDay=0;
 for(const range of sampleRanges(scope,since,today)){
  let after=range.after;
  for(;;){
   signal?.throwIfAborted();
   const page=await t.scan(range.prefix,200,after);
   signal?.throwIfAborted();
   for(const [k,raw] of page){
    const day=k.slice(scope.length,scope.length+10);
    if(day!==previous){previous=day;inDay=0}
    // Preserve the existing logical budget, including the one-row
    // lookahead at each per-day page boundary (rows 201, 401, ...).
    if(inDay>0&&inDay%200===0)budget.take(k,raw);
    budget.take(k,raw);
    inDay++;
    const v=JSON.parse(raw) as DurationEvidence;
    uuid(v.id,'entity');
    if(day<since||day>today||v.date!==day||!Number.isSafeInteger(v.completedAt)||!Number.isSafeInteger(v.firstFocus)||v.firstFocus>=v.completedAt||
       !Number.isInteger(v.estimate)||v.estimate<1||v.estimate>10080||!Number.isFinite(v.actual)||v.actual<=0)throw Error('invalid P3 duration evidence');
    const at=new Date(v.completedAt).toISOString();
    if(!instant(at)||aggregateDateOf(zone,at)!==day||k!==samplePrefix(listId,day)+at+':'+v.id)throw Error('invalid P3 duration evidence');
    samples.push(v);
   }
   if(page.length<200)break;
   after=page[page.length-1][0];
  }
 }
 // Preserve exact old ordering, including UTC ties and unusual zone history.
 return samples.sort((a,b)=>a.completedAt-b.completedAt||a.id.localeCompare(b.id));
}
