import {canonical,uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {TaskRow,ListRow,Command,OperationId,Cursor,WorkspaceId,DeviceId} from '../../../src/core/v3/contracts.ts';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import {createBackupValidationStage} from '../../../src/services/v3/backup-validation.ts';
import {exportLocalBackup} from '../../../src/services/v3/backup-export.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import type {RecordStore} from '../../../src/services/v3/record-store.ts';
export const id=(n:number)=>'49000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const owner=id(1),source={workspaceId:uuid(id(2),'workspace'),deviceId:uuid(id(3),'device'),generation:'1'},scope=canonical([source.workspaceId,source.deviceId,'1']),at='2026-12-05T00:00:00.000Z';
export const list:ListRow={kind:'list',id:uuid(id(10),'entity'),workspaceId:source.workspaceId,revision:counter('1','revision'),name:'合成清单',folderId:null};
export const tasks=Array.from({length:6},(_,i):TaskRow=>({kind:'task',id:uuid(id(20+i),'entity'),workspaceId:source.workspaceId,revision:counter('1','revision'),listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:(0x1000000000000000n+BigInt(i)).toString(16),start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'原始任务 '+(i+1),notes:'原始备注',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at}));
const opId=(n:number)=>uuid(id(n),'operation');
const empty=async function*(){};
export async function seedDecision(store:RecordStore){
 const repo=createV3Repository(store,source);await repo.bootstrap({workspaceId:source.workspaceId,cursor:counter('0','cursor'),rows:[list,...tasks]});
 for(let i=0;i<5;i++){
  const current=tasks[i],command:Command=i===3?{type:'task.delete',id:current.id,baseRevision:current.revision}:{type:'task.edit',id:current.id,baseRevision:current.revision,patch:{title:'本机标题 '+(i+1),notes:'本机备注 '+(i+1),priority:3}};
  const op=await repo.execute(opId(40+i),command,at);
  // A causal tail is archived with its original prediction and predecessor.
  if(i===4){const row=await repo.find(current.id) as TaskRow;await repo.execute(opId(45),{type:'task.edit',id:current.id,baseRevision:row.revision,patch:{notes:'队列后继意图'}},at)}
  const before=(await repo.syncState()).cursor,after=counter(String(Number(before)+1),'cursor');
  const remote:TaskRow={...current,revision:counter('2','revision'),title:'远端标题 '+(i+1),notes:'远端备注 '+(i+1),priority:2,...(i===2?{status:'deleted',deletedAt:at}: {})};
  await repo.receiveCommit({workspaceId:source.workspaceId,from:before,to:after,changes:[remote]});
  await repo.receiveReceipt({...source,operationId:op.operationId,status:'conflict',cursor:after,reason:'revision-conflict',entityRevision:null});
  await repo.discardRejected();
 }
 // An unrelated live pending intent remains source evidence, not restored outbox.
 await repo.execute(opId(46),{type:'task.edit',id:tasks[5].id,baseRevision:tasks[5].revision,patch:{title:'尚未发送的意图'}},at);
 const stage=createBackupValidationStage(store,id(90)),out:Uint8Array[]=[];
 const result=await exportLocalBackup(store,source,{run:work=>work(async()=>{})},{preferences:empty,attachmentMetadata:empty},id(91),at,async b=>{out.push(b.slice())},undefined,{stage,readAttachment:async()=>undefined});
 await stage.clear();
 const recovery=createIsolatedRecovery(store),key=await recovery.reserve();
 async function* chunks(){for(const b of out)yield b}
 await recovery.restore(key,chunks());
 return {key,records:result.count,ids:Array.from({length:6},(_,i)=>opId(40+i))};
}
