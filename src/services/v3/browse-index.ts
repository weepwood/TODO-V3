// Status partition preserves the original list/rank/id ordering within the
// selected status. Compact facts let date/priority/tag filters avoid task reads.
import {exact,uuid,validPriority,validRank} from '../../core/v3/contracts.ts';
import type {TaskRow} from '../../core/v3/contracts.ts';
import {browseFacts} from '../../core/v3/task-query.ts';
import type {BrowseFacts,BrowseQuery} from '../../core/v3/task-query.ts';
import {validateTemporal} from '../../core/v3/temporal.ts';
export const browsePrefix='view-browse:',browseReady='view-browse-ready',browseProgress='view-browse-progress';
export const browseKey=(r:TaskRow)=>r.status==='deleted'?null:browsePrefix+r.status+':'+r.listId+':'+r.sortKey+':'+r.id;
export function browseDocument(r:TaskRow){
 const {priority,tagIds,start,recurring}=browseFacts(r);return {priority,tagIds,start,recurring};
}
export const browseStatus=(q:BrowseQuery)=>q.view==='completed'?'completed':'pending';
export function browseIdentity(k:string,status:'pending'|'completed'){
 const prefix=browsePrefix+status+':';
 if(!k.startsWith(prefix))throw Error('invalid browse index prefix');
 const parts=k.slice(prefix.length).split(':');
 if(parts.length!==3||!validRank(parts[1]))throw Error('invalid browse index key');
 return {listId:uuid(parts[0],'entity'),id:uuid(parts[2],'entity')};
}
export function browseCandidate(k:string,raw:string,status:'pending'|'completed'){
 const {listId,id}=browseIdentity(k,status),v:unknown=JSON.parse(raw);
 if(!exact(v,['priority','tagIds','start','recurring'])||!validPriority(v.priority)||!Array.isArray(v.tagIds)||typeof v.recurring!=='boolean')throw Error('invalid browse index facts');
 for(const tag of v.tagIds)uuid(tag,'entity');
 if(v.start!==null)validateTemporal(v.start);
 const facts:BrowseFacts={status,listId,tagIds:v.tagIds,priority:v.priority,start:v.start,recurring:v.recurring};
 return {id,facts};
}
