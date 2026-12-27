import {canonical,type EntityId} from '../../../core/v3/contracts.ts';
import type {TaskPageQuery,TaskPageToken} from '../../../services/v3/repository.ts';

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
