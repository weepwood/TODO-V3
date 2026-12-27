import {canonical,uuid,validateCommand,transactionCommand,validPriority} from '../../../core/v3/contracts.ts';
import type {Command,TaskRow,TaskFields,TaskTiming,TaskPatch,EntityId,Priority,ListRow,Cursor,ChecklistRow,TransactionMember,CatalogRow} from '../../../core/v3/contracts.ts';
import {validateTemporal,type TemporalValue} from '../../../core/v3/temporal.ts';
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
 const patch=Object.fromEntries(Object.entries(draft).filter(([k,v])=>{
  const before=k==='manualProgress'?base.manualProgress??null:base[k as keyof TaskRow];
  if(before===v)return false;
  return k!=='start'&&k!=='deadline'||canonical(before)!==canonical(v);
 })) as TaskPatch;
 if(!Object.keys(patch).length)return null;
 const command:Command={type:'task.patch',id:base.id,baseRevision:base.revision,patch};
 validateCommand(command);return command;
}

// Save the complete, version-fenced source snapshot; never truncate checklist content.
export function templateFromTask(task:TaskRow,checklist:readonly ChecklistRow[],total:number|null,id:EntityId):Command{
 if(task.status!=='pending')throw Error('仅待办任务可以保存为模板');
 if(total===null||total!==checklist.length||total>40)throw Error('模板最多支持40个检查项，不能保存不完整的检查清单');
 if(checklist.some(r=>r.taskId!==task.id)||new Set(checklist.map(r=>r.id)).size!==checklist.length)throw Error('检查清单不一致');
 const command:Command={type:'template.create',id,name:[...task.title.trim()].slice(0,200).join(''),listId:task.listId,...taskFields(task),durationMinutes:task.durationMinutes,points:task.points,content:{tagIds:[...task.tagIds],checklist:checklist.map(r=>r.text)}};
 validateCommand(command);return command;
}
type TemplateSource=Pick<import('../../../services/v3/web-session.ts').V3Application,'taskDetail'|'executeFromView'>;
export async function saveTaskTemplate(app:TemplateSource,task:TaskRow,version:Cursor,id:EntityId){
 const detail=await app.taskDetail(task.id);
 if(!detail||detail.viewVersion!==version||taskEditFingerprint(detail.task)!==taskEditFingerprint(task))throw Error('view-changed');
 const command=templateFromTask(detail.task,detail.checklist,detail.checklistSummary?.total??null,id);
 return app.executeFromView(command,version);
}

