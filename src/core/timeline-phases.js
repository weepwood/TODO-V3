import {timelineProgress} from './project-timeline.js';
import {timelineTaskWindow} from './project-timeline.js';
import {calendarDaysBetween} from './task-period.ts';
export {MAX_MILESTONES,normalizeMilestones,setMilestone,removeMilestone} from './timeline-milestone-preferences.js';
export function phaseKey(t,lists){
 const list=lists.find(l=>l.id===t.listId);
 return JSON.stringify([t.listId,list?.sections?.some(s=>s.id===t.sectionId)?t.sectionId:null]);
}
export function projectPhases(tasks,lists,{scope='',periods=false,progress=true}={}){
 const groups=new Map(),byList=new Map(lists.map(l=>[l.id,l]));
 // Preserve configured list/section order, include only populated phases.
 for(const list of lists){if(scope&&list.id!==scope)continue;
  for(const section of [null,...(list.sections||[])]){const key=JSON.stringify([list.id,section?.id??null]);groups.set(key,{key,listId:list.id,label:list.name+' · '+(section?.name||'未分组'),total:0,completed:0,known:0,progressSum:0,start:null,end:null,unscheduled:0})}
 }
 for(const t of tasks){
  if(t.deletedAt||!['pending','completed'].includes(t.status)||scope&&scope!==t.listId)continue;
  const list=byList.get(t.listId),key=JSON.stringify([t.listId,list?.sections?.some(s=>s.id===t.sectionId)?t.sectionId:null]),g=groups.get(key);if(!g)continue;
  g.total++;if(t.status==='completed')g.completed++;
  const p=progress?timelineProgress(t):null;if(p!==null){g.known++;g.progressSum+=p}
  const span=timelineTaskWindow(t,periods);
  if(!span){g.unscheduled++;continue}
  if(!g.start||span.start<g.start)g.start=span.start;if(!g.end||span.end>g.end)g.end=span.end;
 }
 return [...groups.values()].filter(g=>g.total).map(g=>({...g,completion:Math.floor(100*g.completed/g.total),recordedProgress:g.known?Math.floor(g.progressSum/g.known):null}));
}
export function groupTimelineRows(rows,phases,lists){
 const byKey=new Map(phases.map(p=>[p.key,[]])),remaining=[];
 for(const r of rows){const bucket=byKey.get(phaseKey(r.task,lists));if(bucket)bucket.push(r);else remaining.push(r)}
 return [...byKey.values()].flat().concat(remaining);
}
export function milestoneProjection(marks,tasks,window,{scope='',completed=false,today}={}){
 const byId=new Map(tasks.map(t=>[t.id,t]));
 return marks.flatMap(m=>{
  const task=byId.get(m.taskId);
  if(!task||task.deletedAt||!['pending','completed'].includes(task.status)||scope&&task.listId!==scope||task.status==='completed'&&!completed||m.date<window.start||m.date>window.end)return [];
  return [{...m,task,offset:calendarDaysBetween(window.start,m.date),state:task.status==='completed'?'completed':m.date<today?'overdue':m.date===today?'today':'upcoming'}];
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.taskId.localeCompare(b.taskId));
}
