import {sha256} from '@noble/hashes/sha2.js';
import {canonical,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {EntityRow,EntityId,WorkspaceId} from '../../core/v3/contracts.ts';
import type {ProjectGoal} from '../../core/v3/project-goals.ts';

const encoder=new TextEncoder();
export const mergeDigest=(v:unknown)=>Array.from(sha256(encoder.encode(canonical(v))),b=>b.toString(16).padStart(2,'0')).join('');
// Stable namespace uses original destination/source workspace lineage, never
// the ephemeral recovery generation or the backup file's random ID.
export function mergeEntityId(target:string,source:string,id:string):EntityId{
 uuid(target,'workspace');uuid(source,'workspace');uuid(id,'entity');
 const h=mergeDigest(['todo-v3-isolated-merge-v1',target,source,id]);
 return uuid(h.slice(0,8)+'-'+h.slice(8,12)+'-8'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32),'entity');
}
export function remapMergeRow(input:EntityRow,target:WorkspaceId,source:WorkspaceId):EntityRow{
 const map=(id:EntityId)=>mergeEntityId(target,source,id),nullable=(id:EntityId|null)=>id===null?null:map(id);
 const r=structuredClone(input);r.id=map(r.id);r.workspaceId=target;
 switch(r.kind){
 case 'task':
  r.listId=map(r.listId);r.sectionId=nullable(r.sectionId);r.parentId=nullable(r.parentId);r.tagIds=r.tagIds.map(map);r.dependsOn=r.dependsOn.map(map);
  if(r.occurrence){r.occurrence.seriesId=map(r.occurrence.seriesId);r.occurrence.previousId=nullable(r.occurrence.previousId)}
  if(r.plan)r.plan.segments=r.plan.segments.map(s=>({...s,id:map(s.id)}));
  if(r.customStage)r.customStage.listId=map(r.customStage.listId);
  break;
 case 'list':r.folderId=nullable(r.folderId);break;
 case 'section':case 'series':case 'field':r.listId=map(r.listId);break;
 case 'template':r.listId=map(r.listId);if(r.content)r.content.tagIds=r.content.tagIds.map(map);break;
 case 'smart-list':r.filter.listId=nullable(r.filter.listId);r.filter.tagId=nullable(r.filter.tagId);break;
 case 'checklist':case 'reminder':case 'attachment':r.taskId=map(r.taskId);break;
 case 'field-value':r.taskId=map(r.taskId);r.fieldId=map(r.fieldId);break;
 case 'checkin':r.habitId=map(r.habitId);if(r.journal)for(const e of r.journal.entries)if(e.kind==='focus')e.source=map(uuid(e.source,'entity'));break;
 case 'focus':r.taskId=nullable(r.taskId);
  if(r.habitCredit){r.habitCredit.habitId=map(r.habitCredit.habitId);r.habitCredit.checkinId=map(r.habitCredit.checkinId)}
  if(r.habitBinding)r.habitBinding.habitId=map(r.habitBinding.habitId);
  if(r.queuePlan){r.queuePlan.sessionId=map(r.queuePlan.sessionId);r.queuePlan.members=r.queuePlan.members.map(m=>({...m,taskId:map(m.taskId)}))}
  break;
 case 'redemption':r.rewardId=map(r.rewardId);break;
 case 'folder':case 'tag':case 'habit':case 'reward':case 'calendar':case 'task-tombstone':case 'checklist-tombstone':case 'reminder-tombstone':case 'field-value-tombstone':case 'attachment-tombstone':case 'section-tombstone':break;
 default:{const exhaustive:never=r;throw Error('unregistered merge entity: '+exhaustive)}
 }
 validateRow(r,target);return r;
}
export function remapMergeGoal(g:ProjectGoal,target:WorkspaceId,source:WorkspaceId):ProjectGoal{
 const map=(id:EntityId)=>mergeEntityId(target,source,id);
 return {...g,id:map(g.id),listIds:g.listIds.map(map),taskIds:g.taskIds.map(map)};
}
export function mergeFingerprint(source:{workspaceId:string;deviceId:string;generation:string},sections:readonly {section:string;count:number;sha256:string}[]){
 // Empty optional sections and header creation IDs are intentionally excluded.
 return mergeDigest([source,sections.filter(s=>s.count>0).map(s=>[s.section,s.count,s.sha256])]);
}
