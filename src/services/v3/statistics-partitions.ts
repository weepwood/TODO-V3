import type {EntityRow,EntityId,Cursor,HabitRow,CheckinRow} from '../../core/v3/contracts.ts';
import {canonical,quantityValue} from '../../core/v3/contracts.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {shiftDay} from '../../core/v3/planning.ts';
import {habitTrendAccumulator} from '../../core/v3/habit-statistics.ts';
import {taskPoints} from '../../core/points.ts';
import type {RecordTransaction} from './record-store.ts';
import {put} from './record-json.ts';
import {aggregateDayProjector,aggregateDateOf,aggregateVector,currentAggregateState,localZone,newAggregateState,parseAggregateState} from './statistics-aggregate.ts';

export const partitionState='view-p2-aggregate-state',partitionPrefix='view-p2-aggregate:';
const scope=(id:EntityId|null)=>partitionPrefix+'task:'+(id??'all')+':';
const habitKey=(id:EntityId,month:string)=>partitionPrefix+'habit:'+id+':'+month;
const dayIndex=(day:string)=>Number(day.slice(8))-1;
const monthIndex=(day:string)=>Number(day.slice(5,7))-1;
const dayDiff=(a:string,b:string)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000;
const safe=(n:number)=>Number.isSafeInteger(n)&&n>=0;
type Deltas=Map<string,number[]>;
function add(d:Deltas,key:string,length:number,i:number,n:number){
 if(n===0)return;
 let v=d.get(key);if(!v){v=Array<number>(length).fill(0);d.set(key,v)}v[i]+=n;
}
function taskContribution(d:Deltas,r:EntityRow|undefined,zone:string,sign:number){
 if(r?.kind!=='task'||r.status==='deleted')return;
 const date=aggregateDayProjector(zone)(r.start),plan=civilDay(date)?date:null;
 const done=r.status==='completed'&&r.completedAt?aggregateDateOf(zone,r.completedAt):null,p=taskPoints(r);
 const diff=done&&plan?dayDiff(done,plan):null;
 for(const prefix of [scope(null),scope(r.listId)]){
  const slot=(day:string,i:number,n=1)=>add(d,prefix+'month:'+day.slice(0,7),217,dayIndex(day)*7+i,sign*n);
  if(plan){
   slot(plan,0);
   if(done&&diff!==null){
    if(diff<=0)slot(plan,1);
    else if(diff<90)add(d,prefix+'late:'+plan,89,diff-1,sign);
    slot(done,2);if(done<=plan)slot(done,3);
   }
  }
  if(done&&p){
   const values=[Math.max(0,p),Math.max(0,-p),1],year=done.slice(0,4);
   for(let i=0;i<3;i++){
    slot(done,4+i,values[i]);
    for(let depth=0;depth<4;depth++)add(d,prefix+'years:'+year.slice(0,depth),30,Number(year[depth])*3+i,sign*values[i]);
    add(d,prefix+'year:'+year,36,monthIndex(done)*3+i,sign*values[i]);
   }
  }
 }
}
function checkinContribution(d:Deltas,r:EntityRow|undefined,sign:number){
 if(r?.kind!=='checkin')return;
 const k=habitKey(r.habitId,r.day.slice(0,7)),i=dayIndex(r.day)*2;
 add(d,k,62,i,sign*(r.amount+1));add(d,k,62,i+1,sign*(r.targetAtRecord??0));
}
function signature(r:EntityRow|undefined){
 if(r?.kind==='task'&&r.status!=='deleted')return canonical([r.kind,r.listId,r.status,r.start,r.completedAt,r.points]);
 if(r?.kind==='checkin')return canonical([r.kind,r.habitId,r.day,r.amount,r.targetAtRecord??null]);
 return '';
}
async function apply(t:RecordTransaction,d:Deltas){
 for(const [k,delta] of d){
  if(delta.every(n=>n===0))continue;
  const v=aggregateVector(await t.get(k),delta.length).map((n,i)=>n+delta[i]);
  if(!v.every(safe))throw Error('invalid P2 aggregate delta');
  if(k.startsWith(partitionPrefix+'habit:'))for(let i=0;i<62;i+=2)if(v[i]>1000000001||!quantityValue(v[i+1])||v[i]===0&&v[i+1]!==0)throw Error('invalid habit aggregate slot');
  if(v.every(n=>n===0))await t.remove(k);else await put(t,k,v);
 }
}
export async function updateStatisticsPartitions(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 if(signature(old)===signature(row))return;
 const s=parseAggregateState(await t.get(partitionState));if(!s||s.phase==='clean')return;
 if(s.phase==='fill'&&(s.after===null||'view:'+(row??old)!.id>s.after))return;
 const d:Deltas=new Map();taskContribution(d,old,s.zone,-1);taskContribution(d,row,s.zone,1);checkinContribution(d,old,-1);checkinContribution(d,row,1);await apply(t,d);
}
export async function maintainStatisticsPartitions(t:RecordTransaction,version:Cursor,batch:number,validate:(row:unknown,k:string)=>EntityRow){
 let s=await currentAggregateState(t,version,localZone(),partitionState);
 if(!s){s=newAggregateState(version);await put(t,partitionState,s)}
 if(s.phase==='ready')return true;
 if(s.phase==='clean'){
  const page=await t.scan(partitionPrefix,batch+1);
  for(const [k] of page.slice(0,batch))await t.remove(k);
  if(page.length<=batch)await put(t,partitionState,{...s,phase:'fill'});
  return false;
 }
 const page=await t.scan('view:',batch+1,s.after??undefined),d:Deltas=new Map();
 for(const [k,raw] of page.slice(0,batch)){
  const row=validate(JSON.parse(raw),k);taskContribution(d,row,s.zone,1);checkinContribution(d,row,1);
 }
 await apply(t,d);
 const done=page.length<=batch;await put(t,partitionState,{...s,phase:done?'ready':'fill',after:done?null:page[batch-1][0]});return done;
}
type PointCounts=[number,number,number];
const pointSummary=([positive,negative,count]:PointCounts)=>({positive,negative:-negative||0,net:positive-negative,count});
function accumulate(target:PointCounts,v:number[],offset:number){for(let i=0;i<3;i++){target[i]+=v[offset+i];if(!safe(target[i]))throw Error('invalid P2 point total')}}
const ratio=(n:number,d:number)=>d?Math.round(n/d*1000)/10:null;
// Each month contains 31 seven-slot days. The final three slots are
// positive points, absolute negative points, and the number of awards.
async function taskMonth(t:RecordTransaction,prefix:string,day:string){
 return aggregateVector(await t.get(prefix+'month:'+day.slice(0,7)),217);
}
function monthPoints(v:number[],until:string){
 const result:PointCounts=[0,0,0];
 for(let n=0;n<=dayIndex(until);n++)accumulate(result,v,n*7+4);
 return result;
}
export async function readMonthlyPoints(t:RecordTransaction,until:string){
 const month=await taskMonth(t,scope(null),until);
 return pointSummary(monthPoints(month,until)).net;
}

