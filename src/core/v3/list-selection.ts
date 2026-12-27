import type {ListRow} from './contracts.ts';

export function isInbox(list:Pick<ListRow,'name'>){
 const name=list.name.trim().toLowerCase();
 return name==='inbox'||name==='收集箱';
}

// Keep the caller's catalog order. A new list ID can sort before the inbox,
// and an archived list is never an implicit destination for new tasks.
export function preferredList(lists:readonly ListRow[],archived:readonly string[]=[]){
 const unavailable=new Set(archived);
 let fallback:ListRow|undefined;
 for(const list of lists){
  if(unavailable.has(list.id))continue;
  if(isInbox(list))return list;
  fallback??=list;
 }
 return fallback;
}
