import {exact,uuid,validText,validPriority,validateCommand,transactionCommand,counter,TRANSACTION_LIMIT,canonical,TASK_NOTES_LIMIT} from './contracts.ts';
import type {Command,EntityId,Priority,TransactionMember,WorkspaceId} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay} from '../civil-date.ts';
import {jsonBytes} from './sync-budget.ts';
export const BUNDLE_LIMIT=40,BUNDLE_TASK_LIMIT=20,BUNDLE_BYTES=256*1024;
export type BundleNode={key:EntityId;title:string;notes:string;priority:Priority;durationMinutes:number;points:number;dayOffset:number;deadlineOffset:number|null;parent:EntityId|null;dependencies:EntityId[];checklist:string[];tagIds:EntityId[]};
export type BundleTemplate={id:EntityId;name:string;nodes:BundleNode[]};
export type BundleInput={templateId:EntityId;listId:EntityId;anchor:string;project:string};
export type BundlePreview={templateId:EntityId;listId:EntityId;listName:string;anchor:string;project:string;rows:(BundleNode&{date:string;deadlineDate:string|null})[];entityCount:number;totalMinutes:number};
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
export function bundleOrder(nodes:BundleNode[]){
 const pending=new Map(nodes.map(n=>[n.key,n])),done=new Set<EntityId>(),ordered:BundleNode[]=[];
 if(pending.size!==nodes.length)throw Error('组合任务标识重复');
 for(const n of nodes)for(const ref of [...n.dependencies,...(n.parent?[n.parent]:[])])if(!pending.has(ref)||ref===n.key)throw Error('组合任务关系无效');
 while(pending.size){
  const next=[...pending.values()].find(n=>(!n.parent||done.has(n.parent))&&n.dependencies.every(id=>done.has(id)));
  if(!next)throw Error('父子或依赖关系存在循环');
  pending.delete(next.key);done.add(next.key);ordered.push(next);
 }
 return ordered;
}
export function validateBundle(v:unknown):asserts v is BundleTemplate{
 if(!exact(v,['id','name','nodes'])||!validText(v.name,200,true)||!Array.isArray(v.nodes)||v.nodes.length<2||v.nodes.length>BUNDLE_TASK_LIMIT)throw Error('组合模板需要2至20项任务');
 uuid(v.id,'entity');
 let count=v.nodes.length;
 for(const n of v.nodes){
  if(!exact(n,['key','title','notes','priority','durationMinutes','points','dayOffset','deadlineOffset','parent','dependencies','checklist','tagIds'])||!validText(n.title,1000,true)||!validText(n.notes,TASK_NOTES_LIMIT)||!validPriority(n.priority)||!integer(n.durationMinutes,1,10080)||!integer(n.points,-99999,99999)||!integer(n.dayOffset,-365,365)||n.deadlineOffset!==null&&(!integer(n.deadlineOffset,-365,365)||n.deadlineOffset<n.dayOffset)||!Array.isArray(n.dependencies)||!Array.isArray(n.checklist)||!Array.isArray(n.tagIds)||n.checklist.length>40||n.tagIds.length>100||n.dependencies.length>BUNDLE_TASK_LIMIT||n.checklist.some(t=>!validText(t,1000,true)))throw Error('组合任务字段无效');
  uuid(n.key,'entity');if(n.parent!==null)uuid(n.parent,'entity');
  for(const ids of [n.dependencies,n.tagIds]){if(new Set(ids).size!==ids.length)throw Error('重复关联');for(const id of ids)uuid(id,'entity')}
  count+=n.checklist.length;
 }
 if(count>TRANSACTION_LIMIT||jsonBytes(v)>BUNDLE_BYTES)throw Error('组合超出事务实体或字节预算');
 bundleOrder(v.nodes as BundleNode[]);
}
export function validateBundles(v:unknown):asserts v is BundleTemplate[]{
 if(!Array.isArray(v)||v.length>BUNDLE_LIMIT)throw Error('最多保存40份组合模板');
 const ids=new Set();for(const b of v){validateBundle(b);if(ids.has(b.id))throw Error('重复组合模板');ids.add(b.id)}
 // Local native storage limits a single record to 2 MB.
 if(jsonBytes(v)>1024*1024)throw Error('组合模板总容量超出1 MiB');
}

