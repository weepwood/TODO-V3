import {executionHoldLabel} from '../../../core/v3/next-action.ts';
import {initialRanks} from '../../../core/v3/group-order.ts';
import {transactionCommand,validateCommand,nextCounter} from '../../../core/v3/contracts.ts';
import type {TaskRow,Command,ListRow,EntityId,CatalogRow,TransactionMember} from '../../../core/v3/contracts.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import {taskDateLabel,compactDateLabel} from './date-label.ts';
import {scheduleTask,reorderList,taskEditFingerprint} from './task-intents.ts';
export function rowPresentation(row:TaskRow,today:string,now=Date.now(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone){
 const start=row.start,deadline=row.deadline;
 const date=start?.kind==='date'?start.date:start?.kind==='floating'?start.dateTime.slice(0,10):'';
 const time=start?.kind==='floating'?start.dateTime.slice(11):'';
 const startDisplay=taskDateLabel(start,today,zone),deadlineDisplay=taskDateLabel(deadline,today,zone);
 const completedDisplay=row.completedAt&&Number.isFinite(Date.parse(row.completedAt))?taskDateLabel({kind:'instant',timestamp:row.completedAt},today,zone):null;
 const overdue=deadline?.kind==='date'?deadline.date<today:deadline?.kind==='floating'?new Date(deadline.dateTime).getTime()<now:deadline?Date.parse(deadline.timestamp)<now:false;
 return {task:{id:row.id,title:row.title,listId:row.listId,priority:row.priority,status:row.status,stage:row.stage??'todo',customStage:row.customStage,deletedAt:row.deletedAt,completedAt:row.completedAt,tags:row.tagIds,date,time,duration:row.durationMinutes,points:row.points,manualProgress:row.manualProgress},
  source:{executionHoldLabel:executionHoldLabel(row,today),startLabel:startDisplay?.label??null,startExact:startDisplay?.exact,startLate:!!startDisplay&&startDisplay.day<today,deadlineLabel:deadlineDisplay?.label??null,deadlineExact:deadlineDisplay?.exact,completedLabel:completedDisplay?compactDateLabel(completedDisplay.day,today)+'完成':null,completedExact:completedDisplay?.exact,deadlineOverdue:overdue,recurring:row.occurrence!==null,canSchedule:canScheduleRow(row)}};
}
export function canScheduleRow(row:TaskRow){
 return row.status==='pending'&&row.occurrence===null&&!row.plan?.locked&&!row.plan?.segments.length&&(!row.start||row.start.kind==='date'||row.start.kind==='floating');
}
export function rowScheduleCommand(row:TaskRow,date:string|null):Command|null{
 if(!canScheduleRow(row))throw Error('请在详情中调整此任务的计划时间');
 const start:TemporalValue|null=date===null?null:row.start?.kind==='floating'?{kind:'floating',dateTime:date+'T'+row.start.dateTime.slice(11)}:{kind:'date',date};
 return scheduleTask(row,{start,deadline:row.deadline,durationMinutes:row.durationMinutes});
}

// Session-only compensating command. An intervening edit (even an
// unrelated attribute) invalidates the receipt; never overwrite later data.
export function scheduleUndoReceipt(row:TaskRow,command:Extract<Command,{type:'task.schedule'}>){
 if(command.id!==row.id||command.baseRevision!==row.revision)throw Error('invalid schedule receipt');
 const after={...row,start:command.start,deadline:command.deadline,durationMinutes:command.durationMinutes,revision:nextCounter(row.revision,'revision')};
 return {before:structuredClone(row),after:taskEditFingerprint(after)};
}
export function undoRowSchedule(receipt:ReturnType<typeof scheduleUndoReceipt>,current:TaskRow):Command|null{
 if(!canScheduleRow(current)||taskEditFingerprint(current)!==receipt.after)throw Error('任务已变化，不能安全撤销改期');
 return scheduleTask(current,{start:receipt.before.start,deadline:receipt.before.deadline,durationMinutes:receipt.before.durationMinutes});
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

// Destination order is reconstructed only from a complete unfiltered snapshot.
// All destination pending members participate in the strict transaction.
export function canDragSectionRows(list:ListRow|null,rows:readonly TaskRow[],sections:readonly CatalogRow[],complete:boolean){
 return !!list&&complete&&rows.length<=50&&rows.some(r=>r.status==='pending')&&rows.every(r=>r.listId===list.id&&r.status!=='deleted'&&(r.sectionId===null||sections.some(s=>s.kind==='section'&&s.id===r.sectionId&&s.listId===list.id)));
}
export function sectionDropCommand(list:ListRow,rows:readonly TaskRow[],sections:readonly CatalogRow[],complete:boolean,activeId:string,overId:string):Command|null{
 if(!canDragSectionRows(list,rows,sections,complete))throw Error('跨分组拖拽需要完整清单及分组目录');
 const active=rows.find(r=>r.id===activeId);if(!active||active.status!=='pending'||activeId===overId)return null;
 const header=overId.startsWith('section-drop:'),key=header?overId.slice('section-drop:'.length):null;
 const over=header?null:rows.find(r=>r.id===overId);
 if(!header&&(!over||over.status!=='pending'))return null;
 if(header&&key!=='unassigned'&&!sections.some(s=>s.kind==='section'&&s.id===key&&s.listId===list.id))return null;
 const sectionId=header?(key==='unassigned'?null:key as EntityId):over!.sectionId;
 const destination=rows.filter(r=>r.status==='pending'&&r.sectionId===sectionId);
 const same=active.sectionId===sectionId,from=destination.findIndex(r=>r.id===activeId),to=over?destination.findIndex(r=>r.id===overId):destination.length;
 if(same&&(from===to||header&&from===destination.length-1))return null;
 const next=destination.filter(r=>r.id!==activeId);
 const insert=header?next.length:Math.min(to,next.length);
 next.splice(insert,0,active);
 const ranks=initialRanks(next.length);
 const commands:TransactionMember[]=next.map((r,i)=>({type:'task.organize',id:r.id,baseRevision:r.revision,listId:list.id,sectionId,parentId:r.parentId,tagIds:r.tagIds,dependsOn:r.dependsOn,sortKey:ranks[i]}));
 if(commands.length===1){validateCommand(commands[0]);return commands[0]}
 return transactionCommand(commands);
}
