import type {EntityRow,Cursor} from '../../core/v3/contracts.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {dayProjector,shiftDay} from '../../core/v3/planning.ts';
import {statisticsFocus} from '../../core/v3/statistics.ts';
import type {RecordTransaction} from './record-store.ts';
import {get,put} from './record-json.ts';

// Disposable image-local projection. Independent version: R5.7 already
// advances the derived fence but does not know these records.
export const aggregateState='view-aggregate-state',aggregatePrefix='view-aggregate:';
const totalsKey=aggregatePrefix+'totals';
export type AggregateState={schema:1;zone:string;version:Cursor;phase:'clean'|'fill'|'ready';after:string|null};
type Totals=[active:number,pending:number];
type Day=[completed:number,focusCount:number,focusMs:number];
type Delta=Map<string,number[]>;
export const localZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
export const newAggregateState=(version:Cursor,phase:AggregateState['phase']='clean'):AggregateState=>({schema:1,zone:localZone(),version,phase,after:null});
export function parseAggregateState(raw:string|undefined):AggregateState|undefined{
 if(raw===undefined)return;
 try{
  const s=JSON.parse(raw);
  if(s?.schema===1&&typeof s.zone==='string'&&typeof s.version==='string'&&['clean','fill','ready'].includes(s.phase)&&(s.after===null||s.phase==='fill'&&typeof s.after==='string'&&/^view:[0-9a-f-]{36}$/.test(s.after)))return s;
 }catch{/* invalid metadata is disposable */}
}
export async function currentAggregateState(t:RecordTransaction,version:Cursor,zone=localZone(),stateKey=aggregateState){
 const s=parseAggregateState(await t.get(stateKey));
 return s?.version===version&&s.zone===zone?s:undefined;
}
// Use the caller transaction, including its speculative overlays. Never
// bless a stale state when the authoritative version advances.
export function guardAggregateWrite(t:RecordTransaction,stateKey=aggregateState):RecordTransaction{
 let cached:Promise<AggregateState|undefined>|undefined;
 const state=()=>cached??=(async()=>{const m=await get<{viewVersion:Cursor}>(t,'meta');return m?currentAggregateState(t,m.viewVersion,localZone(),stateKey):undefined})();
 return {...t,async get(k){if(k!==stateKey)return t.get(k);const s=await state();return s===undefined?undefined:JSON.stringify(s)},
  async put(k,raw){
   if(k===stateKey){await t.put(k,raw);cached=Promise.resolve(parseAggregateState(raw));return}
   if(k!=='meta'){await t.put(k,raw);return}
   const s=await state();await t.put(k,raw);
   const v:Cursor=JSON.parse(raw).viewVersion;
   if(s&&s.version!==v){const next={...s,version:v};await put(t,stateKey,next);cached=Promise.resolve(next)}
  },
  async remove(k){await t.remove(k);if(k===stateKey)cached=Promise.resolve(undefined)}
 };
}
const validNumber=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export function aggregateVector(raw:string|undefined,length:number){
 if(raw===undefined)return Array<number>(length).fill(0);
 const v:unknown=JSON.parse(raw);
 if(!Array.isArray(v)||v.length!==length||!v.every(validNumber))throw Error('invalid statistics aggregate bucket');
 return v as number[];
}
const monthKey=(day:string,prefix=aggregatePrefix)=>prefix+'month:'+day.slice(0,7);
// Keep one formatter for an explicit zone, never a date or the device's
// current zone. A reader keeps its own function if another zone takes over.
let projection:{zone:string;day:ReturnType<typeof dayProjector>}|undefined;
export function aggregateDayProjector(zone:string){
 if(!projection||projection.zone!==zone)projection={zone,day:dayProjector(zone)};
 return projection.day;
}
export function aggregateDateOf(zone:string,at:string){
 const date=aggregateDayProjector(zone)({kind:'instant',timestamp:at});
 if(!civilDay(date))throw Error('invalid aggregate day');return date;
}
function add(d:Delta,k:string,length:number,i:number,n:number){
 let v=d.get(k);if(!v){v=Array<number>(length).fill(0);d.set(k,v)}
 v[i]+=n;
}
function contribution(d:Delta,r:EntityRow|undefined,zone:string,sign:number){
 if(r?.kind==='task'&&r.status!=='deleted'){
  add(d,totalsKey,2,0,sign);
  if(r.status==='pending')add(d,totalsKey,2,1,sign);
  else if(r.completedAt){const date=aggregateDateOf(zone,r.completedAt);add(d,monthKey(date),93,(Number(date.slice(8))-1)*3,sign)}
 }else if(r?.kind==='focus'){
  const f=statisticsFocus(r);if(!f)return;
  const date=aggregateDateOf(zone,f.startedAt),k=monthKey(date),i=(Number(date.slice(8))-1)*3;
  add(d,k,93,i+1,sign);add(d,k,93,i+2,sign*Math.round(f.seconds*1000));
 }
}
async function apply(t:RecordTransaction,d:Delta){
 for(const [k,delta] of d){
  if(delta.every(n=>n===0))continue;
  const v=aggregateVector(await t.get(k),delta.length).map((n,i)=>n+delta[i]);
  if(!v.every(validNumber)||k===totalsKey&&v[1]>v[0])throw Error('invalid statistics aggregate delta');
  if(v.every(n=>n===0))await t.remove(k);else await put(t,k,v);
 }
}
// A title, rank or list change has no effect on global contributions.
// Focus stays global even if its task is moved or removed.
function signature(r:EntityRow|undefined){
 if(r?.kind==='task'&&r.status!=='deleted')return 'task:'+r.status+':'+(r.completedAt??'');
 if(r?.kind==='focus'){const f=statisticsFocus(r);if(f)return 'focus:'+f.startedAt+':'+Math.round(f.seconds*1000)}
 return '';
}
export async function updateStatisticsAggregate(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow|undefined){
 if(signature(old)===signature(row))return;
 const s=parseAggregateState(await t.get(aggregateState));if(!s||s.phase==='clean')return;
 const id=(row??old)!.id;
 if(s.phase==='fill'&&(s.after===null||'view:'+id>s.after))return;
 const d:Delta=new Map();contribution(d,old,s.zone,-1);contribution(d,row,s.zone,1);await apply(t,d);
}
// Group a bounded batch's contributions by month, not one put per row.
export async function addAggregateBatch(t:RecordTransaction,rows:readonly EntityRow[],zone:string){
 const d:Delta=new Map();for(const row of rows)contribution(d,row,zone,1);await apply(t,d);
}
export type StatisticsOverview={viewVersion:Cursor;today:string;zone:string;active:number;pending:number;balance:number;days:{date:string;completed:number;focusCount:number;focusMs:number}[]};
export async function readActivityDays(t:RecordTransaction,since:string,until:string,prefix=aggregatePrefix,signal?:AbortSignal){
 const months=new Map<string,number[]>(),days:StatisticsOverview['days']=[];
 for(let date=since;date<=until;date=shiftDay(date,1)){
  const k=monthKey(date,prefix);
  let v=months.get(k);
  if(!v){
   signal?.throwIfAborted();
   v=aggregateVector(await t.get(k),93);
   signal?.throwIfAborted();
   months.set(k,v);
  }
  const j=(Number(date.slice(8))-1)*3,[completed,focusCount,focusMs]=v.slice(j,j+3) as Day;
  days.push({date,completed,focusCount,focusMs});if(date===until)break;
 }
 return days;
}
async function checkedTotals(t:RecordTransaction,prefix:string){
 const [active,pending]=aggregateVector(await t.get(prefix+'totals'),2) as Totals;
 if(pending>active)throw Error('invalid statistics aggregate totals');
 return {active,pending};
}
// Drill pages still validate the totals and the full target month vector.
// Other months do not participate in this day's counts.
export async function readActivityDay(t:RecordTransaction,date:string,prefix=aggregatePrefix){
 await checkedTotals(t,prefix);
 const [day]=await readActivityDays(t,date,date,prefix);
 return day;
}
export async function readStatisticsOverview(t:RecordTransaction,version:Cursor,today:string,zone:string,balance:number,prefix=aggregatePrefix):Promise<StatisticsOverview>{
 const {active,pending}=await checkedTotals(t,prefix);
 const days=await readActivityDays(t,shiftDay(today,-363),today,prefix);
 return {viewVersion:version,today,zone,active,pending,balance,days};
}
