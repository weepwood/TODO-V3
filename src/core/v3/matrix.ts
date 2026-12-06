import {canonical,validateCommand} from './contracts.ts';
import type {TaskRow,Cursor,EntityId,Command,TaskPatch,Priority} from './contracts.ts';
import {dayProjector,shiftDay} from './planning.ts';
import {civilDay} from './recurrence.ts';
import {resolvedWall} from './plan-blocks.ts';
export type MatrixRule={importance:'priority'|'tag'|'list';priority:number;tagId:string;listId:string;urgency:'plan'|'deadline'|'either';days:number};
export type MatrixGesture={row:TaskRow;version:Cursor;day:string;zone:string;scope:EntityId|null;rule:MatrixRule};
export const matrixCanMove=(r:TaskRow)=>r.status==='pending'&&!r.occurrence&&!r.plan?.locked&&!r.plan?.segments.length&&(!r.start||r.start.kind==='date'||r.start.kind==='floating');
export function matrixCapture(row:TaskRow,version:Cursor,day:string,zone:string,scope:EntityId|null,rule:MatrixRule):MatrixGesture|null{
 if(!matrixCanMove(row)||scope&&row.listId!==scope||!civilDay(day)||zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||rule.importance!=='priority'||rule.priority!==2||rule.urgency!=='plan'||rule.days!==0)return null;
 return structuredClone({row,version,day,zone,scope,rule});
}
export function matrixMove(expected:MatrixGesture,row:TaskRow,version:Cursor,day:string,zone:string,scope:EntityId|null,rule:MatrixRule,target:string):Command|null{
 const current=matrixCapture(row,version,day,zone,scope,rule);
 if(!current||canonical(expected)!==canonical(current))throw Error('象限或任务已变化，请重新操作');
 if(!['urgent','important','urgent-low','later'].includes(target))throw Error('无效象限');
 const urgent=target==='urgent'||target==='urgent-low',important=target==='urgent'||target==='important';
 const priority=(important?Math.max(2,row.priority):Math.min(1,row.priority)) as Priority;
 const startDay=dayProjector(zone)(row.start),nextDay=urgent?day:startDay&&startDay<=day?shiftDay(day,1):startDay;
 const patch:TaskPatch={};
 if(priority!==row.priority)patch.priority=priority;
 if(nextDay!==startDay){
  if(!nextDay)throw Error('无效计划日期');
  if(row.start?.kind==='floating'){const dt=nextDay+'T'+row.start.dateTime.slice(11);if(!resolvedWall(dt))throw Error('当地时间不存在或不能唯一解析');patch.start={kind:'floating',dateTime:dt}}
  else patch.start={kind:'date',date:nextDay};
 }
 if(!Object.keys(patch).length)return null;
 const c:Command={type:'task.patch',id:row.id,baseRevision:row.revision,patch};validateCommand(c);return c;
}
