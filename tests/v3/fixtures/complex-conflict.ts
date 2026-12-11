import {canonical,uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {Command,EntityRow,TaskRow,ListRow} from '../../../src/core/v3/contracts.ts';
import {sha256} from '@noble/hashes/sha2.js';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import {createBackupValidationStage} from '../../../src/services/v3/backup-validation.ts';
import {exportLocalBackup} from '../../../src/services/v3/backup-export.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import type {RecordStore} from '../../../src/services/v3/record-store.ts';
export const id=(n:number)=>uuid('49000000-0000-4000-8000-'+String(70000+n).padStart(12,'0'),'entity');
export const owner=id(1),source={workspaceId:uuid(id(2),'workspace'),deviceId:uuid(id(3),'device'),generation:'1'},scope=canonical([source.workspaceId,source.deviceId,source.generation]),at='2026-12-11T00:00:00.000Z';
const rev=(n:number)=>counter(String(n),'revision'),base=(n:number)=>({id:id(n),workspaceId:source.workspaceId,revision:rev(1)});
export const lists:ListRow[]=[10,11,12].map(n=>({...base(n),kind:'list',name:'清单 '+n,folderId:null}));
export const task=(n:number):TaskRow=>({...base(n),kind:'task',listId:lists[0].id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:(0x1000000000000000n+BigInt(n)).toString(16),start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'任务 '+n,notes:'原始',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
export const data=new TextEncoder().encode('synthetic attachment proof');
const hash=Array.from(sha256(data),x=>x.toString(16).padStart(2,'0')).join('');
export const ids=[40,41,42,43,44].map(n=>uuid(id(n),'operation'));
const empty=async function*(){};
export async function seedComplex(store:RecordStore){
 const repo=createV3Repository(store,source),tasks=[20,21,22,23,24,25].map(task);
 const attachment={...base(30),kind:'attachment' as const,taskId:id(24),name:'proof.txt',size:data.length,sha256:hash,archived:false};
 await repo.bootstrap({workspaceId:source.workspaceId,cursor:counter('0','cursor'),rows:[...lists,...tasks,attachment]});
 async function commit(changes:EntityRow[]){
  const from=(await repo.syncState()).cursor,to=counter(String(BigInt(from)+1n),'cursor');
  await repo.receiveCommit({workspaceId:source.workspaceId,from,to,changes});return to;
 }
 async function reject(op:typeof ids[number],command:Command,changes:EntityRow[][]){
  await repo.execute(op,command,at);
  let cursor=(await repo.syncState()).cursor;for(const rows of changes)cursor=await commit(rows);
  await repo.receiveReceipt({...source,operationId:op,status:'conflict',cursor,reason:'revision-conflict',entityRevision:null});await repo.discardRejected();
 }
 await reject(ids[0],{type:'transaction.apply',id:id(20),commands:[20,21].map(n=>({type:'task.edit',id:id(n),baseRevision:rev(1),patch:{title:'本机 '+n}}))},[[20,21].map(n=>({...task(n),revision:rev(2),title:'远端 '+n}))]);
 await reject(ids[1],{type:'task.edit',id:id(22),baseRevision:rev(1),patch:{title:'本机被删除任务'}},[[{...task(22),revision:rev(2),status:'deleted',deletedAt:at}],[{...base(22),revision:rev(3),kind:'task-tombstone'}]]);
 const t=task(23);
 await reject(ids[2],{type:'task.organize',id:t.id,baseRevision:t.revision,listId:lists[1].id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:t.sortKey},[[{...t,revision:rev(2),listId:lists[2].id}]]);
 // A local attachment reference intent loses its live parent on the remote side.
 await reject(ids[3],{type:'attachment.create',id:id(31),taskId:id(25),name:'new.txt',size:data.length,sha256:hash},[[{...task(25),revision:rev(2),status:'deleted',deletedAt:at}],[{...base(25),revision:rev(3),kind:'task-tombstone'}]]);
 // Existing attachment lifecycle versus a remote hard retirement, with
 // historical attachment bytes preserved in the backup evidence.
 await reject(ids[4],{type:'attachment.archive',id:attachment.id,baseRevision:rev(1),archived:true},[[{...attachment,revision:rev(2),archived:true}],[{...base(30),revision:rev(3),kind:'attachment-tombstone'}]]);
 const stage=createBackupValidationStage(store,id(90)),out:Uint8Array[]=[];
 try{
  const info=await exportLocalBackup(store,source,{run:work=>work(async()=>{})},{preferences:empty,attachmentMetadata:empty},id(91),at,async b=>{out.push(b.slice())},undefined,{stage,readAttachment:async()=>new Blob([data.slice()])});
  const recovery=createIsolatedRecovery(store),key=await recovery.reserve();
  await recovery.restore(key,(async function*(){yield* out})());return {key,records:info.count,ids,out};
 }finally{await stage.clear()}
}