// A review needs only the requested interval. The statistics screen also
// requests lifetime totals and reuses the current month already read here.
export async function readTaskPeriod(t:RecordTransaction,today:string,range:number,listId:EntityId|null,signal?:AbortSignal){
 if(!Number.isInteger(range)||range<1||range>90)throw Error('invalid task partition range');
 const prefix=scope(listId),period:PointCounts=[0,0,0];
 // Dates are visited in order, so retain just the current bucket.
 let loaded='',v:number[]=[];
 let planned=0,plannedDone=0,dated=0,onTime=0;
 const daily:{date:string;positive:number;negative:number;net:number;count:number}[]=[];
 for(let i=range-1;i>=0;i--){
  signal?.throwIfAborted();
  const date=shiftDay(today,-i),month=date.slice(0,7),j=dayIndex(date)*7;
  if(month!==loaded){
   v=await taskMonth(t,prefix,date);loaded=month;
   signal?.throwIfAborted();
  }
  planned+=v[j];plannedDone+=v[j+1];dated+=v[j+2];onTime+=v[j+3];
  if(i&&v[j]){
   const late=aggregateVector(await t.get(prefix+'late:'+date),89);
   for(let k=0;k<i;k++)plannedDone+=late[k];
  }
  const counts=v.slice(j+4,j+7) as PointCounts;accumulate(period,counts,0);
  daily.push({date,...pointSummary(counts)});
 }
 if(![planned,plannedDone,dated,onTime].every(safe)||plannedDone>planned||onTime>dated)throw Error('invalid P2 efficiency totals');
 const efficiency={planned,plannedDone,dated,onTime,completionRate:ratio(plannedDone,planned),onTimeRate:ratio(onTime,dated)};
 return {efficiency,points:{period:pointSummary(period),daily},monthToDate:monthPoints(v,today)};
}
export async function readTaskPartitions(t:RecordTransaction,today:string,range:number,listId:EntityId|null,signal?:AbortSignal){
 const {efficiency,points,monthToDate}=await readTaskPeriod(t,today,range,listId,signal);
 const prefix=scope(listId),total:PointCounts=[0,0,0];
 // Strictly earlier years, then months and days in the current year.
 const year=today.slice(0,4);
 for(let depth=0;depth<4;depth++){
  signal?.throwIfAborted();
  const v=aggregateVector(await t.get(prefix+'years:'+year.slice(0,depth)),30);
  for(let n=0;n<Number(year[depth]);n++)accumulate(total,v,n*3);
 }
 signal?.throwIfAborted();
 const y=aggregateVector(await t.get(prefix+'year:'+year),36);
 for(let n=0;n<monthIndex(today);n++)accumulate(total,y,n*3);
 accumulate(total,monthToDate,0);
 return {efficiency,points:{total:pointSummary(total),...points}};
}
class HabitPartitionBudgetExceeded extends Error {}
// A separate bounded-work budget includes empty month probes; large
// unconfigured catalogues must not bypass it just because they have no trend.
class HabitPartitionBudget{
 private count=0;private bytes=0;
 take(key:string,raw:string|undefined){
  if(++this.count>100000||(this.bytes+=(key.length+(raw?.length??0))*4)>24*1024*1024)throw new HabitPartitionBudgetExceeded();
 }
}
export async function readHabitPartition(t:RecordTransaction,habit:HabitRow,today:string,days:number,signal?:AbortSignal,budget?:HabitPartitionBudget){
 const months=new Map<string,number[]>(),records:Pick<CheckinRow,'habitId'|'day'|'amount'|'targetAtRecord'>[]=[];
 for(let i=days-1;i>=0;i--){
  signal?.throwIfAborted();const day=shiftDay(today,-i),m=day.slice(0,7);let v=months.get(m);
  if(!v){const k=habitKey(habit.id,m),raw=await t.get(k);budget?.take(k,raw);v=aggregateVector(raw,62);months.set(m,v)}
  const j=dayIndex(day)*2,amount=v[j],target=v[j+1];
  if(amount>1000000001||!quantityValue(target)||!amount&&target)throw Error('invalid habit aggregate slot');
  if(amount)records.push({habitId:habit.id,day,amount:amount-1,...(target?{targetAtRecord:target}:{})});
 }
 return records;
}
export async function readHabitPartitions(t:RecordTransaction,today:string,range:number,validate:(row:unknown,k:string)=>EntityRow,signal?:AbortSignal){
 // Only configured habits consume the existing 100000 habit-day trend
 // budget. Exceeding it does not invalidate the independent checkin count.
 const trend=habitTrendAccumulator(today),since=shiftDay(today,1-range),budget=new HabitPartitionBudget();
 let habitCount=0,configured=0,after:string|undefined;
 try{
  for(;;){
   signal?.throwIfAborted();
   const page=await t.scan('view-kind:habit:',101,after);
   for(const [k,raw] of page){
    // Charge even the lookahead row (it may be read again on the next page).
    budget.take(k,raw);
   }
   for(const [k,raw] of page.slice(0,100)){
    signal?.throwIfAborted();const id=JSON.parse(raw),key='view:'+id,body=await t.get(key);budget.take(key,body);
    if(body===undefined)throw Error('missing habit aggregate owner');
    const habit=validate(JSON.parse(body),key);
    if(habit.kind!=='habit'||k!=='view-kind:habit:'+habit.id)throw Error('invalid habit aggregate owner');
    const hasRhythm=!!habit.rhythm?.length;
    if(hasRhythm)configured++;
    trend.habit(habit);
    // No rhythm (or no usable trend) requires only the requested period.
    const days=hasRhythm&&configured*180<=100000?180:range;
    for(const r of await readHabitPartition(t,habit,today,days,signal,budget)){
     if(r.amount<(r.targetAtRecord??habit.target))continue;
     trend.achieved(habit.id,r.day);if(r.day>=since)habitCount++;
    }
   }
   if(page.length<=100)break;
   after=page[99][0];
  }
 }catch(error){if(error instanceof HabitPartitionBudgetExceeded)return null;throw error}
 return {habitCount,habitTrend:trend.result()};
}
