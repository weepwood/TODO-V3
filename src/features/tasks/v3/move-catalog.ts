import type {CatalogRow,Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

type Source=Pick<V3Application,'listCatalog'|'catalogVersion'>;
type Directory={list:ListRow;folder:CatalogRow&{kind:'folder'};tag:CatalogRow&{kind:'tag'};section:CatalogRow&{kind:'section'}};

async function readRows<K extends keyof Directory>(app:Source,kind:K,signal?:AbortSignal){
 const result:Directory[K][]=[];
 let after:EntityId|undefined;
 for(let n=0;n<100;n++){
  signal?.throwIfAborted();
  const rows=await app.listCatalog(kind,101,after,signal);
  signal?.throwIfAborted();
  for(const row of rows.slice(0,100)){
   if(row.kind!==kind)throw Error('目录类型不一致');
   result.push(row as Directory[K]);
  }
  if(rows.length<=100)return result;
  after=rows[99].id;
 }
 throw Error('目录超过读取预算');
}

async function verify(app:Source,version:Cursor,signal?:AbortSignal){
 signal?.throwIfAborted();
 const actual=await app.catalogVersion();
 signal?.throwIfAborted();
 if(actual!==version)throw Error('view-changed');
}

export async function readCaptureLists(app:Source,version:Cursor,signal?:AbortSignal){
 const lists=await readRows(app,'list',signal);
 await verify(app,version,signal);
 return lists;
}

export async function readTaskTags(app:Source,version:Cursor,signal?:AbortSignal){
 const tags=await readRows(app,'tag',signal);
 await verify(app,version,signal);
 return tags;
}

export async function readMoveFolders(app:Source,version:Cursor,signal?:AbortSignal){
 const folders=await readRows(app,'folder',signal);
 await verify(app,version,signal);
 return folders;
}

export async function readSearchCatalog(app:Source,version:Cursor,signal?:AbortSignal){
 const lists=await readRows(app,'list',signal),tags=await readRows(app,'tag',signal);
 await verify(app,version,signal);
 return {lists,tags};
}

export async function readMoveCatalog(app:Source,version:Cursor,signal?:AbortSignal){
 const lists=await readRows(app,'list',signal),sections=await readRows(app,'section',signal);
 await verify(app,version,signal);
 return {lists,sections};
}

export async function readListSections(app:Source,listId:EntityId,version:Cursor,signal?:AbortSignal){
 const sections=await readRows(app,'section',signal);
 await verify(app,version,signal);
 return sections.filter(row=>row.listId===listId);
}
