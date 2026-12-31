import {describeV3Attachment} from '../../../src/services/v3/attachment-cache.ts';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import type {RecordStore} from '../../../src/services/v3/record-store.ts';
import {canonical} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,AttachmentRow,WorkspaceId,DeviceId,EntityId} from '../../../src/core/v3/contracts.ts';

export const id=(n:number)=>('46000000-0000-4000-8000-'+String(n).padStart(12,'0')) as EntityId;
export const owner=id(1) as string,w=id(2) as unknown as WorkspaceId,device=id(3) as unknown as DeviceId,at='2026-12-05T00:00:00.000Z';
export const source={workspaceId:w,deviceId:device,generation:'1'},scope=canonical([w,device,'1']);
export const row=(kind:string,n:number)=>({kind,id:id(n),workspaceId:w,revision:'1'});
const list={...row('list',10),name:'List',folderId:null};
const tag={...row('tag',11),name:'Tag'};
export const task={...row('task',12),listId:list.id,sectionId:null,parentId:null,tagIds:[tag.id],dependsOn:[],sortKey:'1000000000000000',start:{kind:'date',date:'2026-12-06'},deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Backup task',notes:'Synthetic',priority:1,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const habit={...row('habit',13),name:'Read',mode:'quantity',target:30,unit:'minutes',archived:false};
const checkin={...row('checkin',14),habitId:habit.id,day:'2026-12-05',amount:20};
const focus={...row('focus',15),taskId:task.id,ownerDeviceId:device,startedAt:at,endedAt:'2026-12-05T00:10:00.000Z',status:'finished'};
export const goal={id:id(30),period:'2026-12',title:'Goal',listIds:[list.id],taskIds:[task.id],completed:1,focusMinutes:30};

export async function seedBackupSource(store:RecordStore,put:(row:AttachmentRow,blob:Blob)=>Promise<void>,legacy=false){
 const attachments:AttachmentRow[]=[];
 for(const [i,size] of [300001,530009].entries()){
  const blob=new Blob([Uint8Array.from({length:size},(_,j)=>(j*31+i)%251)]),desc=await describeV3Attachment('proof-'+i+'.bin',blob);
  const r={...row('attachment',20+i),taskId:task.id,...desc,archived:false} as AttachmentRow;
  await put(r,blob);attachments.push({...r,archived:i===1});
 }
 const repo=createV3Repository(store,source as Parameters<typeof createV3Repository>[1]);
 await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,tag,task,habit,checkin,focus,...attachments] as EntityRow[]});
 // A fresh pre-history workspace stored the current goal alone. Never
 // strip history from a modern export or filter records on restoration.
 if(legacy)await store.transact(scope,'readwrite',t=>t.put('project-goals',canonical([goal])));
 else await repo.saveProjectGoal(goal.id,goal,await repo.catalogVersion(),at);
 return attachments;
}
