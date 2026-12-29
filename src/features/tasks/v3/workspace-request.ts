import {canonical,type Cursor,type EntityId,type TaskRow} from '../../../core/v3/contracts.ts';
import type {SearchHit} from '../../../core/v3/command-search.ts';
import {BROWSE_BUDGET} from '../../../core/v3/task-query.ts';
import type {TaskPageQuery,TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {browseQuery} from './browse-query.ts';
import type {TaskBucket} from './list-layout.ts';
import {taskEditFingerprint} from './task-intents.ts';

export const PAGE_SIZE=50;
// 与仓储批量扫描的 10000 项上限一致，避免一次定位遍历整个工作空间。
const PALETTE_SCAN_BUDGET=10000;

function checkSelection(signal:AbortSignal,current:()=>boolean){
 signal.throwIfAborted();
 if(!current())throw Error('view-changed');
}

// A palette selection owns both point reads. Do not change the page, ask to
// discard a draft or record recency until the editor image is also verified.
export async function resolvePaletteHit(
 app:Pick<V3Application,'resolveSearchHit'|'taskDetail'>,hit:SearchHit,version:Cursor,
 signal:AbortSignal,current:()=>boolean
){
 checkSelection(signal,current);
 const row=await app.resolveSearchHit(hit.entityId,version,signal);
 checkSelection(signal,current);
 if(!row||row.id!==hit.entityId||row.kind!==hit.kind||hit.id!==row.kind+':'+row.id)throw Error('view-changed');
 if(row.kind!=='task')return {row,detail:null};
 if(row.status==='deleted'||row.title!==hit.name)throw Error('view-changed');
 const detail=await app.taskDetail(row.id);
 checkSelection(signal,current);
 if(!detail||detail.viewVersion!==version||taskEditFingerprint(detail.task)!==taskEditFingerprint(row))throw Error('view-changed');
 return {row,detail};
}

type PaletteRead={app:Pick<V3Application,'taskPage'>;version:Cursor;signal:AbortSignal;current:()=>boolean};
export async function paletteTaskPage(
 task:TaskRow,buckets:readonly TaskBucket[],query:TaskPageQuery|null,tokens:(TaskPageToken|null)[],
 {app,version,signal,current}:PaletteRead
){
 checkSelection(signal,current);
 const contains=(rows:readonly TaskRow[])=>{
  const loaded=rows.find(item=>item.id===task.id);
  if(loaded&&taskEditFingerprint(loaded)!==taskEditFingerprint(task))throw Error('view-changed');
  return !!loaded;
 };
 if(query)for(const bucket of buckets){
  if(contains(bucket.items))return {query,tokens,bucket:bucket.id};
 }
 const destination:TaskPageQuery=task.status==='completed'?browseQuery('completed'):{kind:'list',listId:task.listId};
 const history:(TaskPageToken|null)[]=[null];
 // 已完成视图可能整页没有匹配项。先为完整一页留足预算，再按实际检查数扣减。
 const maxExamined=destination.kind==='browse'?BROWSE_BUDGET:PAGE_SIZE;
 let remaining=PALETTE_SCAN_BUDGET;
 while(remaining>=maxExamined){
  const page=await app.taskPage(destination,PAGE_SIZE,history.at(-1)??null,signal);
  checkSelection(signal,current);
  if(page.status==='restart'||page.viewVersion!==version)throw Error('view-changed');
  if(!Number.isSafeInteger(page.examined)||page.examined<=0||page.examined>remaining)break;
  remaining-=page.examined;
  if(contains(page.rows))return {query:destination,tokens:history,bucket:null};
  if(!page.next)break;
  if(page.next.viewVersion!==version)throw Error('view-changed');
  history.push(page.next);
 }
 // 未定位到行时仍可打开已校验的详情，不把中途游标当作目标页。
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
