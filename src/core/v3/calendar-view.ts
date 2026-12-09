import {canonical,validateCommand} from './contracts.ts';
import type {CalendarRow,TaskRow,Cursor,Command,EntityId} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
import {calendarSpan,dayProjector,shiftDay} from './planning.ts';
import {civilDay,occurrenceMatcher} from './recurrence.ts';
import type {SeriesRow} from './contracts.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import {blockProjection,blockCommand} from './plan-blocks.ts';
import type {GestureSnapshot} from './plan-blocks.ts';
import {planBlockSnapshot} from '../plan-block.ts';
type MoveKind='date'|'floating';
export type CalendarGesture={row:TaskRow;version:Cursor;zone:string;segmentId:string|null;kind:MoveKind};
export type CalendarFact={id:string;title:string;start:string;end?:string;allDay:boolean;editable:boolean;startEditable:boolean;durationEditable:boolean;extendedProps:{task:boolean;ownerId?:EntityId;deadlineFor?:EntityId;periodFor?:EntityId;eventId?:EntityId;gesture?:CalendarGesture;historyKind?:'completed'|'habit'|'focus';forecast?:boolean;seriesId?:EntityId}};
const wall=(dt:string)=>uniqueWallInstant(dt.slice(0,10),dt.slice(11));
const localZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
function timestamp(v:TemporalValue,zone:string):number|null{
 if(v.kind==='instant'||v.kind==='zoned')return Date.parse(v.timestamp);
 if(v.kind==='floating'&&zone===localZone())return wall(v.dateTime);
 return null;
}
const safe=(r:TaskRow)=>r.status==='pending'&&!r.occurrence&&!r.plan?.locked;
export function calendarFacts(tasks:readonly TaskRow[],events:readonly CalendarRow[],version:Cursor,zone:string):CalendarFact[]{
 const day=dayProjector(zone),out:CalendarFact[]=[];
 const add=(id:string,title:string,start:string,end:string|undefined,allDay:boolean,props:CalendarFact['extendedProps'])=>{
  const editable=!!props.gesture;out.push({id,title,start,...(end?{end}:{}),allDay,editable,startEditable:editable,durationEditable:editable&&!allDay,extendedProps:props});
 };
 for(const r of tasks){
  if(r.status==='deleted')continue;
  const base={task:true,ownerId:r.id},title=(r.status==='completed'?'✓ ':'')+r.title;
  if(r.start){const v=r.start,minutes=r.plan?.minutes??r.durationMinutes,at=timestamp(v,zone);
   if(v.kind==='date')add('task:'+r.id,title,v.date,undefined,true,{...base,...(safe(r)&&!r.plan?.segments.length?{gesture:{row:r,version,zone,segmentId:null,kind:'date' as const}}:{})});
   else if(at!==null)add('task:'+r.id,title,new Date(at).toISOString(),new Date(at+minutes*60000).toISOString(),false,{...base,...(safe(r)&&v.kind==='floating'&&minutes<=1440?{gesture:{row:r,version,zone,segmentId:null,kind:'floating' as const}}:{})});
   else add('task:'+r.id,title+' · '+(v.kind==='floating'?v.dateTime.slice(11)+'（时刻待确认）':'时刻待确认'),day(v)!,undefined,true,base);
  }
  if(r.status==='pending')for(const seg of r.plan?.segments??[]){
   const at=zone===localZone()?wall(seg.dateTime):null;
   if(at===null)add('segment:'+r.id+':'+seg.id,title+' · 补充段 '+seg.dateTime.slice(11)+'（时刻待确认）',seg.dateTime.slice(0,10),undefined,true,base);
   else add('segment:'+r.id+':'+seg.id,title+' · 补充段',new Date(at).toISOString(),new Date(at+seg.minutes*60000).toISOString(),false,{...base,...(safe(r)?{gesture:{row:r,version,zone,segmentId:seg.id,kind:'floating' as const}}:{})});
  }
  if(r.status==='pending'&&r.taskPeriod)add('period:'+r.id,'周期 · '+r.title,r.taskPeriod.start,shiftDay(r.taskPeriod.end,1),true,{task:false,periodFor:r.id,ownerId:r.id});
  if(r.deadline)add('deadline:'+r.id,'截止 · '+r.title,day(r.deadline)!,undefined,true,{task:false,deadlineFor:r.id});
 }
 for(const r of events){
  if(r.archived)continue;
  const start=timestamp(r.start,zone),end=timestamp(r.end,zone),props={task:false,eventId:r.id};
  if(start!==null&&end!==null&&end>start)add('event:'+r.id,r.title,new Date(start).toISOString(),new Date(end).toISOString(),false,props);
  else{const span=calendarSpan(r,day);add('event:'+r.id,r.title+(r.start.kind==='date'?'':' · 时刻待确认'),span.from,shiftDay(span.to,1),true,props)}
 }
 return out;
}
export function calendarGestureCommand(row:TaskRow,expected:CalendarGesture,version:Cursor,zone:string,operation:'move'|'resize',target:{date:string;time:string;minutes:number|null;allDay:boolean}):Command|null{
 if(expected.version!==version||expected.zone!==zone||zone!==localZone()||canonical(row)!==canonical(expected.row)||!safe(row)||!civilDay(target.date))throw Error('日历数据或时区已变化，请重新操作');
 if(expected.kind==='date'){
  if(expected.segmentId!==null||row.start?.kind!=='date'||row.plan?.segments.length||!target.allDay||operation!=='move')throw Error('此任务不能转换日期类型，请在详情调整');
  if(row.start.date===target.date)return null;
  const c:Command={type:'task.patch',id:row.id,baseRevision:row.revision,patch:{start:{kind:'date',date:target.date}}};validateCommand(c);return c;
 }
 if(target.allDay||!target.time||wall(target.date+'T'+target.time)===null)throw Error('当地时间不存在或不能唯一解析，不能转换为全天事件');
 const model=blockProjection([row],target.date,zone).tasks[0],snapshot=planBlockSnapshot(model,expected.segmentId);
 if(!snapshot)throw Error('时间块已变化');
 const prior:GestureSnapshot={...snapshot,fence:version+':'+row.revision};
 if(operation==='resize'){
  if(target.date!==snapshot.date||target.time!==snapshot.time||target.minutes===null||!Number.isInteger(target.minutes)||target.minutes<1||target.minutes>1440)throw Error('仅支持调整时间块结束时刻，时长 1–1440 分钟');
  return blockCommand(row,prior,{planMinutes:target.minutes},version);
 }
 // Moving across DST must not silently change the intended duration.
 if(target.minutes!==snapshot.duration)throw Error('移动后时长改变，请在详情调整');
 return blockCommand(row,prior,{date:target.date,time:target.time},version);
}

