import {canonical,counter,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow,TaskRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {taskSearchHit,taskSummaryHit,catalogSearchHit,commandTokens,searchRank,validateSearchScope,validateSearchText,SEARCH_LIMIT} from '../../core/v3/command-search.ts';
import type {SearchHit,SearchResult,SearchScope} from '../../core/v3/command-search.ts';
import {BROWSE_BUDGET} from '../../core/v3/task-query.ts';
import type {RecordTransaction} from './record-store.ts';
import {get,key} from './record-json.ts';
import {lifecycleIndex,viewIndex} from './view-projection.ts';
import {statisticsReady,statisticsPrefix,readStatisticsTask} from './statistics-index.ts';
import {SearchAdaptive} from './search-adaptive.ts';
import {searchPrefix,searchReady,readSearchDocument,querySignature,searchSignature,combineSignature,signatureIncludes} from './search-prefilter.ts';
import type {Signature} from './search-prefilter.ts';

type Read=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>Promise<T>;
type Meta=(t:RecordTransaction)=>Promise<{viewVersion:Cursor}>;
type Labels=(id:EntityId,kind:'list'|'tag')=>Promise<string>;
type Entries=Awaited<ReturnType<RecordTransaction['scan']>>;
const active='view-active:',facts=statisticsPrefix+'task:',batch=100;
const catalogs=['view-kind:list:','view-kind:tag:','view-kind:smart-list:'];
function prefixes(scope:SearchScope){
 switch(scope){
  case 'command':return [];
  case 'task':return [active];
  case 'list':return catalogs;
  case 'all':return [...catalogs,active];
 }
}

// The lifecycle index determines membership, order, and the continuation.
// A missing or stale optional fact falls back to the original entity reads
// for this page. Never advance a cursor using a second index.
async function blankHits(t:RecordTransaction,entries:Entries,after:string|undefined,labels:Labels,signal?:AbortSignal){
 if(!entries.length||await t.get(statisticsReady)!=='1')return null;
 signal?.throwIfAborted();
 const anchor=after===undefined?undefined:facts+after.slice(active.length);
 const compact=await t.scan(facts,entries.length,anchor);
 signal?.throwIfAborted();
 if(compact.length!==entries.length)return null;
 const rows=[];
 for(let i=0;i<entries.length;i++){
  signal?.throwIfAborted();
  const [k,raw]=entries[i],[factKey,body]=compact[i];
  if(factKey!==facts+k.slice(active.length))return null;
  const id=uuid(JSON.parse(raw),'entity');
  let row;
  try{row=readStatisticsTask(factKey,body)}catch{return null}
  if(row.id!==id)throw Error('invalid palette index');
  rows.push(row);
 }
 const hits:SearchHit[]=[];
 for(const row of rows){
  signal?.throwIfAborted();
  const hit=taskSummaryHit(row,await labels(row.listId,'list'));
  if(hit)hits.push(hit);
 }
 return hits;
}

// Each workspace owns its bounded hints. Label caches never cross a read
// transaction, and every palette page is fenced to one visible version.
export function createWorkspaceSearch(space:WorkspaceId,read:Read,meta:Meta){
 // Small, disposable query hints. Keyed by view version and exact query.
 const searchHints=new Map<string,SearchAdaptive>();
 function searchHint(version:Cursor,text:string){
  const k=canonical([version,text]);let h=searchHints.get(k);
  if(h){searchHints.delete(k);searchHints.set(k,h);return h}
  h=new SearchAdaptive();if(searchHints.size>=16)searchHints.delete(searchHints.keys().next().value!);searchHints.set(k,h);return h;
 }

 function searchLabels(t:RecordTransaction){
  const cache=new Map<string,string>();
  return async(id:EntityId,kind:'list'|'tag')=>{
   const labelKey=kind+':'+id;if(cache.has(labelKey))return cache.get(labelKey)!;
   const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
   if(row.id!==id||row.kind!==kind)throw Error('invalid search label');
   if(cache.size<4096)cache.set(labelKey,row.name);
   return row.name;
  };
 }
 async function searchTask(row:TaskRow,tokens:readonly string[],labels:Labels){
  return taskSearchHit(row,await labels(row.listId,'list'),tokens.length?await Promise.all(row.tagIds.map(id=>labels(id,'tag'))):[],tokens);
 }
 // Preserve lifecycle ordering and the last-examined anchor. The signature
 // only skips impossible candidates; the original scorer remains authority.
 async function searchCandidates(t:RecordTransaction,after:string|undefined,limit:number,signature:Signature,bypass=false){
  const indexed=!bypass&&signature.some(Boolean)&&await t.get(searchReady)==='1';
  const prefix=indexed?searchPrefix:active;
  const physicalAfter=after===undefined?undefined:indexed?searchPrefix+after.slice(active.length):after;
  return {indexed,keys:await t.scan(prefix,limit,physicalAfter)};
 }
 function candidateFilter(labels:ReturnType<typeof searchLabels>,signature:Signature){
  const cache=new Map<string,Signature>();
  async function bits(id:EntityId,kind:'list'|'tag'){
   const k=kind+':'+id,hit=cache.get(k);if(hit)return hit;
   const value=searchSignature(await labels(id,kind));if(cache.size<4096)cache.set(k,value);return value;
  }
  return async(k:string,raw:string,indexed:boolean)=>{
   if(!indexed)return {id:uuid(JSON.parse(raw),'entity'),lifecycle:k,possible:true};
   const suffix=k.slice(searchPrefix.length),parts=suffix.split(':');
   if(parts.length!==3||!(/^[0-9a-f]{16}$/).test(parts[1]))throw Error('invalid search key');
   const listId=uuid(parts[0],'entity'),id=uuid(parts[2],'entity'),doc=readSearchDocument(raw);
   let b=doc.bits;
   if(!signatureIncludes(b,signature)){
    b=combineSignature(b,await bits(listId,'list'));
    for(const tag of doc.tagIds){if(signatureIncludes(b,signature))break;b=combineSignature(b,await bits(tag,'tag'))}
   }
   return {id,lifecycle:active+suffix,possible:signatureIncludes(b,signature)};
  };
 }

 async function searchPage(t:RecordTransaction,text:string,version:Cursor,limit:number,previous?:EntityId){
  const tokens=commandTokens(text),labels=searchLabels(t);
  let after:string|undefined;
  if(previous){
   const row=await get<EntityRow>(t,key('view:',previous));
   if(!row)throw Error('invalid search anchor');
   validateRow(row,space);
   after=lifecycleIndex(row)??undefined;
   if(row.id!==previous||!after?.startsWith(active))throw Error('invalid search anchor');
  }
  const hint=searchHint(version,text),signature=querySignature(tokens);
  const {indexed,keys}=await searchCandidates(t,after,BROWSE_BUDGET+1,signature,hint.bypass);
  const filter=candidateFilter(labels,signature),rows:TaskRow[]=[];
  let examined=0,anchor:EntityId|null=null;
  for(const [k,raw] of keys.slice(0,BROWSE_BUDGET)){
   const {id,lifecycle,possible}=await filter(k,raw,indexed);
   examined++;anchor=id;
   if(!possible)continue;
   const row=await get<EntityRow>(t,key('view:',id));
   validateRow(row,space);
   if(row.kind!=='task'||row.id!==id||lifecycleIndex(row)!==lifecycle)throw Error('invalid search index');
   if(await searchTask(row,tokens,labels))rows.push(row);
   if(rows.length>=limit)break;
  }
  hint.observe(indexed,examined,rows.length);
  return {rows,examined,nextAnchor:examined<keys.length?anchor:null};
 }

 // Complete ranked palette search with bounded memory (top 60 only).
 // Cancellation is checked between reads and within each page. No partial
 // results are returned if the view changes or the request is cancelled.
 async function searchCommands(text:string,scope:SearchScope,recent:readonly string[],expectedVersion:Cursor,signal?:AbortSignal):Promise<SearchResult>{
  validateSearchText(text);validateSearchScope(scope);counter(expectedVersion,'cursor');
  if(!Array.isArray(recent)||recent.length>12||recent.some(id=>typeof id!=='string'||id.length>256)||new Set(recent).size!==recent.length)throw Error('invalid search recency');
  const tokens=commandTokens(text),signature=querySignature(tokens),hint=new SearchAdaptive();
  const compare=searchRank([...recent]),hits:SearchHit[]=[];
  let matched=0,examined=0;
  const verify=async(t:RecordTransaction)=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   signal?.throwIfAborted();
  };
  for(const prefix of prefixes(scope)){
   let after:string|undefined;
   for(;;){
    signal?.throwIfAborted();
    const page=await read(async t=>{
     await verify(t);
     const tasks=prefix===active;
     const {indexed,keys}=tasks?await searchCandidates(t,after,batch+1,signature,hint.bypass):{indexed:false,keys:await t.scan(prefix,batch+1,after)};
     signal?.throwIfAborted();
     const entries=keys.slice(0,batch),labels=searchLabels(t);
     const compact=tasks&&!tokens.length?await blankHits(t,entries,after,labels,signal):null;
     const found:SearchHit[]=compact??[];
     if(!compact){
      const filter=candidateFilter(labels,signature);
      for(const [k,raw] of entries){
       signal?.throwIfAborted();
       const candidate=await filter(k,raw,indexed);
       if(!candidate.possible)continue;
       signal?.throwIfAborted();
       const row=await get<EntityRow>(t,key('view:',candidate.id));
       signal?.throwIfAborted();
       validateRow(row,space);
       if(row.id!==candidate.id||(tasks?lifecycleIndex(row):viewIndex(row))!==candidate.lifecycle)throw Error('invalid palette index');
       const hit=row.kind==='task'?await searchTask(row,tokens,labels):catalogSearchHit(row,tokens);
       if(hit)found.push(hit);
      }
     }
     if(tasks)hint.observe(indexed,entries.length,found.length);
     const last=keys.length>batch?keys[batch-1][0]:undefined;
     return {found,examined:entries.length,next:last&&indexed?active+last.slice(searchPrefix.length):last};
    });
    examined+=page.examined;matched+=page.found.length;
    hits.push(...page.found);hits.sort(compare);hits.splice(SEARCH_LIMIT);
    if(!page.next)break;
    after=page.next;
   }
  }
  signal?.throwIfAborted();
  await read(verify);
  signal?.throwIfAborted();
  return {viewVersion:expectedVersion,hits,matched,examined};
 }

 async function resolveSearchHit(id:EntityId,expectedVersion:Cursor,signal?:AbortSignal){
  uuid(id,'entity');counter(expectedVersion,'cursor');signal?.throwIfAborted();
  return read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   signal?.throwIfAborted();
   const row=await get<EntityRow>(t,key('view:',id));
   signal?.throwIfAborted();
   if(!row)return null;
   validateRow(row,space);
   if(row.id!==id)throw Error('invalid search target');
   if(row.kind==='task'&&row.status!=='deleted'||row.kind==='list'||row.kind==='tag'||row.kind==='smart-list'&&!row.archived)return row;
   return null;
  });
 }
 return {searchPage,searchCommands,resolveSearchHit};
}
