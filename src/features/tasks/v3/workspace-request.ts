import {canonical,type Cursor,type EntityId,type TaskRow} from '../../../core/v3/contracts.ts';
import type {SearchHit} from '../../../core/v3/command-search.ts';
import type {TaskPageQuery,TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {browseQuery} from './browse-query.ts';
import type {TaskBucket} from './list-layout.ts';
import {taskEditFingerprint} from './task-intents.ts';

// A palette selection owns both point reads. Do not change the page, ask to
// discard a draft or record recency until the editor image is also verified.
export async function resolvePaletteHit(
 app:Pick<V3Application,'resolveSearchHit'|'taskDetail'>,hit:SearchHit,version:Cursor,
 signal:AbortSignal,current:()=>boolean
){
 const check=()=>{signal.throwIfAborted();if(!current())throw Error('view-changed')};
 check();
 const row=await app.resolveSearchHit(hit.entityId,version,signal);
 check();
 if(!row||row.id!==hit.entityId||row.kind!==hit.kind||hit.id!==row.kind+':'+row.id)throw Error('view-changed');
 if(row.kind!=='task')return {row,detail:null};
 if(row.status==='deleted'||row.title!==hit.name)throw Error('view-changed');
 const detail=await app.taskDetail(row.id);
 check();
 if(!detail||detail.viewVersion!==version||taskEditFingerprint(detail.task)!==taskEditFingerprint(row))throw Error('view-changed');
 return {row,detail};
}

// Search only this rendered page, including collapsed groups. An off-page
// result still has a usable detail, without fetching any intervening pages.
export function paletteTaskPage(task:TaskRow,buckets:readonly TaskBucket[],query:TaskPageQuery|null,tokens:(TaskPageToken|null)[]){
 if(query)for(const bucket of buckets){
  const loaded=bucket.items.find(item=>item.id===task.id);
  if(!loaded)continue;
  if(taskEditFingerprint(loaded)!==taskEditFingerprint(task))throw Error('view-changed');
  return {query,tokens,bucket:bucket.id};
 }
 const destination:TaskPageQuery=task.status==='completed'?browseQuery('completed'):{kind:'list',listId:task.listId};
 return {query:destination,tokens:[null],bucket:null};
}

// A page read uses the last token. Its published identity also includes the
// return path, so two histories ending on the same page remain distinct.
export function workspaceRequest(
 query:TaskPageQuery|null,tokens:readonly (TaskPageToken|null)[],version:number,
 catalog?:EntityId,folder?:EntityId,tag?:EntityId
){
 const keyFor=(resolved:TaskPageQuery|null)=>canonical([resolved,tokens,catalog??null,folder??null,tag??null,version]);
 const key=keyFor(query);
 // The reader returns its own copy. Equivalent queries can reuse the key
 // without encoding the entire navigation history a second time.
 const sameQuery=(value:TaskPageQuery|null)=>value===query||canonical(value)===canonical(query);
 return {
  key,
  args:[tokens.at(-1)??null,catalog,folder,tag] as const,
  resolvedKey:(resolved:TaskPageQuery|null)=>sameQuery(resolved)?key:keyFor(resolved),
  matchesPage:(current:TaskPageQuery|null,history:readonly (TaskPageToken|null)[])=>
   sameQuery(current)&&
   (tokens===history||canonical(tokens)===canonical(history))
 };
}