export type ExtraCalendarLayer='completed'|'habit'|'focus'|'forecast';
export type CalendarLayer=ExtraCalendarLayer|'task'|'period'|'deadline'|'external';
export const extraCalendarLayers:ExtraCalendarLayer[]=['completed','habit','focus','forecast'];
export function calendarFactLayer(f:CalendarFact):CalendarLayer{
 const p=f.extendedProps;return p.historyKind??(p.forecast?'forecast':p.periodFor?'period':p.deadlineFor?'deadline':p.task?'task':'external');
}
export function calendarMarker(id:string,title:string,date:string,props:CalendarFact['extendedProps']):CalendarFact{
 return {id,title,start:date,allDay:true,editable:false,startEditable:false,durationEditable:false,extendedProps:props};
}
export function calendarForecastDays(series:SeriesRow,from:string,to:string,today:string):string[]{
 if(!civilDay(from)||!civilDay(to)||!civilDay(today)||from>to||Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z')>366*86400000)throw Error('invalid forecast range');
 if(series.archived||series.frequency==='completion')return [];
 const days:string[]=[],matches=occurrenceMatcher(series);
 const start=[from,today,series.startsOn].sort().at(-1)!,end=series.endsOn&&series.endsOn<to?series.endsOn:to;
 for(let d=start;d<=end;d=shiftDay(d,1))if(matches(d)&&(!series.periodDays||civilDay(shiftDay(d,series.periodDays-1))))days.push(d);
 return days;
}
export function calendarFactDate(f:CalendarFact,zone:string):string{
 return f.allDay?f.start.slice(0,10):dayProjector(zone)({kind:'instant',timestamp:f.start})!;
}
