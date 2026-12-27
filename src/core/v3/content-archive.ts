import {canonical,counter,exact,instant,uuid,validateRow,validateCommand,transactionCommand,TRANSACTION_LIMIT} from './contracts.ts';
import type {Cursor,WorkspaceId,EntityRow,EntityId,TaskFields,TaskRow,ListRow,Command,TransactionMember} from './contracts.ts';
import {businessKey} from './life-domain.ts';
import {relationshipError} from './task-domain.ts';
export const ARCHIVE_LIMIT=24*1024*1024,ARCHIVE_ROWS=100000;
export type ContentImage={workspaceId:WorkspaceId;cursor:Cursor;viewVersion:Cursor;pendingCount:number;rows:EntityRow[]};
export type ContentArchive={format:'todo-v3-content';version:1;createdAt:string;image:ContentImage;sha256:string};
const encoder=new TextEncoder();
const bytes=(value:string)=>encoder.encode(value);
async function digest(encoded:ReturnType<typeof bytes>){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoded)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function validateContentImage(v:unknown):asserts v is ContentImage{
 if(!exact(v,['workspaceId','cursor','viewVersion','pendingCount','rows'])||!Number.isSafeInteger(v.pendingCount)||Number(v.pendingCount)<0||!Array.isArray(v.rows)||v.rows.length>ARCHIVE_ROWS)throw Error('无效 V3 内容归档');
 const space=uuid(v.workspaceId,'workspace');counter(v.cursor,'cursor');counter(v.viewVersion,'cursor');
 const ids=new Map<string,EntityRow>(),business=new Set<string>();
 for(const row of v.rows){validateRow(row,space);if(ids.has(row.id))throw Error('重复归档记录');ids.set(row.id,row);const key=businessKey(row);if(key){if(business.has(key))throw Error('重复业务记录');business.add(key)}}
 const visited=new Set<EntityRow['id']>();for(const row of ids.values()){const issue=relationshipError(row,id=>ids.get(id),visited);if(issue)throw Error('归档引用错误：'+issue)}
 // Occurrence predecessors are separate from ordinary dependency edges.
 const checked=new Set<string>();for(const r of ids.values()){if(r.kind!=='task'||r.occurrence?.mode!=='completion')continue;let row:EntityRow|undefined=r;const path=new Set<string>();while(row?.kind==='task'&&row.occurrence?.mode==='completion'&&!checked.has(row.id)){if(path.has(row.id))throw Error('归档重复实例循环');path.add(row.id);row=row.occurrence.previousId?ids.get(row.occurrence.previousId):undefined}for(const id of path)checked.add(id)}
}
export async function createContentArchive(image:ContentImage,createdAt:string):Promise<string>{
 validateContentImage(image);if(!instant(createdAt))throw Error('无效归档时间');
 // The canonical v1 key order is createdAt, format, image, [sha256], version.
 // Freeze the large part once, before yielding to WebCrypto. The two tails
 // contain only ASCII, so their character counts are their byte lengths.
 const prefix=canonical({createdAt,format:'todo-v3-content',image}).slice(0,-1)+',';
 const suffix=(sha256?:string)=>canonical(sha256===undefined?{version:1}:{sha256,version:1}).slice(1);
 const tail=suffix(),encoded=bytes(prefix+tail);
 const size=encoded.byteLength-tail.length+suffix('0'.repeat(64)).length;
 if(size>ARCHIVE_LIMIT)throw Error('归档超过 24 MiB 安全上限，未导出部分数据');
 return prefix+suffix(await digest(encoded));
}
export async function inspectContentArchive(text:string):Promise<ContentArchive>{
 if(text.length>ARCHIVE_LIMIT||bytes(text).byteLength>ARCHIVE_LIMIT)throw Error('归档超过 24 MiB 安全上限');
 const v:unknown=JSON.parse(text);
 if(!exact(v,['format','version','createdAt','image','sha256'])||v.format!=='todo-v3-content'||v.version!==1||!instant(v.createdAt)||typeof v.sha256!=='string'||!/^[0-9a-f]{64}$/.test(v.sha256))throw Error('不支持此归档格式');
 validateContentImage(v.image);const {sha256,...payload}=v;
 if(await digest(bytes(canonical(payload)))!==sha256)throw Error('归档 SHA-256 校验失败');
 return v as ContentArchive;
}
export function compareContent(current:ContentImage,incoming:ContentImage){
 if(current.workspaceId!==incoming.workspaceId)throw Error('不同工作空间不能按记录 ID 比较');
 const before=new Map(current.rows.map(r=>[r.id,r])),after=new Map(incoming.rows.map(r=>[r.id,r])),counts=new Map<string,{kind:string;added:number;removed:number;changed:number;unchanged:number}>();
 const count=(kind:string,key:'added'|'removed'|'changed'|'unchanged')=>{const c=counts.get(kind)??{kind,added:0,removed:0,changed:0,unchanged:0};c[key]++;counts.set(kind,c)};
 for(const [id,r] of before){const next=after.get(id);count(r.kind,!next?'removed':canonical(r)===canonical(next)?'unchanged':'changed')}
 for(const [id,r] of after)if(!before.has(id))count(r.kind,'added');
 return [...counts.values()].sort((a,b)=>a.kind.localeCompare(b.kind));
}

