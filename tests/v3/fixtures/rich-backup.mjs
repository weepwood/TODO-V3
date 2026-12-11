import {createHash} from 'node:crypto';
import {canonical} from '../../../src/core/v3/contracts.ts';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import {exportLocalBackup,backupPreferences} from '../../../src/services/v3/backup-export.ts';
import {createBackupValidationStage} from '../../../src/services/v3/backup-validation.ts';
export async function richSource(store){
const id=n=>'44000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const source={workspaceId:id(1),deviceId:id(2),generation:'1'},w=source.workspaceId,scope=canonical([w,source.deviceId,'1']);
const base=(kind,n)=>({kind,id:id(n),workspaceId:w,revision:'3'});
const list={...base('list',10),name:'List',folderId:id(11)},tag={...base('tag',12),name:'Tag'};
const task={...base('task',14),listId:list.id,sectionId:id(13),parentId:null,tagIds:[tag.id],dependsOn:[],sortKey:'1000000000000000',start:{kind:'date',date:'2026-12-06'},deadline:null,durationMinutes:90,points:0,occurrence:null,title:'任务 🌲',notes:'Line 1\nLine 2',priority:3,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const attachment={...base('attachment',24),taskId:task.id,name:'proof.txt',size:5,sha256:createHash('sha256').update('proof').digest('hex'),archived:false};
const rows=[list,{...base('folder',11),name:'Folder'},tag,{...base('section',13),listId:list.id,name:'Section'},task,
 {...base('checklist',15),taskId:task.id,text:'Check',done:true,sortKey:'1000000000000000'},
 {...base('reminder',16),taskId:task.id,when:{kind:'floating',dateTime:'2026-12-06T09:00'},enabled:true},
 {...base('habit',17),name:'Read',mode:'quantity',target:30,unit:'minutes',archived:false},
 {...base('checkin',18),habitId:id(17),day:'2026-12-05',amount:20},
 {...base('focus',19),taskId:task.id,ownerDeviceId:source.deviceId,startedAt:at,endedAt:'2026-12-05T00:10:00.000Z',status:'finished'},
 {...base('series',20),listId:list.id,title:'Repeat',notes:'',priority:0,frequency:'daily',interval:1,startsOn:'2026-12-05',endsOn:null,archived:false},
 {...base('reward',21),name:'Reward',cost:1,archived:false},
 {...base('redemption',22),rewardId:id(21),name:'Reward',cost:1,createdAt:at,refundedAt:at},
 {...base('field',23),listId:list.id,name:'Field',fieldType:'text',options:[],archived:false},attachment,
 {...base('field-value',25),taskId:task.id,fieldId:id(23),value:'Value'},
 {...base('template',26),name:'Template',listId:list.id,title:'Template task',notes:'',priority:1,durationMinutes:45,points:0,archived:false},
 {...base('calendar',27),title:'Event',start:{kind:'date',date:'2026-12-06'},end:{kind:'date',date:'2026-12-07'},archived:false},
 {...base('smart-list',28),name:'Smart',filter:{view:'all',text:'',priority:null,listId:list.id,tagId:tag.id},archived:false},
 ...['task-tombstone','checklist-tombstone','reminder-tombstone','field-value-tombstone','attachment-tombstone','section-tombstone'].map((k,i)=>base(k,30+i))];
const goal={id:id(40),period:'2026-12',title:'Goal',listIds:[list.id],taskIds:[task.id],completed:2,focusMinutes:90};
const lease={run:work=>work(async()=>{})}; // isolated fixture: no other writers
const external={preferences:()=>backupPreferences(k=>k==='theme'?'dark':k==='todo-v3-focus-cycle-v1'?'{"focusMinutes":25}':null),attachmentMetadata:async function*(){yield {key:attachment.id,kind:'attachment',payload:attachment}}};
async function sourceFile(store){
 const repo=createV3Repository(store,source);
 await repo.bootstrap({workspaceId:w,cursor:'7',rows});
 await repo.saveProjectGoal(goal.id,goal,await repo.catalogVersion());
 await repo.saveWorkflow([],await repo.catalogVersion());
 const op=await repo.execute(id(50),{type:'task.edit',id:task.id,baseRevision:'3',patch:{title:'Rejected intent'}},at);
 await repo.receiveReceipt({workspaceId:w,deviceId:source.deviceId,generation:'1',operationId:op.operationId,status:'conflict',cursor:'7',reason:'revision-conflict',entityRevision:null});
 await repo.discardRejected();
 await repo.execute(id(51),{type:'task.edit',id:task.id,baseRevision:'3',patch:{notes:'Pending notes'}},at);
 const output=[],stage=createBackupValidationStage(store,id(99));
 const info=await exportLocalBackup(store,source,lease,external,id(91),at,async b=>output.push(Buffer.from(b)),undefined,{stage,readAttachment:async()=>new Blob(['proof'])});
 await stage.clear();
 return {file:Buffer.concat(output),info};
}

 return {...await sourceFile(store),rows,attachment,goal,scope};
}
