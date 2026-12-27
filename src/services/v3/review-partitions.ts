import {monthStart,reviewMonthEnds} from '../../core/review-calendar.ts';
import {v3ReviewTime,reviewDeviation} from '../../core/review-duration.ts';
import type {Cursor,EntityId,EntityRow,TaskRow} from '../../core/v3/contracts.ts';
import {canonical,exact,uuid,validRank} from '../../core/v3/contracts.ts';
import {dayProjector,shiftDay} from '../../core/v3/planning.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {conflictsOf,reviewAction,timedInstant} from '../../core/v3/review.ts';
import type {BusyRange,ReviewRange} from '../../core/v3/review.ts';
import type {RecordTransaction} from './record-store.ts';
import {put} from './record-json.ts';
import {aggregatePrefix,aggregateDateOf,aggregateVector,currentAggregateState,localZone,newAggregateState,parseAggregateState,readActivityDays} from './statistics-aggregate.ts';
import {readMonthlyPoints,readTaskPeriod,readHabitPartition} from './statistics-partitions.ts';
import {EvidenceBudget,EvidenceBudgetExceeded,readDrillPage,validateDrillCursor,ownerPrefix,parseOwned} from './statistics-evidence.ts';
import type {DrillCursor} from './statistics-evidence.ts';

export const reviewPartitionState='view-p4-aggregate-state',reviewPartitionPrefix='view-p4-aggregate:';
const prefix=reviewPartitionPrefix;
type Validate=(row:unknown,k:string)=>EntityRow;
const taskOrder=(r:TaskRow)=>r.listId+':'+r.sortKey+':'+r.id;
const planKey=(kind:'planned'|'pending',day:string,r:TaskRow)=>prefix+kind+':'+day+':'+taskOrder(r);
const busyKey=(id:EntityId)=>prefix+'busy:'+id;
const monthKey=(day:string)=>prefix+'month:'+day.slice(0,7);
type Projection={records:Map<string,unknown>;slots:[string,number,number,number][]};
const empty=():Projection=>({records:new Map(),slots:[]});
function project(r:EntityRow|undefined,zone:string):Projection{
 const p=empty();if(!r)return p;
 const day=dayProjector(zone),ranges:BusyRange[]=[];let unresolved=0,plannedDay:string|null=null;
 const add=(id:string,start:number|null,end:number|null)=>{if(start===null||end===null||end<=start){unresolved++;return}ranges.push({id,start,end})};
 if(r.kind==='task'&&r.status!=='deleted'){
  plannedDay=day(r.start);
  if(plannedDay){
   p.records.set(planKey('planned',plannedDay,r),r.id);
   const i=(Number(plannedDay.slice(8))-1)*4;
   p.slots.push([monthKey(plannedDay),124,i,r.durationMinutes]);
   if(r.status==='pending'){
    p.records.set(planKey('pending',plannedDay,r),r.id);p.slots.push([monthKey(plannedDay),124,i+1,1]);
    const year=plannedDay.slice(0,4);
    for(let d=0;d<4;d++)p.slots.push([prefix+'pending-years:'+year.slice(0,d),10,Number(year[d]),1]);
    p.slots.push([prefix+'pending-year:'+year,12,Number(plannedDay.slice(5,7))-1,1]);
   }
  }
  if(r.status==='pending'){
   if(r.start&&r.start.kind!=='date'){const at=timedInstant(r.start);add(r.id,at,at===null?null:at+(r.plan?.minutes??r.durationMinutes)*60000)}
   for(const segment of r.plan?.segments??[]){const at=timedInstant({kind:'floating',dateTime:segment.dateTime});add(r.id,at,at===null?null:at+segment.minutes*60000)}
  }
  if(r.status==='completed'&&r.completedAt&&r.deadline){
   const done=aggregateDateOf(zone,r.completedAt),i=(Number(done.slice(8))-1)*4,at=timedInstant(r.deadline);
   if(r.deadline.kind==='date'||at!==null){
    p.slots.push([monthKey(done),124,i+2,1]);
    if(r.deadline.kind==='date'?done<=r.deadline.date:Date.parse(r.completedAt)<=at!)p.slots.push([monthKey(done),124,i+3,1]);
   }
  }
 }else if(r.kind==='calendar'&&!r.archived&&r.start.kind!=='date')add('calendar:'+r.id,timedInstant(r.start),timedInstant(r.end));
 if(ranges.length||unresolved)p.records.set(busyKey(r.id),{plannedDay,ranges,unresolved});
 return p;
}
function signature(r:EntityRow|undefined){
 if(r?.kind==='task'&&r.status!=='deleted')return canonical([r.status,r.listId,r.sortKey,r.start,r.durationMinutes,r.plan??null,r.completedAt,r.deadline]);
 if(r?.kind==='calendar')return canonical([r.archived,r.start,r.end]);return '';
}
async function apply(t:RecordTransaction,a:Projection,b:Projection){
 for(const k of a.records.keys())if(!b.records.has(k))await t.remove(k);
 for(const [k,v] of b.records)if(!a.records.has(k)||canonical(a.records.get(k))!==canonical(v))await put(t,k,v);
 const deltas=new Map<string,number[]>();
 for(const [projection,sign] of [[a,-1],[b,1]] as const)for(const [k,n,i,value] of projection.slots){
  let v=deltas.get(k);if(!v){v=Array<number>(n).fill(0);deltas.set(k,v)}v[i]+=sign*value;
 }
 for(const [k,d] of deltas){if(d.every(n=>n===0))continue;const v=aggregateVector(await t.get(k),d.length).map((n,i)=>n+d[i]);if(v.some(n=>!Number.isSafeInteger(n)||n<0))throw Error('invalid P4 aggregate delta');if(v.every(n=>n===0))await t.remove(k);else await put(t,k,v)}
}
export async function updateReviewPartitions(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 if(signature(old)===signature(row))return;
 const s=parseAggregateState(await t.get(reviewPartitionState));if(!s||s.phase==='clean'||s.phase==='fill'&&(s.after===null||'view:'+(row??old)!.id>s.after))return;
 await apply(t,project(old,s.zone),project(row,s.zone));
}
export async function maintainReviewPartitions(t:RecordTransaction,version:Cursor,batch:number,validate:Validate){
 let s=await currentAggregateState(t,version,localZone(),reviewPartitionState);
 if(!s){s=newAggregateState(version);await put(t,reviewPartitionState,s)}
 if(s.phase==='ready')return true;
 if(s.phase==='clean'){
  const page=await t.scan(prefix,batch+1);for(const [k] of page.slice(0,batch))await t.remove(k);
  if(page.length<=batch)await put(t,reviewPartitionState,{...s,phase:'fill'});return false;
 }
 const page=await t.scan('view:',batch+1,s.after??undefined);
 // Merge deltas across a batch; never scan historical rows in a foreground write.
 const combined=empty();for(const [k,raw] of page.slice(0,batch)){
  const p=project(validate(JSON.parse(raw),k),s.zone);
  for(const [key,value] of p.records)combined.records.set(key,value);combined.slots.push(...p.slots);
 }
 await apply(t,empty(),combined);
 const done=page.length<=batch;await put(t,reviewPartitionState,{...s,phase:done?'ready':'fill',after:done?null:page[batch-1][0]});return done;
}
export async function reviewPartitionsReady(t:RecordTransaction,version:Cursor,zone=localZone()){
 return (await currentAggregateState(t,version,zone,reviewPartitionState))?.phase==='ready';
}
// Charge every logical request including lookahead and missing keys; each
// independently unavailable section has its own unchanged legacy limits.
function bounded(t:RecordTransaction){
 const budget=new EvidenceBudget();
 return {...t,async get(k:string){const raw=await t.get(k);budget.take(k,raw);return raw},async scan(p:string,n?:number,a?:string){if(n===undefined||n>201)throw Error('unbounded review read');const rows=await t.scan(p,n,a);for(const [k,raw] of rows)budget.take(k,raw);return rows}};
}
export async function reviewSection<T>(t:RecordTransaction,fn:(tx:RecordTransaction)=>Promise<T>){
 try{return {status:'exact' as const,value:await fn(bounded(t))}}catch(e){if(e instanceof EvidenceBudgetExceeded)return {status:'budget' as const};throw e}
}
async function extras(t:RecordTransaction,p:ReviewRange){
 const months=new Map<string,number[]>();let plannedMinutes=0,outstanding=0,deadlineTotal=0,deadlineMet=0,overdue=0;
 const month=async(d:string)=>{const k=monthKey(d);let v=months.get(k);if(!v){v=aggregateVector(await t.get(k),124);months.set(k,v)}return v};
 for(let d=p.since;;d=shiftDay(d,1)){const v=await month(d),i=(Number(d.slice(8))-1)*4;plannedMinutes+=v[i];outstanding+=v[i+1];deadlineTotal+=v[i+2];deadlineMet+=v[i+3];if(d===p.until)break}
 const year=p.since.slice(0,4);
 for(let depth=0;depth<4;depth++){const v=aggregateVector(await t.get(prefix+'pending-years:'+year.slice(0,depth)),10);for(let i=0;i<Number(year[depth]);i++)overdue+=v[i]}
 const v=aggregateVector(await t.get(prefix+'pending-year:'+year),12);for(let i=0;i<Number(p.since.slice(5,7))-1;i++)overdue+=v[i];
 const m=await month(p.since);for(let i=0;i<Number(p.since.slice(8))-1;i++)overdue+=m[i*4+1];
 return {plannedMinutes,outstanding,overdue,deadlineTotal,deadlineMet};
}
const sum=(rows:readonly number[])=>rows.reduce((a,b)=>a+b,0);
const rangeDays=(p:ReviewRange)=>Math.round((Date.parse(p.until)-Date.parse(p.since))/86400000)+1;
export async function readReviewMetrics(t:RecordTransaction,p:ReviewRange,signal?:AbortSignal){
 signal?.throwIfAborted();
 const [activity,part,extra]=await Promise.all([
  readActivityDays(t,p.since,p.until,aggregatePrefix,signal),
  readTaskPeriod(t,p.until,rangeDays(p),null,signal),
  extras(t,p),
 ]);
 signal?.throwIfAborted();
 return {...extra,completed:sum(activity.map(d=>d.completed)),focusMinutes:Math.round(sum(activity.map(d=>d.focusMs))/60000),points:part.points.period.net,efficiency:part.efficiency,trend:activity.map((d,i)=>({date:d.date,completed:d.completed,focusMinutes:Math.round(d.focusMs/60000),points:part.points.daily[i].net}))};
}
export async function readReviewLongTrend(t:RecordTransaction,until:string,signal?:AbortSignal){
 signal?.throwIfAborted();
 if(!civilDay(until))throw Error('invalid review month');
 const ends=reviewMonthEnds(until),yearStart=until.slice(0,4)+'-01-01';
 const first=monthStart(ends[0]),current=until.slice(0,7);
 // Before the earliest supported year, render empty chart labels only.
 const since=civilDay(first)&&first<yearStart?first:yearStart;
 const activity=await readActivityDays(t,since,until,aggregatePrefix,signal);
 const byMonth=new Map<string,{completed:number;focusMs:number}>();
 let yearlyCompleted=0,yearlyMs=0;
 for(const day of activity){
  const key=day.date.slice(0,7);
  const totals=byMonth.get(key)??{completed:0,focusMs:0};
  totals.completed+=day.completed;
  totals.focusMs+=day.focusMs;
  byMonth.set(key,totals);
  if(day.date>=yearStart){yearlyCompleted+=day.completed;yearlyMs+=day.focusMs}
 }
 const months=[];
 for(const end of ends){
  signal?.throwIfAborted();
  const month=end.slice(0,7),totals=byMonth.get(month);
  const points=civilDay(end)?await readMonthlyPoints(t,end):0;
  months.push({month,completed:totals?.completed??0,focusMinutes:Math.round((totals?.focusMs??0)/60000),points});
 }
 signal?.throwIfAborted();
 const {completed:monthlyCompleted,focusMinutes:monthlyFocus}=months[months.length-1];
 return {goalProgress:{month:current,yearlyCompleted,yearlyFocus:Math.round(yearlyMs/60000),monthlyCompleted,monthlyFocus},months};
}
export async function readReviewHabits(t:RecordTransaction,p:ReviewRange,previous:ReviewRange,validate:Validate,signal?:AbortSignal){
 const habits:{id:EntityId;name:string;count:number}[]= [];let prior=0,after:string|undefined;
 for(;;){
  signal?.throwIfAborted();const page=await t.scan('view-kind:habit:',101,after);
  for(const [k,raw] of page.slice(0,100)){
   const id=uuid(JSON.parse(raw),'entity'),body=await t.get('view:'+id);if(body===undefined)throw Error('missing review habit');
   const row=validate(JSON.parse(body),'view:'+id);if(row.kind!=='habit'||k!=='view-kind:habit:'+row.id)throw Error('invalid review habit');
   const count=async(q:ReviewRange)=> (await readHabitPartition(t,row,q.until,rangeDays(q),signal)).filter(r=>r.amount>=(r.targetAtRecord??row.target)).length;
   habits.push({id,name:row.name,count:await count(p)});prior+=await count(previous);
  }
  if(page.length<=100)break;after=page[99][0];
 }
 return {habits,habitCount:sum(habits.map(h=>h.count)),previousHabitCount:prior};
}
export async function readReviewConflicts(t:RecordTransaction,p:ReviewRange,previous:ReviewRange,signal?:AbortSignal){
 const ranges:BusyRange[]=[],days=new Map<string,string>(),conflicted=(q:ReviewRange,ids:Set<string>)=>[...ids].filter(id=>{const d=days.get(id);return !!d&&d>=q.since&&d<=q.until}).sort();
 let after:string|undefined,unresolved=0,intervalCount=0;
 for(;;){
  signal?.throwIfAborted();const page=await t.scan(prefix+'busy:',101,after);
  for(const [k,raw] of page.slice(0,100)){
   const id=uuid(k.slice((prefix+'busy:').length),'entity'),v=JSON.parse(raw) as {plannedDay:string|null;ranges:BusyRange[];unresolved:number};
   if(v.plannedDay!==null&&!civilDay(v.plannedDay)||!Array.isArray(v.ranges)||v.ranges.length>31||!Number.isInteger(v.unresolved)||v.unresolved<0||v.unresolved>31)throw Error('invalid P4 busy fact');
   if(v.plannedDay)days.set(id,v.plannedDay);
   for(const r of v.ranges){if(r.id!==id&&r.id!=='calendar:'+id||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.end<=r.start)throw Error('invalid P4 interval');if(++intervalCount>100000)throw new EvidenceBudgetExceeded();ranges.push(r)}
   unresolved+=v.unresolved;
  }
  if(page.length<=100)break;after=page[99][0];
 }
 const ids=conflictsOf(ranges),current=conflicted(p,ids),prior=conflicted(previous,ids);
 return {current,previous:prior,conflictCount:current.length,previousConflictCount:prior.length,unresolvedIntervals:unresolved};
}
export type ReviewDetailKind='completed'|'focus'|'planned'|'outstanding'|'overdue'|'action';
export type ReviewDetailCursor={version:Cursor;zone:string;today:string;period:ReviewRange;kind:ReviewDetailKind;date:string|null;after:string|null;drill:DrillCursor|null};
function planRange(p:ReviewRange,kind:ReviewDetailKind){
 const base=prefix+(kind==='planned'?'planned:':'pending:');
 const since=kind==='planned'||kind==='outstanding'?p.since:null;
 const until=kind==='overdue'?shiftDay(p.since,-1):p.until;
 return {base,since,until};
}