// Deliberately content-only: restoring a task's old scheduling, lifecycle,
// relations, points or identity requires separate domain semantics.
export const RESTORE_FIELDS=['title','notes','priority'] as const;
export type RestoreField=typeof RESTORE_FIELDS[number];
export type RestoreSelection={id:EntityId;fields:RestoreField[]};
export type RestoreCandidate={id:EntityId;title:string;before:TaskFields;after:TaskFields;fields:RestoreField[]};
function eligibleRestore(current:EntityRow|undefined,archived:EntityRow|undefined):current is TaskRow{
 return current?.kind==='task'&&archived?.kind==='task'&&current.workspaceId===archived.workspaceId&&current.id===archived.id&&current.createdAt===archived.createdAt&&current.status==='pending'&&archived.status==='pending'&&current.occurrence===null&&archived.occurrence===null;
}
const fieldsOf=(r:TaskRow):TaskFields=>({title:r.title,notes:r.notes,priority:r.priority});
export function archiveRestoreCandidates(current:ContentImage,incoming:ContentImage){
 if(current.workspaceId!==incoming.workspaceId)throw Error('不同工作空间不能恢复属性');
 const rows=new Map(current.rows.map(r=>[r.id,r])),candidates:RestoreCandidate[]=[];let excluded=0;
 for(const archived of incoming.rows){
  if(archived.kind!=='task')continue;
  const now=rows.get(archived.id);
  if(!eligibleRestore(now,archived)){excluded++;continue}
  const fields=RESTORE_FIELDS.filter(k=>now[k]!==archived[k]);
  if(fields.length)candidates.push({id:now.id,title:now.title,before:fieldsOf(now),after:fieldsOf(archived),fields});
 }
 return {candidates,excluded};
}
export function validateRestoreSelection(selection:unknown):asserts selection is RestoreSelection[]{
 if(!Array.isArray(selection)||selection.length<1||selection.length>TRANSACTION_LIMIT)throw Error('请选择1至50个任务');
 const ids=new Set<string>();
 for(const item of selection){
  if(!exact(item,['id','fields'])||!Array.isArray(item.fields)||item.fields.length<1||item.fields.length>RESTORE_FIELDS.length||new Set(item.fields).size!==item.fields.length||!item.fields.every(k=>RESTORE_FIELDS.includes(k)))throw Error('无效恢复字段');
  const id=uuid(item.id,'entity');if(ids.has(id))throw Error('重复恢复任务');ids.add(id);
 }
}
export function archiveRestoreCommand(space:WorkspaceId,current:ReadonlyMap<EntityId,EntityRow>,incoming:ContentImage,selection:RestoreSelection[]):Command{
 if(incoming.workspaceId!==space)throw Error('不同工作空间不能恢复属性');
 validateRestoreSelection(selection);
 const archived=new Map(incoming.rows.map(r=>[r.id,r])),commands:TransactionMember[]=[];
 for(const item of selection){
  const now=current.get(item.id),old=archived.get(item.id);
  if(!eligibleRestore(now,old)||old?.kind!=='task')throw Error('任务已删除、退役、变化或不支持恢复');
  validateRow(now,space);validateRow(old,space);
  const patch:Partial<TaskFields>={};
  for(const key of item.fields){
   if(now[key]===old[key])throw Error('恢复字段已无差异，请重新比较');
   if(key==='title')patch.title=old.title;else if(key==='notes')patch.notes=old.notes;else patch.priority=old.priority;
  }
  commands.push({type:'task.patch',id:now.id,baseRevision:now.revision,patch});
 }
 if(commands.length===1){validateCommand(commands[0]);return commands[0]}
 return transactionCommand(commands);
}

