import type {TaskRow,Command,ListRow,EntityId} from '../../../core/v3/contracts.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import {temporalLabel,scheduleTask,reorderList} from './task-intents.ts';
export function rowPresentation(row:TaskRow,today:string,now=Date.now()){
 const start=row.start,deadline=row.deadline;
 const date=start?.kind==='date'?start.date:start?.kind==='floating'?start.dateTime.slice(0,10):'';
 const time=start?.kind==='floating'?start.dateTime.slice(11):'';
 const startLabel=start&&(start.kind==='instant'||start.kind==='zoned')?temporalLabel(start):null;
 const overdue=deadline?.kind==='date'?deadline.date<today:deadline?.kind==='floating'?new Date(deadline.dateTime).getTime()<now:deadline?Date.parse(deadline.timestamp)<now:false;
 return {task:{id:row.id,title:row.title,listId:row.listId,priority:row.priority,status:row.status,stage:row.stage??'todo',customStage:row.customStage,deletedAt:row.deletedAt,completedAt:row.completedAt,tags:row.tagIds,date,time,duration:row.durationMinutes,points:row.points,manualProgress:row.manualProgress},
  source:{startLabel,deadlineLabel:deadline?temporalLabel(deadline):null,deadlineOverdue:overdue,recurring:row.occurrence!==null,canSchedule:canScheduleRow(row)}};
}
export function canScheduleRow(row:TaskRow){
 return row.status==='pending'&&row.occurrence===null&&!row.plan?.locked&&!row.plan?.segments.length&&(!row.start||row.start.kind==='date'||row.start.kind==='floating');
}
export function rowScheduleCommand(row:TaskRow,date:string|null):Command|null{
 if(!canScheduleRow(row))throw Error('请在详情中调整此任务的计划时间');
 const start:TemporalValue|null=date===null?null:row.start?.kind==='floating'?{kind:'floating',dateTime:date+'T'+row.start.dateTime.slice(11)}:{kind:'date',date};
 return scheduleTask(row,{start,deadline:row.deadline,durationMinutes:row.durationMinutes});
}

// A visible page is never a reorder snapshot unless the full unfiltered list
// was read. Do not change membership or cross a section boundary implicitly.
export function canReorderRows(list:ListRow|null,rows:readonly TaskRow[],complete:boolean){
 return !!list&&complete&&rows.length<=100&&rows.filter(r=>r.status==='pending').length>=2&&rows.every(r=>r.listId===list.id&&r.status!=='deleted'&&r.sectionId===rows[0].sectionId);
}
export function rowReorderCommand(list:ListRow,rows:readonly TaskRow[],complete:boolean,active:EntityId,over:EntityId):Command|null{
 if(!canReorderRows(list,rows,complete))throw Error('请在完整且未分组的清单内排序');
 const from=rows.findIndex(r=>r.id===active),to=rows.findIndex(r=>r.id===over);
 if(from<0||to<0||from===to||rows[from].status!=='pending'||rows[to].status!=='pending')return null;
 const next=[...rows];next.splice(to,0,...next.splice(from,1));return reorderList(list,next);
}
