import {normalizeTimelineView,normalizeTimelinePresets} from './timeline-view-presets.js';
import {normalizeMilestones} from './timeline-milestone-preferences.js';
// Read-only projection. Calendar-day windows are not reservations or deadlines.
import {validDate,shiftDay,civilWeekday} from './domain.js';
import {validTaskPeriod,calendarDaysBetween} from './task-period.ts';
import {taskProgress,validManualProgress} from './task-progress.ts';
export const TIMELINE_DAYS=28,TIMELINE_PAGE_SIZE=50;
export function timelineWindow(start,days=TIMELINE_DAYS){
 if(!validDate(start)||!Number.isInteger(days)||days<1||days>366)return null;
 const end=shiftDay(start,days-1);if(!validDate(end))return null;
 return {start,end,days,dates:Array.from({length:days},(_,i)=>shiftDay(start,i))};
}
export function timelineTaskWindow(t,periods){
 if(periods&&t.taskPeriod&&validTaskPeriod(t.taskPeriod))return {...t.taskPeriod,kind:'period'};
 if(validDate(t.date))return {start:t.date,end:t.date,kind:'plan'};
 return null;
}
export function timelineProgress(t){if(t.status==='completed')return 100;if(t.status==='skipped')return null;return Object.hasOwn(t,'recordedProgress')?(typeof t.recordedProgress==='number'&&validManualProgress(t.recordedProgress)?t.recordedProgress:null):taskProgress(t)}
export function timelineProjection(tasks,window,{listId='',completed=false,periods=false,progress=true}={}){
 const rows=[],unscheduled=[];let outside=0,total=0;
 for(const t of tasks){
  if(t.deletedAt||t.status!=='pending'&&!(completed&&t.status==='completed')||listId&&t.listId!==listId)continue;
  total++;
  const span=timelineTaskWindow(t,periods);
  if(!span){unscheduled.push(t);continue}
  if(span.start>window.end||span.end<window.start){outside++;continue}
  const start=span.start<window.start?window.start:span.start,end=span.end>window.end?window.end:span.end;
  rows.push({task:t,...span,offset:calendarDaysBetween(window.start,start),length:calendarDaysBetween(start,end)+1,clippedStart:span.start<window.start,clippedEnd:span.end>window.end,progress:progress?timelineProgress(t):null});
 }
 rows.sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end)||a.task.title.localeCompare(b.task.title,'zh-CN',{numeric:true})||a.task.id.localeCompare(b.task.id));
 return {rows,unscheduled,outside,total};
}
export const timelinePage=(rows,page)=>{const pages=Math.max(1,Math.ceil(rows.length/TIMELINE_PAGE_SIZE)),index=Math.max(0,Math.min(pages-1,page));return {index,pages,rows:rows.slice(index*TIMELINE_PAGE_SIZE,(index+1)*TIMELINE_PAGE_SIZE)}};

// Keep calendar-day geometry even at coarser display scales. Weeks start
// Monday and month headers reflect real month lengths, including partial ends.
export const TIMELINE_PREFS_KEY='todo-project-timeline-v1';
export const TIMELINE_SCALES={day:{days:28,width:44},week:{days:84,width:16},month:{days:180,width:8}};
export function normalizeTimelinePreferences(raw){
 return {...normalizeTimelineView(raw),milestones:normalizeMilestones(raw?.milestones),presets:normalizeTimelinePresets(raw?.presets)};
}
export function readTimelinePreferences(storage){try{return normalizeTimelinePreferences(JSON.parse(storage.getItem(TIMELINE_PREFS_KEY)||'{}'))}catch{return normalizeTimelinePreferences(null)}}
export function timelineDayWidth(p){const v=normalizeTimelinePreferences(p);return TIMELINE_SCALES[v.scale].width*v.zoom/100}
export function timelineStartFor(date,scale){
 if(!validDate(date))return null;
 const days=TIMELINE_SCALES[scale]?.days;
 if(!days)return null;
 const last=shiftDay('9998-12-31',1-days);
 return date>last?last:date;
}
export function timelineAnchor(window,scrollLeft,width){
 const offset=Math.max(0,Math.min(window.days-1,Math.floor(Math.max(0,scrollLeft)/width)));
 return {date:window.dates[offset],fraction:Math.max(0,Math.min(.999999,scrollLeft/width-offset))};
}
export function timelineScrollFor(window,anchor,width){
 return Math.max(0,calendarDaysBetween(window.start,anchor.date)+anchor.fraction)*width;
}
export function timelineTicks(window,scale,today){
 const rows=[];
 for(const [offset,date] of window.dates.entries()){
  const weekday=civilWeekday(date),key=scale==='month'?date.slice(0,7):scale==='week'?shiftDay(date,-((weekday+6)%7)):date;
  const prev=rows.at(-1);
  if(prev?.key===key){prev.length++;prev.end=date;prev.today||=date===today;continue}
  rows.push({key,start:date,end:date,offset,length:1,today:date===today,weekend:scale==='day'&&(weekday===0||weekday===6)});
 }
 return rows;
}
