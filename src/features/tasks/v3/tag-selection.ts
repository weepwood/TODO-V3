import type {EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import {organizeTask} from './task-intents.ts';

export const maxTaskTags=100;
export type TagChanges={add:EntityId[];remove:EntityId[]};

// Replay only the explicit additions and removals after a user reload.
// Replacing the entire old set would discard unrelated edits from a peer.
export function selectedTags(base:readonly EntityId[],changes:TagChanges){
 const ids=new Set(base);
 for(const id of changes.remove)ids.delete(id);
 for(const id of changes.add)ids.add(id);
 return [...ids].sort();
}

export function toggleTag(base:readonly EntityId[],changes:TagChanges,id:EntityId):TagChanges{
 const before=new Set(base);
 const after=new Set(selectedTags(base,changes));
 if(after.has(id))after.delete(id);
 else if(after.size<maxTaskTags)after.add(id);
 else return changes;
 return {add:[...after].filter(value=>!before.has(value)),remove:base.filter(value=>!after.has(value))};
}

export function sameTags(current:readonly EntityId[],next:readonly EntityId[]){
 const ids=new Set(current);
 return ids.size===current.length&&ids.size===next.length&&new Set(next).size===ids.size&&next.every(id=>ids.has(id));
}

export function tagSelection(task:TaskRow,changes:TagChanges,available:ReadonlySet<EntityId>){
 const ids=selectedTags(task.tagIds,changes);
 const changed=!sameTags(task.tagIds,ids);
 const missing=ids.filter(id=>!available.has(id));
 const valid=task.status==='pending'&&!missing.length&&ids.length<=maxTaskTags;
 const command=valid&&changed?organizeTask(task,{tagIds:ids}):null;
 return {ids,changed,missing,command};
}
