import {counter,uuid} from '../../core/v3/contracts.ts';
import type {Command,Cursor,DeviceId,EntityId,EntityRow,Operation,OperationId,WorkspaceId} from '../../core/v3/contracts.ts';
import {archiveRestoreCommand,validateRestoreSelection,archiveImportCommand,archiveImportMappings,validateImportSelection} from '../../core/v3/content-archive.ts';
import type {ContentImage,RestoreSelection} from '../../core/v3/content-archive.ts';
import {hasUnresolvedConflicts} from './conflict-resolution.ts';
import {lookupEntity} from './entity-record.ts';
import type {RecordTransaction,ScopedTransaction} from './record-store.ts';
import type {ReportMeta} from './workspace-read.ts';

type Ports={
 read:ScopedTransaction;
 write:ScopedTransaction;
 meta:(t:RecordTransaction)=>Promise<ReportMeta>;
 stage:(t:RecordTransaction,id:OperationId,cmd:Command,at:string,source:'application',version:Cursor)=>Promise<Operation>;
};

// The application verifies the whole archive. The write needs only the chosen
// source records. Keep an isolated copy before mapping IDs or waiting for I/O.
function selectedImage(incoming:ContentImage,ids:EntityId[]):ContentImage{
 const selected=new Set(ids),rows=new Map<EntityId,EntityRow>();
 for(const row of incoming.rows){
  if(!selected.has(row.id))continue;
  if(rows.has(row.id))throw Error('重复归档记录');
  rows.set(row.id,structuredClone(row));
 }
 return {...incoming,rows:[...rows.values()]};
}

export function createArchiveWriter(space:WorkspaceId,device:DeviceId,{read,write,meta,stage}:Ports){
 const archiveRestoreStatus=()=>read(async t=>{
  const {viewVersion,pendingCount}=await meta(t);
  return {viewVersion,pendingCount,hasConflicts:await hasUnresolvedConflicts(t,device)};
 });

 async function currentRows(t:RecordTransaction,expected:Cursor,ids:EntityId[],mode:'import'|'restore'){
  const m=await meta(t);
  if(m.viewVersion!==counter(expected,'cursor'))throw Error('view-changed');
  if(m.pendingCount!==0||await hasUnresolvedConflicts(t,device)){
   throw Error(mode==='import'?'请先同步并处理冲突，再导入归档任务':'请先同步并处理冲突，再恢复归档属性');
  }
  const rows=new Map<EntityId,EntityRow>();
  for(const id of new Set(ids)){
   const row=await lookupEntity(t,id,space);
   if(row)rows.set(id,row);
   if(mode==='restore'&&(await t.get('tail:'+id)!==undefined||await t.get('batch-lock:'+id)!==undefined))throw Error('任务尚有待确认修改');
  }
  return rows;
 }

 async function importArchiveTasks(incoming:ContentImage,selection:EntityId[],target:EntityId,expected:Cursor,operationId:OperationId,at:string){
  const ids=structuredClone(selection);
  validateImportSelection(ids);uuid(target,'entity');
  const source=selectedImage(incoming,ids);
  // WebCrypto must finish before opening the IndexedDB write transaction.
  const mappings=await archiveImportMappings(space,source,ids);
  return write(async t=>{
   const keys=[target,...mappings.flatMap(m=>[m.sourceId,m.targetId])];
   const rows=await currentRows(t,expected,keys,'import');
   const command=archiveImportCommand(space,rows,source,target,mappings);
   return stage(t,operationId,command,at,'application',expected);
  });
 }

 async function restoreArchiveFields(incoming:ContentImage,selection:RestoreSelection[],expected:Cursor,operationId:OperationId,at:string){
  const chosen=structuredClone(selection);
  validateRestoreSelection(chosen);
  const ids=chosen.map(item=>item.id),source=selectedImage(incoming,ids);
  return write(async t=>{
   const rows=await currentRows(t,expected,ids,'restore');
   const command=archiveRestoreCommand(space,rows,source,chosen);
   return stage(t,operationId,command,at,'application',expected);
  });
 }
 return {archiveRestoreStatus,importArchiveTasks,restoreArchiveFields};
}