// Validate the complete anchor before querying the index. A bad suffix
// could otherwise skip the entire period and look like an empty last page.
export function validateReviewCursor(cursor:ReviewDetailCursor|null,version:Cursor,zone:string,today:string,p:ReviewRange,kind:ReviewDetailKind){
 if(cursor===null)return;
 if(!exact(cursor,['version','zone','today','period','kind','date','after','drill'])||
    cursor.version!==version||cursor.zone!==zone||cursor.today!==today||!cursor.period||
    canonical(cursor.period)!==canonical(p)||cursor.kind!==kind)throw Error('invalid or stale review cursor');
 if(kind==='completed'||kind==='focus'){
  if(!civilDay(cursor.date)||cursor.date<p.since||cursor.date>p.until||cursor.after!==null)throw Error('invalid review cursor');
  validateDrillCursor(cursor.drill,version,zone,cursor.date,null,kind==='completed'?'task':'focus');
  return;
 }
 const {base,since,until}=planRange(p,kind);
 if(cursor.date!==null||cursor.drill!==null||typeof cursor.after!=='string'||!cursor.after.startsWith(base))throw Error('invalid review cursor');
 const parts=cursor.after.slice(base.length).split(':');
 if(parts.length!==4||!civilDay(parts[0])||since&&parts[0]<since||parts[0]>until||!validRank(parts[2]))throw Error('invalid review cursor');
 uuid(parts[1],'entity');uuid(parts[3],'entity');
}
function taskFact(row:TaskRow,zone:string){return {id:row.id,title:row.title,listId:row.listId,status:row.status,deletedAt:null,completedAt:row.completedAt,date:dayProjector(zone)(row.start)??'',duration:row.durationMinutes,points:row.points}}
export async function readReviewDetail(t:RecordTransaction,version:Cursor,zone:string,today:string,p:ReviewRange,kind:ReviewDetailKind,limit:number,cursor:ReviewDetailCursor|null,validate:Validate,signal?:AbortSignal){
 const next=(date:string|null,after:string|null,drill:DrillCursor|null):ReviewDetailCursor=>({version,zone,today,period:p,kind,date,after,drill});
 validateReviewCursor(cursor,version,zone,today,p,kind);
 if(kind==='completed'||kind==='focus'){
  const date=cursor?.date??p.until;
  const page=await readDrillPage(t,version,zone,date,null,kind==='completed'?'task':'focus',limit,cursor?.drill??null,validate,signal);
  return {rows:page.rows,next:page.next?next(date,null,page.next):date>p.since?next(shiftDay(date,-1),null,null):null};
 }
 const {base,since,until}=planRange(p,kind);
 const after=cursor?.after??(since?base+since:undefined);
 const page=await t.scan(base,limit+1,after),rows=[],actionLabels:Record<string,string>={};
 const inRange=([k]:readonly [string,string])=>k.slice(base.length,base.length+10)<=until;
 for(const [k,raw] of page.slice(0,limit)){
  signal?.throwIfAborted();if(!inRange([k,raw]))break;
  const id=uuid(JSON.parse(raw),'entity'),body=await t.get('view:'+id);if(body===undefined)throw Error('missing review detail task');
  const row=validate(JSON.parse(body),'view:'+id);
  if(row.kind!=='task'||row.status==='deleted'||kind!=='planned'&&row.status!=='pending')throw Error('invalid review detail owner');
  const date=dayProjector(zone)(row.start);if(!date||k!==planKey(kind==='planned'?'planned':'pending',date,row)||since&&date<since)throw Error('invalid review detail date');
  if(kind==='action'){const command=reviewAction(row,today,zone);if(command){rows.push(command);actionLabels[row.id]=row.title}}else rows.push(taskFact(row,zone));
 }
 return {rows,next:page.length>limit&&inRange(page[limit])?next(null,page[limit-1][0],null):null,...(kind==='action'?{actionLabels}:{})};
}
// Review's recorded-focus bias is NOT P3 prediction: overlapping valid
// sessions are summed, not excluded; no 180-day history cutoff.
export async function readReviewDeviation(t:RecordTransaction,version:Cursor,zone:string,p:ReviewRange,validate:Validate,signal?:AbortSignal){
 const deviation=reviewDeviation(v3ReviewTime.perMinute);
 for(let date=p.since;date<=p.until;date=shiftDay(date,1)){
  let cursor:DrillCursor|null=null;
  do{
   const page=await readDrillPage(t,version,zone,date,null,'task',100,cursor,validate,signal);
   for(const task of page.rows){
    if(!('duration' in task)||!task.completedAt)throw Error('invalid completed review fact');
    let after:string|undefined,elapsedMs=0;
    for(;;){
     signal?.throwIfAborted();const prefix=ownerPrefix(task.id),batch=await t.scan(prefix,201,after);
     for(const [k,raw] of batch.slice(0,200)){
      const {fact}=parseOwned(k,raw,task.id);
      if(aggregateDateOf(zone,fact.startedAt)<=date&&Date.parse(fact.endedAt)<=Date.parse(task.completedAt)){
       elapsedMs+=v3ReviewTime.units(fact.seconds);
      }
     }
     if(batch.length<=200)break;after=batch[199][0];
    }
    deviation.add(task.duration,elapsedMs);
   }
   cursor=page.next;
  }while(cursor);
  if(date===p.until)break;
 }
 return deviation.result();
}
