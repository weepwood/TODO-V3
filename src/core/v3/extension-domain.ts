import {inheritedPeriod,periodFields} from './period-inheritance.ts';
import {canonical,counter,nextCounter,emptyOrganization,emptyTiming,validFieldValue,validText,TASK_NOTES_LIMIT} from './contracts.ts';
import type {Command,EntityRow,WorkspaceId,TaskRow,FieldRow} from './contracts.ts';
import type {Decision,Lookup} from './task-domain.ts';
import type {BusinessLookup} from './life-domain.ts';
export function extensionDecision(c:Command,space:WorkspaceId,get:Lookup,at:string,business:BusinessLookup):Decision|null{
 const row=get(c.id),base={id:c.id,workspaceId:space,revision:counter('1','revision')};
 const ok=(...rows:EntityRow[]):Decision=>({status:'accepted',rows});
 const reject=(reason:string):Decision=>({status:'rejected',reason});
 const conflict=(reason:string):Decision=>({status:'conflict',reason});
 const changed=(old:EntityRow,n:EntityRow)=>canonical(old)===canonical(n)?ok():ok({...n,revision:nextCounter(old.revision,'revision')});
 switch(c.type){
 case 'smart-list.create':case 'smart-list.edit':{
  if(c.filter.listId&&get(c.filter.listId)?.kind!=='list')return reject('list-not-found');
  if(c.filter.tagId&&get(c.filter.tagId)?.kind!=='tag')return reject('tag-not-found');
  const fields={name:c.name,filter:structuredClone(c.filter)};
  if(c.type==='smart-list.create')return row?conflict('identity-reserved'):ok({...base,kind:'smart-list',...fields,archived:false});
  if(row?.kind!=='smart-list')return reject('smart-list-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  return changed(row,{...row,...fields,archived:c.archived});
 }
 case 'calendar.create':case 'calendar.edit':{
  const {title,start,end}=c;
  if(c.type==='calendar.create')return row?conflict('identity-reserved'):ok({...base,kind:'calendar',title,start,end,archived:false});
  if(row?.kind!=='calendar')return reject('calendar-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  return changed(row,{...row,title,start,end,archived:c.archived});
 }
 case 'template.create':case 'template.edit':{
  const {name,listId,title,notes,priority,durationMinutes,points}=c;
  if(get(listId)?.kind!=='list')return reject('list-not-found');
  const content=c.content===undefined&&row?.kind==='template'?row.content:c.content;
  if(content?.tagIds.some(id=>get(id)?.kind!=='tag'))return reject('tag-not-found');
  const fields={name,listId,title,notes,priority,durationMinutes,points,...(content?{content:{tagIds:[...content.tagIds].sort(),checklist:[...content.checklist]}}:{})};
  if(c.type==='template.create')return row?conflict('identity-reserved'):ok({...base,kind:'template',...fields,...periodFields(c.periodDays),archived:false});
  if(row?.kind!=='template')return reject('template-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const {periodDays:priorPeriod,content:_priorContent,...previous}=row;return changed(row,{...previous,...fields,...periodFields(c.periodDays,priorPeriod),archived:c.archived});
 }
 case 'template.instantiate':{
  if(row)return conflict('identity-reserved');
  const t=get(c.templateId);if(t?.kind!=='template'||t.archived)return reject('template-not-active');
  if(t.revision!==c.templateRevision)return conflict('template-revision-conflict');
  const instance=c.instance,list=get(instance?.listId??t.listId);
  if(list?.kind!=='list')return reject('list-not-found');
  const period=inheritedPeriod(t.periodDays,c.anchorDay);if(period===undefined)return reject(c.anchorDay===undefined?'period-anchor-required':'period-out-of-range');
  const checklist=t.content?.checklist??[],children=c.checklistIds??[];
  if(children.length!==checklist.length)return reject('template-checklist-mismatch');
  if(children.some(id=>get(id)))return conflict('identity-reserved');
  if(t.content?.tagIds.some(id=>get(id)?.kind!=='tag'))return reject('tag-not-found');
  const day=instance?.start?(instance.start.kind==='date'?instance.start.date:instance.start.dateTime.slice(0,10)):'';
  const source=[instance?.title??t.title,t.notes,...checklist];
  const replace=(value:string)=>instance?value.replace(/\{\{(项目|日期|清单)\}\}/g,(_m,key:string)=>key==='项目'?instance.project:key==='日期'?day:list.name):value;
  if(instance&&source.some(v=>v.includes('{{项目}}')&&!instance.project.trim()||v.includes('{{日期}}')&&!day))return reject('template-variable-required');
  const title=replace(source[0]),notes=replace(source[1]),texts=checklist.map(replace);
  if(!validText(title,1000,true)||!validText(notes,TASK_NOTES_LIMIT)||texts.some(v=>!validText(v,1000,true)))return reject('template-expanded-content-invalid');
  const task:TaskRow={...base,kind:'task',...(period?{taskPeriod:period}:{}),...emptyOrganization(list.id),tagIds:[...(t.content?.tagIds??[])].sort(),...emptyTiming,start:instance?.start??null,title,notes,priority:instance?.priority??t.priority,durationMinutes:instance?.durationMinutes??t.durationMinutes,points:t.points,occurrence:null,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null};
  return ok(task,...children.map((id,i)=>({...base,id,kind:'checklist' as const,taskId:task.id,text:texts[i],done:false,sortKey:(i+1).toString(16).padStart(4,'0')+'000000000000'})));
 }
 case 'field.create':
  if(row)return conflict('identity-reserved');
  if(get(c.listId)?.kind!=='list')return reject('list-not-found');
  return ok({...base,kind:'field',listId:c.listId,name:c.name,fieldType:c.fieldType,options:[...c.options],archived:false});
 case 'field.edit':{
  if(row?.kind!=='field')return reject('field-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if(row.options.some(o=>!c.options.includes(o))||!['select','multi'].includes(row.fieldType)&&c.options.length)return reject('field-options-immutable');
  const n:FieldRow={...row,name:c.name,options:[...c.options],archived:c.archived};
  return changed(row,n);
 }
 case 'field-value.create':case 'field-value.edit':{
  if(c.type==='field-value.create'&&(row||business('field-value:'+c.taskId+':'+c.fieldId)))return conflict('field-value-exists');
  if(c.type==='field-value.edit'&&row?.kind!=='field-value')return reject('field-value-not-found');
  if(c.type==='field-value.edit'&&row?.revision!==c.baseRevision)return conflict('revision-conflict');
  const prior=row?.kind==='field-value'?row:null;
  const task=get(c.type==='field-value.create'?c.taskId:prior!.taskId),field=get(c.type==='field-value.create'?c.fieldId:prior!.fieldId);
  if(task?.kind!=='task'||task.status!=='pending'||field?.kind!=='field'||field.archived||field.listId!==task.listId)return reject('field-not-active');
  if(field.revision!==c.fieldRevision)return conflict('field-revision-conflict');
  if(!validFieldValue(field,c.value))return reject('invalid-field-value');
  const selected=c.value;const value=Array.isArray(selected)?field.options.filter(o=>selected.includes(o)):selected;
  return prior?changed(prior,{...prior,value}):ok({...base,kind:'field-value',taskId:task.id,fieldId:field.id,value});
 }
 case 'attachment.create':{
  if(row)return conflict('identity-reserved');
  const t=get(c.taskId);if(t?.kind!=='task'||t.status==='deleted')return reject('task-not-active');
  return ok({...base,kind:'attachment',taskId:c.taskId,name:c.name,size:c.size,sha256:c.sha256,archived:false});
 }
 case 'attachment.archive':
  if(row?.kind!=='attachment')return reject('attachment-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if(!c.archived){const t=get(row.taskId);if(t?.kind!=='task'||t.status==='deleted')return reject('task-not-active')}
  return changed(row,{...row,archived:c.archived});
 default:return null;
 }
}