export function bulkPriority(rows:readonly TaskRow[],priority:Priority):Command|null{
 if(!validPriority(priority)||!rows.length||rows.length>50||rows.some(r=>r.status!=='pending')||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('批量优先级仅支持50项以内的不同待办任务');
 const commands:TransactionMember[]=rows.filter(r=>r.priority!==priority).map(r=>({type:'task.edit',id:r.id,baseRevision:r.revision,patch:{priority}}));
 return commands.length===0?null:commands.length===1?commands[0]:transactionCommand(commands);
}

export function duplicateTaskCommand(task:TaskRow,checklist:readonly ChecklistRow[],total:number|null,id:EntityId,newId:()=>EntityId):Command{
 if(task.status!=='pending')throw Error('仅待办任务可以复制');
 if(total===null||total!==checklist.length||total>49)throw Error('原子复制最多支持49个检查项，不能复制不完整的检查清单');
 if(checklist.some(r=>r.taskId!==task.id)||new Set(checklist.map(r=>r.id)).size!==checklist.length)throw Error('检查清单不一致');
 const members:TransactionMember[]=[{type:'task.create',id,listId:task.listId,title:[...task.title].slice(0,996).join('')+'（副本）',notes:task.notes,priority:task.priority,initial:{durationMinutes:task.durationMinutes,points:task.points,startDate:null,sectionId:task.sectionId,tagIds:[...task.tagIds],...(task.start?{start:task.start}:{})}},...checklist.map((r,i)=>({type:'checklist.create' as const,id:newId(),taskId:id,text:r.text,sortKey:(i+1).toString(16).padStart(4,'0')+'000000000000'}))];
 if(members.length>1)return transactionCommand(members);validateCommand(members[0]);return members[0];
}
export async function duplicateTaskFromView(app:TemplateSource,task:TaskRow,version:Cursor,id:EntityId,newId:()=>EntityId){
 const detail=await app.taskDetail(task.id);
 if(!detail||detail.viewVersion!==version||taskEditFingerprint(detail.task)!==taskEditFingerprint(task))throw Error('view-changed');
 return app.executeFromView(duplicateTaskCommand(detail.task,detail.checklist,detail.checklistSummary?.total??null,id,newId),version);
}

export type BulkPropertyFields={duration:number}|{deadline:string}|{listId:EntityId;sectionId:EntityId|null};
export function bulkPropertyPlan(tasks:readonly TaskRow[],fields:BulkPropertyFields,lists:readonly ListRow[],sections:readonly CatalogRow[]){
 if(!tasks.length||tasks.length>50||tasks.some(t=>t.status!=='pending')||new Set(tasks.map(t=>t.id)).size!==tasks.length)throw Error('批量属性仅支持50项以内的不同待办任务');
 const commands:TransactionMember[]=[],rows:{id:EntityId;title:string;beforeLabel:string;afterLabel:string;warning?:string}[]=[];
 const place=(listId:EntityId,sectionId:EntityId|null)=>(lists.find(l=>l.id===listId)?.name??'原清单')+' / '+(sectionId?sections.find(s=>s.id===sectionId)?.name??'原分组':'未分组');
 if('listId' in fields&&(!lists.some(l=>l.id===fields.listId)||fields.sectionId!==null&&!sections.some(s=>s.kind==='section'&&s.id===fields.sectionId&&s.listId===fields.listId)))throw Error('目标清单或分组不存在');
 if('duration' in fields&&(!Number.isInteger(fields.duration)||fields.duration<1||fields.duration>1440))throw Error('预计时长须为1至1440分钟');
 for(const t of tasks){
  let command:TransactionMember,beforeLabel:string,afterLabel:string,warning:string|undefined;
  if('duration' in fields){
   if(t.durationMinutes===fields.duration)continue;
   command={type:'task.patch',id:t.id,baseRevision:t.revision,patch:{durationMinutes:fields.duration}};
   beforeLabel=t.durationMinutes+' 分钟';afterLabel=fields.duration+' 分钟';
   if(t.plan?.locked)warning='保留锁定的时间块及占位时长';
  }else if('deadline' in fields){
   const deadline=fields.deadline?{kind:'date' as const,date:fields.deadline}:null;
   if(canonical(deadline)===canonical(t.deadline))continue;
   command={type:'task.patch',id:t.id,baseRevision:t.revision,patch:{deadline}};
   beforeLabel=temporalLabel(t.deadline);afterLabel=temporalLabel(deadline);
   if(t.deadline?.kind==='instant'||t.deadline?.kind==='zoned'||t.deadline?.kind==='floating')warning='原有精确截止时间将替换为日期或清除';
  }else{
   if(t.listId===fields.listId&&t.sectionId===fields.sectionId)continue;
   command={type:'task.organize',id:t.id,baseRevision:t.revision,listId:fields.listId,sectionId:fields.sectionId,parentId:t.parentId,tagIds:[...t.tagIds],dependsOn:[...t.dependsOn],sortKey:t.sortKey};
   beforeLabel=place(t.listId,t.sectionId);afterLabel=place(fields.listId,fields.sectionId);
   if(t.listId!==fields.listId&&t.customStage)warning='跨清单移动将清除原清单自定义状态';
  }
  validateCommand(command);commands.push(command);rows.push({id:t.id,title:t.title,beforeLabel,afterLabel,...(warning?{warning}:{})});
 }
 const command=commands.length===0?null:commands.length===1?commands[0]:transactionCommand(commands);
 return {command,rows};
}

// Civil controls must never round-trip absolute timestamps into floating time.
export function civilEditorValue(value:TemporalValue|null){
 if(value?.kind==='instant'||value?.kind==='zoned')return {date:'',time:'',absolute:true,label:temporalLabel(value)};
 return {date:value?.kind==='date'?value.date:value?.kind==='floating'?value.dateTime.slice(0,10):'',time:value?.kind==='floating'?value.dateTime.slice(11):'',absolute:false,label:null};
}
export function civilEditorChange(value:TemporalValue|null,part:'date'|'time',next:string):TemporalValue|null{
 const prior=civilEditorValue(value);if(prior.absolute)throw Error('绝对时间不可通过本地日期控件转换');
 const date=part==='date'?next:prior.date,time=part==='time'?next:prior.time;
 if(!date){if(part==='time'&&time)throw Error('请先设置计划日期');return null}
 const result:TemporalValue=time?{kind:'floating',dateTime:date+'T'+time}:{kind:'date',date};
 validateTemporal(result);return result;
}
export function civilDeadlineChange(value:TemporalValue|null,text:string):TemporalValue|null{
 if(civilEditorValue(value).absolute)throw Error('绝对时间不可通过本地日期控件转换');
 if(!text)return null;
 const result:TemporalValue=text.includes('T')?{kind:'floating',dateTime:text}:{kind:'date',date:text};validateTemporal(result);return result;
}
