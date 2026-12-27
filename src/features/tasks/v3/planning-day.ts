import type {CalendarRow,TaskRow} from '../../../core/v3/contracts.ts';
import {calendarSpan,planningProjection,taskSpan} from '../../../core/v3/planning.ts';

type Marker={row:TaskRow;label:string;key?:string};

// Return descriptors so action callbacks and disabled states stay live.
// The day grid keeps the original order: endpoints, continuations,
// supplemental segments and finally external calendar events.
export function planningDay(rows:readonly TaskRow[],events:readonly CalendarRow[],date:string,zone:string){
 const {day,blockSpan,planSegments}=planningProjection(zone);
 const byId=new Map<string,TaskRow>(),markers:Marker[]=[],continuations:Marker[]=[],segments:Marker[]=[];
 for(const row of rows){
  byId.set(row.id,row);
  const {start,deadline,span}=taskSpan(row,day);
  if(start===date)markers.push({row,label:deadline===date?' · 开始/截止':' · 开始'});
  else if(deadline===date)markers.push({row,label:' · 截止'});
  else if(span&&date>span.from&&date<span.to)markers.push({row,label:' · 计划区间'});
  if(row.status!=='pending')continue;
  if(start&&start<date&&row.start&&row.start.kind!=='date'&&date<=blockSpan(row.start,row.plan?.minutes??row.durationMinutes,start).to){
   continuations.push({row,label:' · 主时间块延续'});
  }
  for(const s of planSegments(row))if(date>=s.from&&date<=s.to){
   segments.push({row,label:' · 补充段 '+s.dateTime+' ('+s.minutes+' 分钟)',key:s.id});
  }
 }
 const entries=events.filter(row=>{
  const span=calendarSpan(row,day);
  return date>=span.from&&date<=span.to;
 });
 return {byId,markers:[...markers,...continuations,...segments],events:entries};
}