// Allow for the file envelope even at the single-definition byte limit.
export const BUNDLE_FILE_BYTES=BUNDLE_BYTES+1024;
const bundleFormat='todo-v3-bundle-template';
const tagWorkspace=(template:BundleTemplate,space:WorkspaceId)=>template.nodes.some(n=>n.tagIds.length)?uuid(space,'workspace'):null;
export function serializeBundleTemplate(template:BundleTemplate,workspaceId:WorkspaceId){
 validateBundle(template);
 return JSON.stringify({format:bundleFormat,version:1,tagWorkspaceId:tagWorkspace(template,workspaceId),template});
}
export async function readBundleTemplateFile(file:{size:number;arrayBuffer():Promise<ArrayBuffer>},model:{workspaceId:WorkspaceId;rows:BundleTemplate[]},id:EntityId):Promise<BundleTemplate>{
 if(file.size>BUNDLE_FILE_BYTES)throw Error('组合模板文件过大');
 const bytes=await file.arrayBuffer();
 const invalid='组合模板文件格式或版本无效';
 let data:unknown;
 try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw Error(invalid)}
 if(!exact(data,['format','version','tagWorkspaceId','template'])||data.format!==bundleFormat||data.version!==1)throw Error(invalid);
 const template=data.template;
 validateBundle(template);
 if(data.tagWorkspaceId!==tagWorkspace(template,model.workspaceId))throw Error('标签与当前工作空间不匹配');
 // Node keys are local to this graph. Only the definition needs a new ID.
 if(id===template.id)throw Error('导入需要新的组合模板标识');
 const copy={...template,id};
 validateBundles([...model.rows,copy]);
 return copy;
}

export function validateBundleInput(v:unknown):asserts v is BundleInput{
 if(!exact(v,['templateId','listId','anchor','project'])||!civilDay(v.anchor)||!validText(v.project,200))throw Error('组合实例参数无效');
 uuid(v.templateId,'entity');uuid(v.listId,'entity');
}
export function bundlePreview(template:BundleTemplate,input:BundleInput,listName:string):BundlePreview{
 validateBundle(template);validateBundleInput(input);if(template.id!==input.templateId||!validText(listName,200,true))throw Error('组合模板或清单不匹配');
 const rows=bundleOrder(template.nodes).map(n=>{
  const date=shiftDay(input.anchor,n.dayOffset),deadlineDate=n.deadlineOffset===null?null:shiftDay(input.anchor,n.deadlineOffset);
  if(!civilDay(date)||deadlineDate!==null&&!civilDay(deadlineDate))throw Error('相对日期超出有效范围');
  const replace=(s:string)=>{
   if(s.includes('{{项目}}')&&!input.project.trim())throw Error('请填写项目变量');
   return s.replace(/\{\{(项目|日期|清单)\}\}/g,(_m,k:string)=>k==='项目'?input.project:k==='日期'?date:listName);
  };
  const title=replace(n.title),notes=replace(n.notes),checklist=n.checklist.map(replace);
  if(!validText(title,1000,true)||!validText(notes,TASK_NOTES_LIMIT)||checklist.some(t=>!validText(t,1000,true)))throw Error('变量展开后内容无效');
  return {...n,title,notes,checklist,date,deadlineDate};
 });
 const model={...input,listName,rows,entityCount:rows.reduce((s,r)=>s+1+r.checklist.length,0),totalMinutes:rows.reduce((s,r)=>s+r.durationMinutes,0)};
 // Validate the actual expanded wire budget with distinct fixed-size temporary IDs.
 bundleCommand(model,Array.from({length:model.entityCount},(_,i)=>uuid('00000000-0000-4000-8000-'+(i+1).toString(16).padStart(12,'0'),'entity')));
 return model;
}
export function bundleCommand(preview:BundlePreview,ids:EntityId[]):Command{
 if(ids.length!==preview.entityCount||new Set(ids).size!==ids.length)throw Error('组合实例标识不匹配');
 ids.forEach(id=>uuid(id,'entity'));
 let cursor=0;const mapped=new Map<EntityId,EntityId>(),commands:TransactionMember[]=[];
 for(const n of preview.rows){
  const id=ids[cursor++],parent=n.parent?mapped.get(n.parent):null,deps=n.dependencies.map(ref=>mapped.get(ref));
  if(n.parent&&!parent||deps.some(ref=>!ref))throw Error('组合关系尚未创建');
  const command:TransactionMember={type:'task.create',id,listId:preview.listId,title:n.title,notes:n.notes,priority:n.priority,initial:{durationMinutes:n.durationMinutes,points:n.points,startDate:n.date,...(n.deadlineDate?{deadlineDate:n.deadlineDate}:{}),...(n.tagIds.length?{tagIds:n.tagIds}:{}),...(deps.length?{dependsOn:deps as EntityId[]}:{} )},...(parent?{parent:{id:parent,revision:counter('1','revision')}}:{})};
  commands.push(command);mapped.set(n.key,id);
  n.checklist.forEach((text,i)=>commands.push({type:'checklist.create',id:ids[cursor++],taskId:id,text,sortKey:(i+1).toString(16).padStart(4,'0')+'000000000000'}));
 }
 if(cursor!==ids.length)throw Error('组合实例实体数不匹配');
 const command=transactionCommand(commands);validateCommand(command);return command;
}
export const sameBundlePreview=(a:BundlePreview,b:BundlePreview)=>canonical(a)===canonical(b);
