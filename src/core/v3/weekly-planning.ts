import {focusActiveMs} from './contracts.ts';
import {canonical,exact,transactionCommand,uuid} from './contracts.ts';
import type {CalendarRow,Command,Cursor,EntityId,FocusRow,Revision,TaskRow,TransactionMember} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay,civilWeekday} from '../civil-date.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import {elapsedWindow,nearestFreeStart,representableStart} from '../time-intervals.ts';
import {validWeek,defaultWeek,readWeek} from '../weekly-planner.js';
export {defaultWeek,readWeek};
export type WorkWeek={day:number;enabled:boolean;start:string;end:string}[];
export type WeeklyQuery={date:string;days:1|3|7;zone:string;week:WorkWeek};
export type Move={id:EntityId;revision:Revision;title:string;fromDate:string;from:string;date:string;to:string;minutes:number};
export type WeeklyModel={viewVersion:Cursor;query:WeeklyQuery;budgets:{date:string;enabled:boolean;budget:ReturnType<typeof elapsedWindow>}[];unresolved:number;examined:number;proposal:Move[];blocked:string|null};
export type SmartQuery=WeeklyQuery&{split:boolean;reserve:number;includeBacklog:boolean;listId:EntityId|null};
export type Placement={id:EntityId;revision:Revision;title:string;parts:{date:string;time:string;minutes:number}[]};
export type SmartModel={query:SmartQuery;viewVersion:Cursor;examined:number;blocked:string|null;placements:Placement[];skipped:{id:EntityId;title:string;reason:string}[];skippedCount:number;capacity:{date:string;enabled:boolean;usable:number;reserved:number;planned:number;remaining:number}[]};
export function validateSmartQuery(q:unknown):asserts q is SmartQuery{
 if(!exact(q,['date','days','zone','week','split','reserve','includeBacklog','listId'])||typeof q.split!=='boolean'||typeof q.includeBacklog!=='boolean'||typeof q.reserve!=='number'||!Number.isInteger(q.reserve)||q.reserve<0||q.reserve>50)throw Error('invalid smart planning query');
 if(q.listId!==null)uuid(q.listId,'entity');
 validateWeeklyQuery({date:q.date,days:q.days,zone:q.zone,week:q.week});
}
export function validateWeek(v:unknown):asserts v is WorkWeek{
 if(!Array.isArray(v)||!v.every(r=>exact(r,['day','enabled','start','end'])&&typeof r.start==='string'&&typeof r.end==='string')||!validWeek(v))throw Error('工作周时段无效');
}
export function validateWeeklyQuery(q:unknown):asserts q is WeeklyQuery{
 if(!exact(q,['date','days','zone','week'])||!civilDay(q.date)||q.days!==1&&q.days!==3&&q.days!==7||q.zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||!civilDay(shiftDay(q.date,q.days-1)))throw Error('invalid weekly planning query');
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
export function weeklyAccumulator(query:WeeklyQuery,now:number,smart?:SmartQuery){
 validateWeeklyQuery(query);if(smart){validateSmartQuery(smart);if(canonical(query)!==canonical({date:smart.date,days:smart.days,zone:smart.zone,week:smart.week}))throw Error('smart planning scope mismatch')}if(!Number.isFinite(now))throw Error('invalid planning clock');
 const dates=Array.from({length:query.days},(_,i)=>shiftDay(query.date,i)),days=new Set(dates);
 const boundaries=dates.map(date=>{const h=query.week[civilWeekday(date)];return {date,...h,lo:h.enabled?uniqueWallInstant(date,h.start):null,hi:h.enabled?uniqueWallInstant(date,h.end):null}});
 const lows=boundaries.flatMap(b=>b.lo===null?[]:[b.lo]),highs=boundaries.flatMap(b=>b.hi===null?[]:[b.hi]);
 const lo=Math.min(...lows),hi=Math.max(...highs);
 const ranges:Range[]=[],candidates:Candidate[]=[],related=new Set<EntityId>(),running=new Set<EntityId>();
 const unplanned:{id:EntityId;revision:Revision;title:string;priority:number;createdAt:string;minutes:number;earliest:string;limit:number|null;reason:string|null}[]=[];
 const focusSeconds=new Map<EntityId,number>();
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
   if(smart&&(smart.listId===null||r.listId===smart.listId)&&(!r.start||r.start.kind==='date'&&(r.start.date<=dates.at(-1)!&&(smart.includeBacklog||r.start.date>=smart.date)))){
    const earliest=r.start?.kind==='date'&&r.start.date>smart.date?r.start.date:smart.date;
    const reason=r.plan?.locked?'计划已锁定':r.plan?.segments.length?'已有补充时间块':r.occurrence?'重复任务保留原日期':r.stage==='doing'?'任务正在执行':null;
    unplanned.push({id:r.id,revision:r.revision,title:r.title,priority:r.priority,createdAt:r.createdAt,minutes:r.durationMinutes,earliest,limit:deadline(r.deadline),reason});
   }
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
  focus(r:FocusRow){if(r.cycle?.phase==='break')return;take();if(r.status==='running'&&r.taskId)running.add(r.taskId);if(smart&&r.status==='finished'&&r.taskId&&r.endedAt){const seconds=focusActiveMs(r)/1000;focusSeconds.set(r.taskId,(focusSeconds.get(r.taskId)??0)+Math.max(0,seconds))}},
  smartResult(viewVersion:Cursor,pending:number):SmartModel{
   if(!smart)throw Error('missing smart query');
   const blocked=unresolved?'存在无法唯一解析的定时时间，不生成排程':boundaries.some(b=>b.enabled&&(b.lo===null||b.hi===null||b.hi<=b.lo))?'工作时段存在不明确的当地时间':pending?'请先同步所有待确认操作':null;
   const model:SmartModel={query:smart,viewVersion,examined,blocked,placements:[],skipped:[],skippedCount:0,capacity:[]};
   if(blocked)return model;
   const occupied=ranges.map(r=>[r.start,r.end] as const),minute=60000;
   const windows=boundaries.map(b=>{
    const budget=b.enabled?elapsedWindow(occupied,b.date,b.start,b.end):null;
    const free=(budget?.free??[]).map(([a,z])=>[Math.ceil(Math.max(a,now)/minute)*minute,Math.floor(z/minute)*minute] as [number,number]).filter(([a,z])=>z>a);
    const usable=free.reduce((sum,[a,z])=>sum+(z-a)/minute,0),limit=Math.floor(usable*(100-smart.reserve)/100);
    return {...b,free,usable,reserved:usable-limit,limit,remaining:limit};
   });
   const skip=(c:typeof unplanned[number],reason:string)=>{model.skippedCount++;if(model.skipped.length<50)model.skipped.push({id:c.id,title:c.title,reason})};
   let probes=0;const probe=()=>{if(++probes>250000)throw Error('智能安排计算超出安全预算，请缩小候选范围')};
   const ordered=unplanned.slice().sort((a,b)=>(a.limit??-Infinity)-(b.limit??-Infinity)||b.priority-a.priority||a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
   for(const c of ordered){
    const minutes=Math.ceil(Math.max(0,c.minutes*60-(focusSeconds.get(c.id)??0))/60);
    const reason=c.reason??(related.has(c.id)?'存在任务关联，需人工安排':running.has(c.id)?'正在专注':c.limit===null?'截止时间无法唯一解析':minutes===0?'专注预算已达，等待确认':model.placements.length>=30?'达到单次安排上限':null);
    if(reason){skip(c,reason);continue}
    // Stage a candidate on private copies; insufficient capacity never consumes slots.
    const eligible=windows.filter(w=>w.enabled&&w.date>=c.earliest),parts:{date:string;time:string;minutes:number;instant:number}[]=[];
    const limit=c.limit??-Infinity;
    for(const w of eligible){
     if(minutes>1440||w.remaining<minutes)continue;
     for(const [a,z] of w.free){probe();const slot=representableStart(w.date,a,Math.min(z,limit),minutes);if(slot){parts.push({date:w.date,time:slot.time,minutes,instant:slot.instant});break}}
     if(parts.length)break;
    }
    if(!parts.length&&smart.split){
     let left=minutes;
     for(const w of eligible){
      let budget=w.remaining;
      for(const [a,z] of w.free){
       if(left===0||parts.length>=31||budget===0)break;
       probe();const end=Math.min(z,limit),slot=representableStart(w.date,a,end);
       if(!slot)continue;
       const count=Math.min(left,budget,1440,Math.floor((end-slot.instant)/minute));
       if(count<1)continue;
       parts.push({date:w.date,time:slot.time,minutes:count,instant:slot.instant});left-=count;budget-=count;
      }
      if(left===0||parts.length>=31)break;
     }
     if(left!==0)parts.length=0;
    }
    if(!parts.length){skip(c,'截止前可用容量或连续空闲时段不足');continue}
    for(const p of parts){
     const w=windows.find(w=>w.date===p.date)!;
     const finish=p.instant+p.minutes*minute;
     w.remaining-=p.minutes;
     w.free=w.free.flatMap(([a,z])=>finish<=a||p.instant>=z?[[a,z] as [number,number]]:[[a,p.instant] as [number,number],[finish,z] as [number,number]].filter(([a,z])=>z>a));
    }
    model.placements.push({id:c.id,revision:c.revision,title:c.title,parts:parts.map(({date,time,minutes})=>({date,time,minutes}))});
   }
   model.capacity=windows.map(w=>({date:w.date,enabled:w.enabled,usable:w.usable,reserved:w.reserved,planned:w.limit-w.remaining,remaining:w.remaining}));
   return model;
  },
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

export function smartCommand(model:SmartModel,expected:Placement[],selected:EntityId[]):Command{
 if(model.blocked||canonical(model.placements)!==canonical(expected)||!selected.length||new Set(selected).size!==selected.length||selected.some(id=>!model.placements.some(p=>p.id===id)))throw Error(model.blocked??'智能安排预览已变化，请重新核对');
 const commands:TransactionMember[]=model.placements.filter(p=>selected.includes(p.id)).map(p=>{
  const [first,...rest]=p.parts;
  return {type:'task.plan',id:p.id,baseRevision:p.revision,start:{kind:'floating',dateTime:first.date+'T'+first.time},plan:{minutes:first.minutes,segments:rest.map(r=>({id:uuid(crypto.randomUUID(),'entity'),dateTime:r.date+'T'+r.time,minutes:r.minutes})),locked:false}};
 });
 return commands.length===1?commands[0]:transactionCommand(commands);
}
