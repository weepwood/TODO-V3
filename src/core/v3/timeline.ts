import {dayProjector,shiftDay} from './planning.ts';
import {resolvedWall} from './plan-blocks.ts';
import type {TaskRow,ListRow,CatalogRow} from './contracts.ts';
import type {TemporalValue} from './temporal.ts';
export function timelineDeadline(v:TemporalValue|null,zone:string):number|null{
 if(!v)return null;
 if(v.kind==='instant'||v.kind==='zoned')return Date.parse(v.timestamp);
 if(zone!==Intl.DateTimeFormat().resolvedOptions().timeZone)return null;
 if(v.kind==='floating')return resolvedWall(v.dateTime)?new Date(v.dateTime).getTime():null;
 const next=shiftDay(v.date,1)+'T00:00';
 return resolvedWall(next)?new Date(next).getTime()-1:null;
}
export function timelinePresentation(tasks:TaskRow[],related:TaskRow[],lists:ListRow[],sections:CatalogRow[],progress:Record<string,number|null>,zone:string){
 const day=dayProjector(zone),byList=new Map<string,{id:string;name:string}[]>();
 for(const section of sections){if(section.kind!=='section')continue;const rows=byList.get(section.listId)??[];rows.push({id:section.id,name:section.name});byList.set(section.listId,rows)}
 return {tasks:[...tasks,...related].map(t=>({id:t.id,title:t.title,listId:t.listId,sectionId:t.sectionId,status:t.status,deletedAt:t.deletedAt,stage:t.stage??'todo',dependsOn:t.dependsOn,date:day(t.start)??'',deadline:day(t.deadline)??'',deadlineDay:day(t.deadline),deadlineInstant:timelineDeadline(t.deadline,zone),duration:t.durationMinutes,taskPeriod:t.taskPeriod,recordedProgress:progress[t.id]??null})),lists:lists.map(l=>({...l,sections:byList.get(l.id)??[]}))};
}
