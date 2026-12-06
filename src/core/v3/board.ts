import {canonical,validateCommand} from './contracts.ts';
import type {CatalogRow,Command,Cursor,EntityId,ListRow,TaskRow,Priority} from './contracts.ts';
import {effectiveStatus,statusOptions} from './task-status.ts';
export type BoardGroup='status'|'priority'|'list'|'tag';
export type Lane={id:string;name:string;color?:string;stage?:'todo'|'doing';rows:TaskRow[]};
export type BoardScope={group:BoardGroup;listId:EntityId|null;showCompleted:boolean};
export function boardLanes(rows:TaskRow[],lists:ListRow[],tags:CatalogRow[],scope:BoardScope):Lane[]{
 const active=rows.filter(r=>r.status==='pending'&&(!scope.listId||r.listId===scope.listId)),done=rows.filter(r=>r.status==='completed'&&(!scope.listId||r.listId===scope.listId));
 let lanes:Lane[];
 if(scope.group==='status'){
  const list=scope.listId?lists.find(l=>l.id===scope.listId):undefined;
  const options=list?statusOptions(list):[{id:'todo',name:'待处理',stage:'todo' as const},{id:'doing',name:'进行中',stage:'doing' as const}];
  lanes=options.map(o=>({...o,rows:active.filter(r=>list?effectiveStatus(r,list)?.id===o.id:(r.stage??'todo')===o.id)}));
 }else if(scope.group==='priority'){
  lanes=[3,2,1,0].map(p=>({id:'priority:'+p,name:['无优先级','低优先级','中优先级','高优先级'][p],rows:active.filter(r=>r.priority===p)}));
 }else if(scope.group==='list'){
  lanes=lists.filter(l=>!scope.listId||l.id===scope.listId).map(l=>({id:'list:'+l.id,name:l.name,rows:active.filter(r=>r.listId===l.id)}));
 }else{
  const sorted=tags.slice().sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)),shown=sorted.slice(0,24),rest=new Set(sorted.slice(24).map(r=>r.id));
  lanes=shown.map(t=>({id:'tag:'+t.id,name:t.name,rows:active.filter(r=>r.tagIds.includes(t.id))}));
  if(rest.size)lanes.push({id:'tag:overflow',name:'其他标签',rows:active.filter(r=>r.tagIds.some(id=>rest.has(id)))});
  lanes.push({id:'tag:empty',name:'无标签',rows:active.filter(r=>!r.tagIds.length)});
 }
 if(scope.showCompleted)lanes.push({id:'done',name:'已完成',rows:done.slice().sort((a,b)=>(b.completedAt??'').localeCompare(a.completedAt??'')||a.id.localeCompare(b.id))});
 return lanes;
}
export type BoardGesture={version:Cursor;scope:BoardScope;row:TaskRow;list:ListRow};
export function boardGesture(row:TaskRow,list:ListRow,scope:BoardScope,version:Cursor):BoardGesture{
 if(row.listId!==list.id)throw Error('invalid board owner');
 return {row:structuredClone(row),list:structuredClone(list),scope:structuredClone(scope),version};
}
export function boardCommand(gesture:BoardGesture,row:TaskRow,list:ListRow,scope:BoardScope,version:Cursor,target:string,lists:ListRow[]):Command|null{
 if(gesture.version!==version||canonical(gesture.scope)!==canonical(scope)||canonical(gesture.row)!==canonical(row)||canonical(gesture.list)!==canonical(list))throw Error('看板已变化，请重新移动');
 if(row.listId!==list.id||scope.listId&&row.listId!==scope.listId||scope.group==='tag'||row.status!=='pending')throw Error('此卡片不可移动');
 let command:Command|null=null;
 if(target==='done'){
  if(row.occurrence?.mode==='completion')throw Error('请在任务详情完成此重复任务');
  command={type:'task.complete',id:row.id,baseRevision:row.revision};
 }else if(scope.group==='status'){
  if(!scope.listId&&target===(row.stage??'todo'))return null;
  const value=scope.listId?target:target==='todo'?list.statusConfig?.defaultId??'todo':target==='doing'?'doing':null;
  if(value===null||!statusOptions(list).some(r=>r.id===value))throw Error('状态已不可用');
  if(effectiveStatus(row,list)?.id===value)return null;
  command={type:'task.stage',id:row.id,baseRevision:row.revision,listRevision:list.revision,value};
 }else if(scope.group==='priority'&&/^priority:[0-3]$/.test(target)){
  const priority=Number(target.slice(9)) as Priority;if(row.priority===priority)return null;
  command={type:'task.patch',id:row.id,baseRevision:row.revision,patch:{priority}};
 }else if(scope.group==='list'&&target.startsWith('list:')){
  const dest=lists.find(l=>l.id===target.slice(5));if(!dest||scope.listId&&dest.id!==scope.listId)throw Error('目标清单已不可用');
  if(dest.id===row.listId)return null;
  command={type:'task.organize',id:row.id,baseRevision:row.revision,listId:dest.id,sectionId:null,parentId:row.parentId,tagIds:row.tagIds,dependsOn:row.dependsOn,sortKey:row.sortKey};
 }else throw Error('无效看板目标');
 validateCommand(command);return command;
}
