import {canonical,exact,transactionCommand} from './contracts.ts';
import type {CalendarRow,Command,Cursor,EntityId,FocusRow,Revision,TaskRow,TransactionMember} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay,civilWeekday} from '../civil-date.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import {elapsedWindow,nearestFreeStart} from '../time-intervals.ts';
import {validWeek,defaultWeek} from '../weekly-planner.js';
export {defaultWeek};
export type WorkWeek={day:number;enabled:boolean;start:string;end:string}[];
export type WeeklyQuery={date:string;days:3|7;zone:string;week:WorkWeek};
export type Move={id:EntityId;revision:Revision;title:string;fromDate:string;from:string;date:string;to:string;minutes:number};
export type WeeklyModel={viewVersion:Cursor;query:WeeklyQuery;budgets:{date:string;enabled:boolean;budget:ReturnType<typeof elapsedWindow>}[];unresolved:number;examined:number;proposal:Move[];blocked:string|null};
export function validateWeek(v:unknown):asserts v is WorkWeek{
 if(!Array.isArray(v)||!v.every(r=>exact(r,['day','enabled','start','end'])&&typeof r.start==='string'&&typeof r.end==='string')||!validWeek(v))throw Error('工作周时段无效');
}
export function validateWeeklyQuery(q:unknown):asserts q is WeeklyQuery{
 if(!exact(q,['date','days','zone','week'])||!civilDay(q.date)||q.days!==3&&q.days!==7||q.zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||!civilDay(shiftDay(q.date,q.days-1)))throw Error('invalid weekly planning query');
 validateWeek(q.week);
}
function timed(v:TemporalValue):number|null{
 if(v.kind==='date')return null;
 return v.kind==='floating'?uniqueWallInstant(v.dateTime.slice(0,10),v.dateTime.slice(11)):Date.parse(v.timestamp);
}
function deadline(v:TemporalValue|null):number|null{
 if(!v)return Infinity;
 if(v.kind==='date'){const next=shiftDay(v.date,1);return uniqueWallInstant(next,'00:00')}
 return timed(v);
}
type Range={id:EntityId;start:number;end:number};
type Candidate={id:EntityId;revision:Revision;title:string;date:string;time:string;minutes:number;priority:number;limit:number;at:number};
const overlap=(a:Range,b:Range)=>a.start<b.end&&b.start<a.end;
// All capacity calculations use elapsed time and merged half-open intervals.
// The result is complete for the fenced local view or explicitly unavailable.
export function weeklyAccumulator(query:WeeklyQuery,now:number){
 validateWeeklyQuery(query);if(!Number.isFinite(now))throw Error('invalid planning clock');
 const dates=Array.from({length:query.days},(_,i)=>shiftDay(query.date,i)),days=new Set(dates);
 const boundaries=dates.map(date=>{const h=query.week[civilWeekday(date)];return {date,...h,lo:h.enabled?uniqueWallInstant(date,h.start):null,hi:h.enabled?uniqueWallInstant(date,h.end):null}});
 const lows=boundaries.flatMap(b=>b.lo===null?[]:[b.lo]),highs=boundaries.flatMap(b=>b.hi===null?[]:[b.hi]);
 const lo=Math.min(...lows),hi=Math.max(...highs);
 const ranges:Range[]=[],candidates:Candidate[]=[],related=new Set<EntityId>(),running=new Set<EntityId>();
 let examined=0,unresolved=0,bytes=0;
 const take=(cost=0)=>{examined++;bytes+=cost;if(examined>100000||bytes>24*1024*1024)throw Error('工作周查询超出安全预算，未生成部分容量或排程')};
 const add=(id:EntityId,start:number|null,end:number|null)=>{
  if(start===null||end===null||!Number.isFinite(start)||!Number.isFinite(end)||end<=start){unresolved++;return}
  if(start<hi&&end>lo){ranges.push({id,start,end});bytes+=96;if(ranges.length>10000||bytes>24*1024*1024)throw Error('工作周时间块超出安全预算')}
 };
 return {
  task(r:TaskRow){
   take(100+r.title.length*4+40*r.dependsOn.length);
   if(r.parentId){related.add(r.id);related.add(r.parentId)}
   for(const id of r.dependsOn){related.add(r.id);related.add(id)}
   if(r.status!=='pending')return;
   if(r.start&&r.start.kind!=='date'){
    const a=timed(r.start),minutes=r.plan?.minutes??r.durationMinutes;add(r.id,a,a===null?null:a+minutes*60000);
    if(r.start.kind==='floating'&&a!==null&&minutes<=1440&&!r.plan?.locked&&!r.plan?.segments.length&&!r.occurrence&&r.stage!=='doing'&&days.has(r.start.dateTime.slice(0,10))){
     const limit=deadline(r.deadline);
     if(limit!==null)candidates.push({id:r.id,revision:r.revision,title:r.title,date:r.start.dateTime.slice(0,10),time:r.start.dateTime.slice(11),minutes,priority:r.priority,limit,at:a});
    }
   }
   for(const s of r.plan?.segments??[]){take(100);const a=timed({kind:'floating',dateTime:s.dateTime});add(r.id,a,a===null?null:a+s.minutes*60000)}
  },
  calendar(r:CalendarRow){take();if(!r.archived&&r.start.kind!=='date')add(r.id,timed(r.start),timed(r.end))},
  focus(r:FocusRow){take();if(r.status==='running'&&r.taskId)running.add(r.taskId)},
  result(viewVersion:Cursor,pending:number):WeeklyModel{
   const all=ranges.map(r=>[r.start,r.end] as const);
   const blocked=unresolved?'存在无法唯一解析的定时时间，不生成完整容量或重排':boundaries.some(b=>b.enabled&&(b.lo===null||b.hi===null||b.hi<=b.lo))?'工作时段存在不明确的当地时间':pending?'请先同步所有待确认操作':null;
   const budgets=boundaries.map(b=>({date:b.date,enabled:b.enabled,budget:b.enabled&&!unresolved?elapsedWindow(all,b.date,b.start,b.end):null}));
   const result:WeeklyModel={query,viewVersion,budgets,unresolved,examined,proposal:[],blocked};
   if(blocked)return result;
   // Sweep all occupied ranges; mark actual intersecting task IDs. Adjacent
   // half-open intervals are not conflicts. Multi-block tasks remain fixed.
   const conflicts=new Set<EntityId>();
   const sorted=ranges.slice().sort((a,b)=>a.start-b.start||a.end-b.end);let active:Range|undefined;
   for(const r of sorted){if(active&&overlap(active,r)){conflicts.add(active.id);conflicts.add(r.id)}if(!active||r.end>active.end)active=r}
   let moving=candidates.filter(c=>!related.has(c.id)&&!running.has(c.id)&&conflicts.has(c.id)).sort((a,b)=>b.priority-a.priority||a.at-b.at||a.id.localeCompare(b.id)).slice(0,30);
   while(moving.length){
    const ids=new Set(moving.map(c=>c.id)),schedule=ranges.filter(r=>!ids.has(r.id)).map(r=>[r.start,r.end] as [number,number]);
    const proposal:Move[]=[];let rejected:EntityId|undefined;
    for(const c of moving){
     let chosen:{date:string;time:string;instant:number}|null=null;
     for(const b of boundaries){
      if(b.date<c.date||!b.enabled)continue;
      const budget=elapsedWindow(schedule,b.date,b.start,b.end);if(!budget)continue;
      const slot=nearestFreeStart(b.date,budget.free,c.minutes,c.at,now,c.limit);
      if(slot){chosen={date:b.date,...slot};break}
     }
     if(!chosen){rejected=c.id;break}
     schedule.push([chosen.instant,chosen.instant+c.minutes*60000]);
     if(chosen.date!==c.date||chosen.time!==c.time)proposal.push({id:c.id,revision:c.revision,title:c.title,fromDate:c.date,from:c.time,date:chosen.date,to:chosen.time,minutes:c.minutes});
    }
    if(!rejected){result.proposal=proposal;return result}
    // Failed candidate becomes fixed before retrying; never place another
    // task into its still occupied original slot.
    moving=moving.filter(c=>c.id!==rejected);
   }
   return result;
  }
 };
}
export function reflowCommand(model:WeeklyModel,expected:Move[]):Command{
 if(model.blocked||!expected.length||canonical(model.proposal)!==canonical(expected))throw Error(model.blocked??'重排预览已变化，请重新核对');
 const commands:TransactionMember[]=model.proposal.map(r=>({type:'task.patch',id:r.id,baseRevision:r.revision,patch:{start:{kind:'floating',dateTime:r.date+'T'+r.to}}}));
 return commands.length===1?commands[0]:transactionCommand(commands);
}
