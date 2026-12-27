import {durationSampleAccumulator} from '../duration-samples.ts';
import type {DurationSample} from '../duration-samples.ts';
import {durationForecast,frozenDurationSamples} from '../duration-forecast.js';
import type {FrozenEstimate} from './plan-baseline.ts';
import {statisticsFocus} from './statistics.ts';
import {exact,uuid,focusActiveMs} from './contracts.ts';
import type {TaskRow,CalendarRow,FocusRow,EntityId,Cursor} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay,civilWeekday} from '../civil-date.ts';
import {elapsedWindow,uniqueWallInstant,localDate} from '../time-intervals.ts';
import {validateWeek,timed,deadline,focusReservationEnd} from './weekly-planning.ts';
import type {WorkWeek} from './weekly-planning.ts';
import {executionHeld,executionHoldLabel} from './next-action.ts';

const MINUTE=60000,MAX_PENDING=500,MAX_RANGES=10000,MAX_ROWS=100000;
export type ProjectForecastQuery={listId:EntityId;date:string;days:14|30|90;zone:string;week:WorkWeek;reserve:number;historical:boolean};
export type ForecastCalibration={count:number;factor:number|null};
export function forecastCalibration(samples:DurationSample<EntityId>[],frozenEstimates:FrozenEstimate[]):ForecastCalibration{
 const frozen=frozenDurationSamples({frozenEstimates},samples);
 const f=durationForecast(frozen,10000);
 return {count:Math.min(500,frozen.length),factor:f&&f.median>0?f.median/10000:null};
}
type Fact=Pick<TaskRow,'id'|'title'|'listId'|'durationMinutes'|'priority'|'createdAt'|'dependsOn'|'parentId'> & {release:number;due:number;reason:string|null};
type Range={start:number;end:number;listId:EntityId|null;taskId:EntityId|null};
type Candidate=Fact&{minutes:number|null};
type Slot={date:string;start:number;end:number};
type Placement={id:EntityId;title:string;listId:EntityId;minutes:number|null;placed:number;end:number|null;late:boolean;reason:string|null};
export function validateProjectForecast(q:unknown):asserts q is ProjectForecastQuery{
 if(!exact(q,['listId','date','days','zone','week','reserve','historical'])||!civilDay(q.date)||![14,30,90].includes(Number(q.days))||typeof q.days!=='number'||!civilDay(shiftDay(q.date,q.days-1))||q.zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||typeof q.reserve!=='number'||!Number.isInteger(q.reserve)||q.reserve<0||q.reserve>50||typeof q.historical!=='boolean')throw Error('交付预测参数无效');
 uuid(q.listId,'entity');validateWeek(q.week);
}
function midnight(date:string){return uniqueWallInstant(date,'00:00')}
// Union of time occupied by >=2 distinct lists, plus exact participating
// task identities. Two sweeps mark each range using only the best endpoints
// of two distinct lists, avoiding quadratic pair enumeration.
function conflictSummary(ranges:Range[],lo:number,hi:number){
 const clipped=ranges.filter(r=>r.listId!==null&&r.taskId!==null&&r.start<hi&&r.end>lo).map(r=>({...r,start:Math.max(lo,r.start),end:Math.min(hi,r.end)})).sort((a,b)=>a.start-b.start||a.end-b.end);
 const events=clipped.flatMap(r=>[{at:r.start,id:r.listId!,delta:1},{at:r.end,id:r.listId!,delta:-1}]).sort((a,b)=>a.at-b.at);
 const active=new Map<EntityId,number>();let cursor=lo,total=0;
 for(const e of events){if(active.size>1)total+=e.at-cursor;cursor=e.at;const n=(active.get(e.id)??0)+e.delta;if(n)active.set(e.id,n);else active.delete(e.id)}
 const tasks=new Set<EntityId>(),lists=new Set<EntityId>();
 const mark=(r:Range)=>{tasks.add(r.taskId!);lists.add(r.listId!)};
 const sweep=(rows:Range[],reverse:boolean)=>{
  let best:{id:EntityId;value:number}[]=[];
  for(const r of rows){
   const id=r.listId!,other=best.find(e=>e.id!==id);
   // Negate starts for the reverse sweep; the two best endpoints always
   // have different list identities. Adjacent intervals do not overlap.
   if(other&&(reverse?other.value>-r.end:other.value>r.start))mark(r);
   const value=reverse?-r.start:r.end;
   best=[...best.filter(e=>e.id!==id),{id,value:Math.max(value,best.find(e=>e.id===id)?.value??-Infinity)}].sort((a,b)=>b.value-a.value).slice(0,2);
  }
 };
 sweep(clipped,false);sweep(clipped.slice().reverse(),true);
 return {crossProjectMinutes:total/MINUTE,conflictListIds:[...lists].sort(),conflictTaskIds:[...tasks].sort()};
}
export function projectForecastAccumulator(query:ProjectForecastQuery,now:number){
 validateProjectForecast(query);if(!Number.isFinite(now)||query.date!==localDate(new Date(now)))throw Error('预测仅从当前本机自然日开始');
 const dates=Array.from({length:query.days},(_,i)=>shiftDay(query.date,i)),boundaries=dates.map(date=>({date,lo:midnight(date),hi:midnight(shiftDay(date,1)),hours:query.week[civilWeekday(date)]}));
 if(boundaries.some(b=>b.lo===null||b.hi===null||b.hi<=b.lo!))throw Error('预测范围存在不明确的当地日期');
 const lo=boundaries[0].lo!,hi=boundaries.at(-1)!.hi!,ranges:Range[]=[],facts=new Map<EntityId,Fact>(),completed=new Map<EntityId,number>(),running=new Set<EntityId>(),focus=new Map<EntityId,{start:number;end:number;ms:number}[]>();
 const history=query.historical?durationSampleAccumulator<EntityId>(query.date):null;
 let examined=0,bytes=0,unresolved=0,dateCalendars=0;
 const take=(cost=64)=>{if(++examined>MAX_ROWS||(bytes+=cost)>24*1024*1024)throw Error('交付预测读取超出安全预算，不展示部分结果')};
 const add=(a:number|null,z:number|null,listId:EntityId|null,taskId:EntityId|null=null)=>{
  if(a===null||z===null||!Number.isFinite(a)||!Number.isFinite(z)||z<=a){unresolved++;return}
  if(a<hi&&z>Math.max(lo,now)){if(ranges.length>=MAX_RANGES)throw Error('交付预测时间块超过10000项');ranges.push({start:a,end:z,listId,taskId})}
 };
 return {
  task(t:TaskRow){
   take(128+t.title.length*4+40*t.dependsOn.length);
   if(t.status==='completed'){
    const at=t.completedAt?Date.parse(t.completedAt):NaN;
    if(at<=now){
     completed.set(t.id,at);
     history?.completed(t.id,at,t.durationMinutes);
    }
    return;
   }
   if(t.status!=='pending')return;
   if(facts.size>=MAX_PENDING)throw Error('全工作区待办超过500项，无法生成完整的跨项目预测');
   const fixed=!!(t.start&&t.start.kind!=='date')||!!t.plan?.segments.length;
   if(t.start&&t.start.kind!=='date'){const a=timed(t.start);add(a,a===null?null:a+(t.plan?.minutes??t.durationMinutes)*MINUTE,t.listId,t.id)}
   for(const s of t.plan?.segments??[]){const a=timed({kind:'floating',dateTime:s.dateTime});add(a,a===null?null:a+s.minutes*MINUTE,t.listId,t.id)}
   const releaseDay=[query.date,t.start?.kind==='date'?t.start.date:query.date,t.taskPeriod?.start??query.date].sort().at(-1)!;
   const release=midnight(releaseDay),limit=deadline(t.deadline),periodEnd=t.taskPeriod?midnight(shiftDay(t.taskPeriod.end,1)):Infinity;
   const reason=executionHeld(t,query.date)?executionHoldLabel(t,query.date):fixed?'已有定时时间块，保留占用但不推断完成':t.plan?.locked?'计划已锁定':t.occurrence?'重复实例不自动预测后续执行':t.stage==='doing'?'正在执行，剩余工作待确认':release===null||limit===null||periodEnd===null?'日期或期限无法唯一解析':null;
   facts.set(t.id,{id:t.id,title:t.title,listId:t.listId,durationMinutes:t.durationMinutes,priority:t.priority,createdAt:t.createdAt,dependsOn:t.dependsOn,parentId:t.parentId,release:release??Infinity,due:Math.min(limit??Infinity,periodEnd??Infinity),reason});
  },
  calendar(r:CalendarRow){take();if(r.archived)return;if(r.start.kind==='date'){dateCalendars++;return}add(timed(r.start),timed(r.end),null)},
  focus(r:FocusRow){
   take();if(r.cycle?.phase==='break')return;
   if(r.status==='running'){if(r.taskId)running.add(r.taskId);if(!r.clock?.pausedAt)add(now,focusReservationEnd(r,now),null);return}
   if(r.status!=='finished'||!r.endedAt||!r.taskId)return;
   if(history?.hasTask(r.taskId)){
    const fact=statisticsFocus(r);
    if(fact)history.session(fact);
   }
   if(!facts.has(r.taskId))return;
   const start=Date.parse(r.startedAt),end=Date.parse(r.endedAt),ms=focusActiveMs(r);
   if(ms<=0)return;
   const rows=focus.get(r.taskId)??[];rows.push({start,end,ms});focus.set(r.taskId,rows);
  },
  historicalSamples(){return history?.result()??[]},
  result(version:Cursor,pendingCount:number,calibration:ForecastCalibration){
   if(unresolved)throw Error('存在无法唯一解析的时间块，未生成部分预测');
   if(!Number.isInteger(calibration.count)||calibration.count<0||calibration.factor!==null&&(!Number.isFinite(calibration.factor)||calibration.factor<=0))throw Error('无效历史校准');
   const factor=query.historical?calibration.factor??1:1;
   const candidates=new Map<EntityId,Candidate>();
   for(const t of facts.values()){
    const records=focus.get(t.id)??[];records.sort((a,b)=>a.start-b.start||a.end-b.end);
    const ambiguous=records.some((r,i)=>r.end>now||i>0&&r.start<records[i-1].end);
    const estimate=Math.ceil(t.durationMinutes*factor-records.reduce((n,r)=>n+r.ms,0)/MINUTE);
    const reason=t.reason??(running.has(t.id)?'正在专注':ambiguous?'专注记录重叠或晚于预测时点':estimate<=0?'已记录投入达到预计预算，剩余工作待确认':null);
    candidates.set(t.id,{...t,minutes:reason?null:estimate,reason});
   }
   const occupied=ranges.map(r=>[r.start,r.end] as const);
   const slots:Slot[]=[],days=boundaries.map(b=>{
    const conflict=conflictSummary(ranges,Math.max(now,b.lo!),b.hi!);
    const budget=b.hours.enabled?elapsedWindow(occupied,b.date,b.hours.start,b.hours.end):null;
    if(b.hours.enabled&&!budget)throw Error('工作时段存在不明确的当地时间');
    const free=(budget?.free??[]).map(([a,z])=>[Math.ceil(Math.max(now,a)/MINUTE)*MINUTE,Math.floor(z/MINUTE)*MINUTE]).filter(([a,z])=>z>a);
    const usable=free.reduce((n,[a,z])=>n+(z-a)/MINUTE,0),limit=Math.floor(usable*(100-query.reserve)/100);
    let left=limit;
    // Reserve capacity at the tail of each day's available intervals.
    for(const [a,z] of free){const m=Math.min(left,(z-a)/MINUTE);if(m>0){slots.push({date:b.date,start:a,end:a+m*MINUTE});left-=m}}
    return {date:b.date,enabled:b.hours.enabled,usable,reserved:usable-limit,available:limit,...conflict};
   });
   const target=[...candidates.values()].filter(t=>t.listId===query.listId),soloIds=new Set<EntityId>(target.map(t=>t.id)),todo=[...soloIds];
   while(todo.length){const id=todo.pop()!;for(const dep of candidates.get(id)?.dependsOn??[])if(candidates.has(dep)&&!soloIds.has(dep)){soloIds.add(dep);todo.push(dep)}}
   const simulate=(ids:Set<EntityId>)=>{
    const pool=[...ids].map(id=>candidates.get(id)!),left=new Map(pool.map(t=>[t.id,t.minutes??0])),ends=new Map<EntityId,number>(),used=new Map<string,number>();let probes=0;
    const valid=pool.filter(t=>!t.reason).sort((a,b)=>a.due-b.due||b.priority-a.priority||a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
    for(const slot of slots){let cursor=slot.start;
     while(cursor<slot.end){
      let chosen:Candidate|undefined,next=Infinity;
      for(const t of valid){
       if(++probes>3000000)throw Error('交付预测计算超出安全预算');
       if(!left.get(t.id))continue;
       let ready=t.release;
       for(const dep of t.dependsOn){const end=completed.get(dep)??ends.get(dep);if(end===undefined||!Number.isFinite(end)){ready=Infinity;break}ready=Math.max(ready,end)}
       ready=Math.ceil(ready/MINUTE)*MINUTE;
       if(ready<=cursor){chosen=t;break}next=Math.min(next,ready);
      }
      if(!chosen){if(next>=slot.end)break;cursor=next;continue}
      const m=Math.min(left.get(chosen.id)!,(slot.end-cursor)/MINUTE);
      left.set(chosen.id,left.get(chosen.id)!-m);cursor+=m*MINUTE;used.set(slot.date,(used.get(slot.date)??0)+m);
      if(left.get(chosen.id)===0)ends.set(chosen.id,cursor);
     }
    }
    const rows:Placement[]=pool.map(t=>{const end=ends.get(t.id)??null;return {id:t.id,title:t.title,listId:t.listId,minutes:t.minutes,placed:(t.minutes??0)-(left.get(t.id)??0),end,late:Number.isFinite(t.due)&&(end===null?t.due<=hi:end>t.due),reason:t.reason??(end!==null?null:t.dependsOn.some(dep=>!ends.has(dep)&&(!completed.has(dep)||completed.get(dep)!>hi))?'前置任务未能完成':t.release>=hi?'计划起点超出预测范围':'预测期容量不足')}});
    const selected=rows.filter(t=>t.listId===query.listId),finished=selected.filter(t=>t.end!==null),finish=selected.length&&finished.length===selected.length?Math.max(...finished.map(t=>t.end!)):null;
    return {finish,total:selected.length,finished:finished.length,late:selected.filter(t=>t.late).length,external:pool.length-selected.length,minutes:rows.reduce((n,t)=>n+t.placed,0),rows:selected,usage:days.map(d=>({date:d.date,used:used.get(d.date)??0}))};
   };
   const solo=simulate(soloIds),shared=simulate(new Set(candidates.keys()));
   const byList=new Map<EntityId,{listId:EntityId;pending:number;minutes:number;unknown:number}>();
   for(const t of candidates.values()){const r=byList.get(t.listId)??{listId:t.listId,pending:0,minutes:0,unknown:0};r.pending++;if(t.minutes===null)r.unknown++;else r.minutes+=t.minutes;byList.set(t.listId,r)}
   const conflictTasks=[...new Set(days.flatMap(d=>d.conflictTaskIds))].map(id=>{const r=facts.get(id)!;return {id,title:r.title,listId:r.listId}});
   return {query,viewVersion:version,conflictTasks,asOf:new Date(now).toISOString(),pendingCount,examined,dateCalendars,calibration:{...calibration,applied:factor},days,solo,shared,projects:[...byList.values()].sort((a,b)=>b.minutes-a.minutes||a.listId.localeCompare(b.listId))};
  }
 };
}
export type ProjectForecast=ReturnType<ReturnType<typeof projectForecastAccumulator>['result']>;
