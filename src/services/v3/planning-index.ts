// Conservative, zone-independent month buckets. The original planning matcher
// is the only authority on overlap. Wide or unrepresentable spans use one
// spill key, bounding write amplification. Order within every bucket is the
// original lifecycle/catalog order, allowing a bounded union with old tokens.
import {uuid,validRank} from '../../core/v3/contracts.ts';
import type {EntityRow} from '../../core/v3/contracts.ts';
import {shiftDay,validDate} from '../../core/civil-date.ts';
import {planningDays} from '../../core/v3/planning.ts';
import type {PlanningQuery} from '../../core/v3/planning.ts';
import type {TemporalValue} from '../../core/v3/temporal.ts';
import type {RecordTransaction} from './record-store.ts';
export const planningPrefix='view-plan:',planningReady='view-plan-ready',planningProgress='view-plan-progress';
const MAX_BUCKETS=6;
function months(from:string,to:string,limit:number):string[]|null{
 if(!validDate(from)||!validDate(to)||from>to)return null;
 const result:string[]=[];
 let y=Number(from.slice(0,4)),m=Number(from.slice(5,7)),last=to.slice(0,7);
 for(;;){
  const bucket=String(y).padStart(4,'0')+String(m).padStart(2,'0');result.push(bucket);
  if(result.length>limit)return null;
  if(bucket===last.replace('-',''))return result;
  if(++m===13){m=1;y++}
 }
}
function envelope(row:EntityRow):string[]|null{
 const days:string[]=[];
 const add=(v:TemporalValue|null,minutes=0)=>{
  if(v===null)return;
  // Civil dates are invariant. Instants may project to the adjacent day in
  // either direction. Floating blocks can cross DST/date-line transitions;
  // use a deliberately loose three-day guard around elapsed duration.
  const raw=v.kind==='date'?v.date:v.kind==='floating'?v.dateTime.slice(0,10):v.timestamp.slice(0,10);
  if(v.kind==='date'){days.push(raw);return}
  if(v.kind==='floating'&&minutes===0){days.push(raw);return}
  days.push(shiftDay(raw,-2),shiftDay(raw,Math.ceil(minutes/1440)+3));
 };
 if(row.kind==='task'){
  if(row.status==='deleted')return [];
  add(row.start,row.status==='pending'?row.plan?.minutes??row.durationMinutes:0);add(row.deadline);
  if(row.status==='pending'){
   if(row.taskPeriod)days.push(row.taskPeriod.start,row.taskPeriod.end);
   for(const s of row.plan?.segments??[])add({kind:'floating',dateTime:s.dateTime},s.minutes);
  }
 }else if(row.kind==='calendar'){
  if(row.archived)return [];
  add(row.start);add(row.end);
 }else return [];
 if(!days.length)return [];
 if(days.some(d=>!validDate(d)))return null;
 days.sort();return months(days[0],days.at(-1)!,MAX_BUCKETS);
}
export function planningKeys(row:EntityRow):string[]{
 if(row.kind!=='task'&&row.kind!=='calendar')return [];
 const buckets=envelope(row)??['wide'];
 const kind=row.kind==='task'?'task':'event',suffix=row.kind==='task'?row.listId+':'+row.sortKey+':'+row.id:row.id;
 return buckets.map(b=>planningPrefix+kind+':'+b+':'+suffix);
}
export function planningBuckets(q:PlanningQuery){
 const days=planningDays(q),buckets=months(days[0],days.at(-1)!,3);
 return buckets?[...buckets,'wide']:null;
}
export function planningIdentity(kind:'task'|'calendar',suffix:string){
 if(kind==='calendar')return uuid(suffix,'entity');
 const parts=suffix.split(':');
 if(parts.length!==3||!validRank(parts[1]))throw Error('invalid planning bucket key');
 uuid(parts[0],'entity');return uuid(parts[2],'entity');
}
// At most four bounded ranges for the currently supported 42-day window.
// Every range returns limit items. The first limit unique ordered suffixes
// of their union are sufficient: an unseen suffix has at least limit
// distinct predecessors in its own range.
export async function planningCandidates(t:RecordTransaction,kind:'task'|'calendar',buckets:string[],listId:string|null,after:string|undefined,limit:number){
 const entries=new Map<string,string>();
 const kindPrefix=planningPrefix+(kind==='task'?'task':'event')+':';
 for(const bucket of buckets){
  const base=kindPrefix+bucket+':',prefix=base+(kind==='task'&&listId!==null?listId+':':'');
  for(const [k,raw] of await t.scan(prefix,limit,after===undefined?undefined:base+after)){
   const suffix=k.slice(base.length),id=planningIdentity(kind,suffix);
   if(raw!==JSON.stringify(id))throw Error('invalid planning bucket owner');
   entries.set(suffix,id);
  }
 }
 return [...entries].sort(([a],[b])=>a<b?-1:a>b?1:0).slice(0,limit);
}
