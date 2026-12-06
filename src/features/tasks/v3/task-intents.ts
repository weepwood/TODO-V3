import {canonical,uuid,validateCommand} from '../../../core/v3/contracts.ts';
import type {Command,TaskRow,TaskFields,TaskTiming,TaskPatch,EntityId,Priority,ListRow} from '../../../core/v3/contracts.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
export function newEntityId(){return uuid(crypto.randomUUID(),'entity')}
export function editTask(base:TaskRow,draft:TaskFields):Command|null{
 const patch:Partial<TaskFields>={};
 if(base.title!==draft.title)patch.title=draft.title;
 if(base.notes!==draft.notes)patch.notes=draft.notes;
 if(base.priority!==draft.priority)patch.priority=draft.priority;
 if(!Object.keys(patch).length)return null;
 const command:Command={type:'task.edit',id:base.id,baseRevision:base.revision,patch};validateCommand(command);return command;
}
export function taskFields(row:TaskRow):TaskFields{return {title:row.title,notes:row.notes,priority:row.priority}}
export function taskTiming(row:TaskRow):TaskTiming{return {start:row.start,deadline:row.deadline,durationMinutes:row.durationMinutes}}
export function scheduleTask(base:TaskRow,timing:TaskTiming):Command|null{
 if(canonical(taskTiming(base))===canonical(timing))return null;
 const command:Command={type:'task.schedule',id:base.id,baseRevision:base.revision,...timing};validateCommand(command);return command;
}
export function moveTask(base:TaskRow,listId:EntityId):Command|null{
 if(listId===base.listId)return null;
 // The old section belongs to the old list. Retain every other relationship.
 const command:Command={type:'task.organize',id:base.id,baseRevision:base.revision,listId,sectionId:null,parentId:base.parentId,tagIds:[...base.tagIds],dependsOn:[...base.dependsOn],sortKey:base.sortKey};validateCommand(command);return command;
}
export function priorityFromInput(value:string):Priority{
 if(value==='0'||value==='1'||value==='2'||value==='3')return Number(value) as Priority;
 throw Error('invalid priority');
}
export function temporalLabel(v:TemporalValue|null):string{
 if(v===null)return '未设置';
 switch(v.kind){
 case 'date':return v.date;
 case 'floating':return v.dateTime.replace('T',' ');
 case 'instant':return v.timestamp+' (UTC)';
 case 'zoned':return v.dateTime.replace('T',' ')+' '+v.timeZone+' · '+v.timestamp;
 }
}

// Predicted and confirmed revisions can have the same number but different
// contents after a conflict. Ignore server-owned clock fields, not domain facts.
export function taskEditFingerprint(row:TaskRow):string{
 const {createdAt,updatedAt,completedAt,deletedAt,...domain}=row;
 return canonical(domain);
}

export function organizeTask(base:TaskRow,patch:Partial<Pick<TaskRow,'sectionId'|'parentId'|'tagIds'|'dependsOn'>>):Command|null{
 const prior={listId:base.listId,sectionId:base.sectionId,parentId:base.parentId,tagIds:base.tagIds,dependsOn:base.dependsOn,sortKey:base.sortKey};
 const fields={...prior,...patch,tagIds:[...(patch.tagIds??base.tagIds)].sort(),dependsOn:[...(patch.dependsOn??base.dependsOn)].sort()};
 if(canonical(prior)===canonical(fields))return null;
 const command:Command={type:'task.organize',id:base.id,baseRevision:base.revision,...fields};validateCommand(command);return command;
}
export function completeSelected(rows:readonly TaskRow[]):Command{
 if(!rows.length||rows.length>100||rows.some(r=>r.status!=='pending'||r.occurrence?.mode==='completion'))throw Error('批量完成仅支持普通待办和固定周期实例');
 const members=rows.map(r=>({id:r.id,baseRevision:r.revision}));
 const command:Command=members.length===1?{type:'task.complete',...members[0]}:{type:'task.completeBatch',...members[0],others:members.slice(1)};
 validateCommand(command);return command;
}
export function reorderList(list:ListRow,rows:readonly TaskRow[]):Command{
 if(!rows.length||rows.length>100||rows.some(r=>r.listId!==list.id||r.status==='deleted'))throw Error('仅支持完整清单内最多 100 个未删除任务');
 const command:Command={type:'list.reorder',id:list.id,baseRevision:list.revision,members:rows.map(r=>({id:r.id,baseRevision:r.revision}))};
 validateCommand(command);return command;
}

// Only include changed attributes; unedited times retain their exact kind.
export function patchTask(base:TaskRow,fields:TaskFields,timing:TaskTiming,points:number,manualProgress:number|null=base.manualProgress??null):Command|null{
 const draft={...fields,...timing,points,manualProgress};
 const patch=Object.fromEntries(Object.entries(draft).filter(([k,v])=>canonical(k==='manualProgress'?base.manualProgress??null:base[k as keyof TaskRow])!==canonical(v))) as TaskPatch;
 if(!Object.keys(patch).length)return null;
 const command:Command={type:'task.patch',id:base.id,baseRevision:base.revision,patch};
 validateCommand(command);return command;
}
