import {reviewTimeScale} from './review-duration.ts';
import {reviewInsights,validInsights} from './review-insights.js';
import {dayKey,shiftDay,validDate} from './domain.js';
import {taskPoints} from './points.ts';
export const reviewMetricValues=r=>({completed:r.completed.length,plannedMinutes:r.plannedMinutes,focusMinutes:r.focusMinutes,habitCount:r.habitCount,points:r.points,conflicts:r.conflictCount});
export function previousComparablePeriod({since,until},weekly){
 if(weekly==='month'){const start=dayKey(new Date(Number(since.slice(0,4)),Number(since.slice(5,7))-2,1,12)),end=dayKey(new Date(Number(since.slice(0,4)),Number(since.slice(5,7))-1,0,12));return {since:start,until:[end,shiftDay(start,Number(until.slice(-2))-1)].sort()[0]}}
 const offset=weekly?-7:-1;return {since:shiftDay(since,offset),until:shiftDay(until,offset)};
}
export function validVisual(v){
 const metrics=['completed','plannedMinutes','focusMinutes','habitCount','points','conflicts'];
 return v&&(v.insights===undefined||validInsights(v.insights))&&metrics.every(k=>Number.isFinite(v.metrics?.[k])&&(k==='points'||v.metrics[k]>=0))&&Array.isArray(v.trend)&&v.trend.length>=1&&v.trend.length<=31&&(v.lists===undefined||Array.isArray(v.lists)&&v.lists.length<=100001&&v.lists.every(r=>typeof r.id==='string'&&typeof r.name==='string'&&Number.isFinite(r.planned)&&r.planned>=0&&Number.isFinite(r.actual)&&r.actual>=0))&&(v.months===undefined||Array.isArray(v.months)&&v.months.length===6&&v.months.every(r=>/^\d{4}-\d{2}$/.test(r.month)&&Number.isFinite(r.completed)&&r.completed>=0&&Number.isFinite(r.focusMinutes)&&r.focusMinutes>=0&&Number.isFinite(r.points)))&&v.trend.every(r=>validDate(r.date)&&['completed','focusMinutes','points'].every(k=>Number.isFinite(r[k])&&(k==='points'||r[k]>=0)));
}

const civilDay=value=>{
 const ms=Date.parse(value);
 return Number.isFinite(ms)?dayKey(new Date(ms)):'';
};

// All three charts share one traversal. The reporting period limits daily/list
// buckets, while monthly buckets include earlier dates up to the same cutoff.
function collectCharts({tasks,sessions,lists=[],reviewEvidence},{since,until}){
 const {units,perMinute}=reviewTimeScale(reviewEvidence);
 const minutes=({elapsed,...row})=>({...row,focusMinutes:Math.round(elapsed/perMinute)});
 const days=new Map(),months=new Map(),byList=new Map(),taskLists=new Map();
 if(validDate(since)&&validDate(until)&&since<=until){
  for(let date=since;date<=until&&days.size<31;date=shiftDay(date,1)){
   days.set(date,{date,completed:0,elapsed:0,points:0});
  }
 }
 for(let i=0;i<6;i++){
  const month=dayKey(new Date(Number(until.slice(0,4)),Number(until.slice(5,7))-6+i,1,12)).slice(0,7);
  months.set(month,{month,completed:0,elapsed:0,points:0});
 }
 for(const {id,name} of lists)byList.set(id,{id,name,planned:0,elapsed:0});
 const unknown={id:'unknown',name:'未绑定或已移除任务',planned:0,elapsed:0};
 byList.set(unknown.id,unknown);
 const inPeriod=date=>date&&date>=since&&date<=until;
 const recordCompletion=(bucket,points)=>{
  if(bucket){bucket.completed++;bucket.points+=points}
 };
 for(const task of tasks){
  if(task.deletedAt)continue;
  const list=byList.get(task.listId)??unknown;
  taskLists.set(task.id,list);
  if(task.status!=='skipped'&&inPeriod(task.date))list.planned+=task.duration;
  if(task.status!=='completed')continue;
  const date=civilDay(task.completedAt);
  if(!date||date>until)continue;
  const points=taskPoints(task);
  recordCompletion(days.get(date),points);
  recordCompletion(months.get(date.slice(0,7)),points);
 }
 for(const session of sessions){
  if(session.mode==='break'||!Number.isFinite(session.seconds)||session.seconds<0)continue;
  const date=civilDay(session.startedAt);
  if(!date||date>until)continue;
  const day=days.get(date),month=months.get(date.slice(0,7)),elapsed=units(session.seconds);
  if(day)day.elapsed+=elapsed;
  if(month)month.elapsed+=elapsed;
  if(inPeriod(date))(taskLists.get(session.taskId)??unknown).elapsed+=elapsed;
 }
 return {
  trend:Array.from(days.values(),minutes),
  months:Array.from(months.values(),minutes),
  lists:[...byList.values()].filter(r=>r.planned||r.elapsed)
   .map(({elapsed,...r})=>({...r,actual:Math.round(elapsed/perMinute)}))
   .sort((a,b)=>b.actual-a.actual||b.planned-a.planned)
 };
}
export function reviewTrend(data,period){
 if(!validDate(period.since)||!validDate(period.until)||period.since>period.until)return [];
 return collectCharts(data,period).trend;
}
export function makeVisual(data,r){
 const {trend,lists,months}=collectCharts(data,r);
 return {metrics:reviewMetricValues(r),trend,lists,months,insights:reviewInsights(data,r)};
}
