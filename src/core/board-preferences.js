import {columnKey} from './board-settings.js';
export * from './board-settings.js';
// Local presentation only; no change to task or sync schema.
import {fieldValueLabel} from './task-custom-fields.ts';
import {customValueFor} from './advanced-task-view.js';
export function boardGroups(data,group){
 if(group==='priority')return [[3,'高优先级'],[2,'中优先级'],[1,'低优先级'],[0,'无优先级']].map(([n,label])=>['priority:'+n,label,t=>t.priority===n]);
 if(group==='list')return data.lists.map(l=>['list:'+l.id,l.name,t=>t.listId===l.id,l.color]);
 return null;
}
// Only unambiguous existing operations are offered on these lanes.
export function boardGroupPatch(task,group,key,lists){
 if(group==='priority'&&/^priority:[0-3]$/.test(key))return {priority:Number(key.slice(9))};
 if(group==='list'&&key.startsWith('list:')&&lists.some(l=>l.id===key.slice(5))&&task.listId!==key.slice(5))return {listId:key.slice(5),sectionId:null,customStage:undefined};
 return null;
}

export const groupableFields=list=>(list?.customFields||[]).filter(f=>!f.archived&&['select','multi','boolean'].includes(f.type));
export function fieldGroupContext(data,prefs){
 const list=data.lists.find(l=>l.id===prefs.fieldList);
 const field=groupableFields(list).find(f=>f.id===prefs.fieldId);
 return {list,field};
}
export function readOnlyBoardGroups(data,group,list,field){
 if(group==='tag'){
  // Limit lanes, not task coverage. The overflow lane includes every
  // task with any remaining configured tag, and untagged is distinct.
  const used=new Set(data.tasks.filter(t=>!t.deletedAt&&t.status==='pending').flatMap(t=>t.tags||[]));
  const tags=data.tags.filter(t=>used.has(t.id)),visible=tags.slice(0,24),overflow=new Set(tags.slice(24).map(t=>t.id)),known=new Set(tags.map(t=>t.id));
  return [...visible.map(t=>['tag:id:'+t.id,t.name,x=>x.tags?.includes(t.id),t.color]),...(overflow.size?[['tag:overflow','其他标签',x=>x.tags?.some(k=>overflow.has(k))]]:[]),['tag:empty','无标签',x=>!x.tags?.some(k=>known.has(k))]];
 }
 if(group!=='field'||!list||!field)return [];
 const value=t=>customValueFor(t,list.id,field.id);
 const values=field.type==='boolean'?[true,false]:field.options;
 return [...values.map((v,i)=>['field:'+i,field.type==='boolean'?(v?'是':'否'):v,t=>{const x=value(t);return Array.isArray(x)?x.includes(v):x===v}]),['field:empty','未填写',t=>value(t)===undefined]];
}
export function boardWip(limit,stage,count){
 return stage==='doing'&&limit>0?{limit,count,over:count>limit,full:count===limit}:null;
}

export function boardColumnValues(task,lists,columns){
 const list=lists.find(l=>l.id===task.listId);
 return columns.flatMap(c=>{
  if(c.listId!==task.listId)return [];
  const f=list?.customFields?.find(f=>f.id===c.fieldId&&!f.archived);
  if(!f)return [];
  const value=customValueFor(task,c.listId,c.fieldId);
  return value===undefined?[]:[{id:columnKey(c),name:f.name,value:fieldValueLabel(f.type,value)}];
 });
}
