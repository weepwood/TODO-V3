import {TIMELINE_PREFS_KEY} from '../project-timeline.js';
import {validateProjectMarks} from './project-archive.ts';
import type {ProjectMark} from './project-archive.ts';
import {dayProjector,shiftDay} from './planning.ts';
import {resolvedWall} from './plan-blocks.ts';
import {canonical,validExecutionPeriod,validateCommand} from './contracts.ts';
import type {TaskRow,ListRow,CatalogRow,Cursor,Command,ExecutionPeriod} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
export function timelineDeadline(v:TemporalValue|null,zone:string):number|null{
 if(!v)return null;
 if(v.kind==='instant'||v.kind==='zoned')return Date.parse(v.timestamp);
 if(zone!==Intl.DateTimeFormat().resolvedOptions().timeZone)return null;
 if(v.kind==='floating')return resolvedWall(v.dateTime)?new Date(v.dateTime).getTime():null;
 const next=shiftDay(v.date,1)+'T00:00';
 return resolvedWall(next)?new Date(next).getTime()-1:null;
}
export function timelinePresentation(tasks:TaskRow[],related:TaskRow[],lists:ListRow[],sections:CatalogRow[],progress:Record<string,number|null>,zone:string,version?:Cursor){
 const day=dayProjector(zone),byList=new Map<string,{id:string;name:string}[]>();
 for(const section of sections){if(section.kind!=='section')continue;const rows=byList.get(section.listId)??[];rows.push({id:section.id,name:section.name});byList.set(section.listId,rows)}
 return {tasks:[...tasks,...related].map(t=>({id:t.id,title:t.title,listId:t.listId,sectionId:t.sectionId,status:t.status,deletedAt:t.deletedAt,completedDay:t.completedAt?day({kind:'instant',timestamp:t.completedAt}):null,stage:t.stage??'todo',dependsOn:t.dependsOn,date:day(t.start)??'',deadline:day(t.deadline)??'',deadlineDay:day(t.deadline),deadlineInstant:timelineDeadline(t.deadline,zone),duration:t.durationMinutes,taskPeriod:t.taskPeriod,planLocked:!!t.plan?.locked,...(version?{periodFence:canonical({version,row:t})}:{}),recordedProgress:progress[t.id]??null})),lists:lists.map(l=>({...l,sections:byList.get(l.id)??[]}))};
}

export type TimelinePeriodSnapshot={period:ExecutionPeriod|null;date:string;fence?:string};
export function timelinePeriodCommand(row:TaskRow,version:Cursor,zone:string,expected:TimelinePeriodSnapshot,period:ExecutionPeriod):Command|null{
 if(row.status!=='pending'||row.plan?.locked||expected.fence!==canonical({version,row})||expected.date!==(dayProjector(zone)(row.start)??'')||canonical(expected.period)!==canonical(row.taskPeriod??null))throw Error('任务或时间线版本已变化，请重新编辑');
 if(!validExecutionPeriod(period))throw Error('无效执行周期');
 if(canonical(period)===canonical(row.taskPeriod??null))return null;
 const c:Command={type:'task.patch',id:row.id,baseRevision:row.revision,patch:{taskPeriod:period}};validateCommand(c);return c;
}

export function readProjectArchiveMarks(preferences:{getItem:(key:string)=>string|null}):ProjectMark[]{
 const raw=preferences.getItem(TIMELINE_PREFS_KEY);if(raw===null)return [];
 const data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('时间线设置损坏，未保存归档');
 const marks=data.milestones??[];validateProjectMarks(marks);return marks;
}