export const IMPORT_PREVIEW_LIMIT=10000;
export type ImportCandidate={sourceId:EntityId;targetId:EntityId;title:string;notes:string;priority:TaskRow['priority'];sourceList:string};
export type ImportMapping={sourceId:EntityId;targetId:EntityId};
const importable=(r:EntityRow|undefined):r is TaskRow=>r?.kind==='task'&&r.status==='pending'&&r.occurrence===null;
const reservedSource=(space:WorkspaceId,source:WorkspaceId,row:EntityRow|undefined)=>space===source&&row!==undefined&&row.kind!=='task-tombstone';
// Stable namespace-specific UUIDv8, 122 hash bits. Reopening or changing the
// archive / destination list cannot generate a second identity for this source.
export async function archiveImportId(space:WorkspaceId,source:WorkspaceId,id:EntityId):Promise<EntityId>{
 uuid(space,'workspace');uuid(source,'workspace');uuid(id,'entity');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(canonical(['todo-v3/archive-task-copy/v1',space,source,id])))).slice(0,16);
 hash[6]=(hash[6]&15)|128;hash[8]=(hash[8]&63)|128;
 const h=Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
 const result=uuid(h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20),'entity');
 if(result===id)throw Error('导入身份与来源冲突');
 return result;
}
export async function archiveImportCandidates(current:ContentImage,incoming:ContentImage,signal?:AbortSignal){
 signal?.throwIfAborted();
 const space=current.workspaceId,source=incoming.workspaceId;
 const rows=new Map(current.rows.map(r=>[r.id,r])),sourceLists=new Map(incoming.rows.filter((r):r is ListRow=>r.kind==='list').map(r=>[r.id,r.name]));
 // Keep only scalar fields before the first asynchronous ID calculation.
 const eligible:Omit<ImportCandidate,'targetId'>[]=[],candidates:ImportCandidate[]=[];let excluded=0,reserved=0;
 for(const r of incoming.rows){
  if(r.kind!=='task')continue;
  if(!importable(r)){excluded++;continue}
  if(reservedSource(space,source,rows.get(r.id))){reserved++;continue}
  eligible.push({sourceId:r.id,...fieldsOf(r),sourceList:sourceLists.get(r.listId)??r.listId});
  if(eligible.length>IMPORT_PREVIEW_LIMIT)throw Error('可导入任务超过10000项预览预算，请使用较小归档');
 }
 const lists=current.rows.filter((r):r is ListRow=>r.kind==='list').map(r=>({id:r.id,name:r.name})).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 for(let i=0;i<eligible.length;i+=128){
  signal?.throwIfAborted();
  const batch=await Promise.all(eligible.slice(i,i+128).map(async({sourceId,...fields})=>({
   sourceId,targetId:await archiveImportId(space,source,sourceId),...fields
  })));
  signal?.throwIfAborted();
  for(const row of batch)if(rows.has(row.targetId))reserved++;else candidates.push(row);
 }
 return {candidates,excluded,reserved,lists};
}
export function validateImportSelection(selection:unknown):asserts selection is EntityId[]{
 if(!Array.isArray(selection)||selection.length<1||selection.length>TRANSACTION_LIMIT)throw Error('请选择1至50个导入任务');
 const ids=new Set<string>();for(const id of selection){uuid(id,'entity');if(ids.has(id))throw Error('重复导入任务');ids.add(id)}
}
export async function archiveImportMappings(space:WorkspaceId,incoming:ContentImage,selection:EntityId[]):Promise<ImportMapping[]>{
 validateImportSelection(selection);
 return Promise.all(selection.map(async sourceId=>({sourceId,targetId:await archiveImportId(space,incoming.workspaceId,sourceId)})));
}
export function archiveImportCommand(space:WorkspaceId,current:ReadonlyMap<EntityId,EntityRow>,incoming:ContentImage,target:EntityId,mappings:ImportMapping[]):Command{
 uuid(target,'entity');const list=current.get(target);
 if(list?.kind!=='list'||list.workspaceId!==space)throw Error('目标清单已不可用');
 validateImportSelection(mappings.map(m=>m.sourceId));
 const archived=new Map(incoming.rows.map(r=>[r.id,r])),seen=new Set<string>(),commands:TransactionMember[]=[];
 for(const m of mappings){
  const old=archived.get(m.sourceId);uuid(m.targetId,'entity');
  if(!importable(old))throw Error('归档任务不支持导入');
  validateRow(old,incoming.workspaceId);
  if(reservedSource(space,incoming.workspaceId,current.get(m.sourceId)))throw Error('当前工作空间已存在来源任务');
  if(m.sourceId===m.targetId||seen.has(m.targetId)||current.has(m.targetId))throw Error('导入身份已占用或已导入，拒绝重复创建');
  seen.add(m.targetId);
  commands.push({type:'task.create',id:m.targetId,listId:target,...fieldsOf(old)});
 }
 if(commands.length===1){validateCommand(commands[0]);return commands[0]}
 return transactionCommand(commands);
}
