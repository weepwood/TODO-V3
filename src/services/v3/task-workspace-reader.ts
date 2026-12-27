import type {CatalogRow,Cursor,EntityId,ListRow,SmartListRow,TaskRow} from '../../core/v3/contracts.ts';
import type {TaskPageQuery} from '../../core/v3/task-query.ts';
import {preferredList} from '../../core/v3/list-selection.ts';
import type {RecordTransaction} from './record-store.ts';
import type {createChecklistReader} from './checklist-reader.ts';
import type {createEntityReader} from './entity-reader.ts';
import type {createWorkspaceContext,WorkspaceMeta} from './workspace-context.ts';
import {pageRequest,type TaskPageToken} from './task-page-request.ts';
import {withReadSignal,type WorkspaceRead} from './workspace-read.ts';

type Page={status:'ok';viewVersion:Cursor;cursor:Cursor;rows:TaskRow[];examined:number;next:TaskPageToken|null}|
 {status:'restart';viewVersion:Cursor};
type Context=ReturnType<typeof createWorkspaceContext>;
type Ports=Pick<ReturnType<typeof createEntityReader>,'queryIndex'|'readView'>&Pick<Context,'listWindow'|'workspaceSummary'>&{
 read:WorkspaceRead;
 meta:(t:RecordTransaction)=>Promise<WorkspaceMeta>;
 readTaskPage:(t:RecordTransaction,query:TaskPageQuery,limit:number,token:TaskPageToken|null,snapshot:WorkspaceMeta,smart?:SmartListRow|null)=>Promise<Page>;
 dependencyBlockers:(t:RecordTransaction,task:TaskRow,states:Map<EntityId,boolean>)=>Promise<EntityId[]>;
 checklistReader:Pick<ReturnType<typeof createChecklistReader>,'summaries'>;
};

export function createTaskWorkspaceReader(ports:Ports){
 const {read,meta,queryIndex,readView,readTaskPage,listWindow,workspaceSummary,dependencyBlockers,checklistReader}=ports;

 // Every visible task gets its list name, authoritative dependency state
 // and checklist progress from the transaction that returned the page.
 async function rowFacts(t:RecordTransaction,rows:TaskRow[],lists:ListRow[],selected?:ListRow|null){
  const names=new Map(lists.map(list=>[list.id,list]));
  const rowBlocked:Record<string,boolean>={},states=new Map(rows.map(row=>[row.id,row.status==='completed']));
  for(const task of rows){
   if(!names.has(task.listId)){
    const list=selected?.id===task.listId?selected:await readView(t,task.listId);
    if(list.kind!=='list')throw Error('invalid row list');
    names.set(list.id,list);
   }
   if(task.status==='pending')rowBlocked[task.id]=(await dependencyBlockers(t,task,states)).length>0;
  }
  return {rowLists:[...names.values()],rowBlocked,rowChecklist:await checklistReader.summaries(t,rows)};
 }

 // The feed has no sidebar. Its first page supplies the list picker.
 // A continuation reuses that window only while the view version matches.
 const taskFeed=pageRequest((query:TaskPageQuery,limit:number=50,token:TaskPageToken|null=null,catalogAfter?:EntityId,signal?:AbortSignal)=>
  withReadSignal(read,signal)(async t=>{
   const m=await meta(t),page=await readTaskPage(t,query,limit,token,m);
   const window=token?{lists:[] as ListRow[],nextList:null}:await listWindow(t,catalogAfter);
   const facts=await rowFacts(t,page.status==='ok'?page.rows:[],window.lists);
   // A filter remains visible even on an empty result. Resolve just those
   // names against this snapshot instead of opening the entire directory.
   const filter=!token&&query.kind==='browse'?query:null;
   const filterList=filter?.listId?facts.rowLists.find(r=>r.id===filter.listId)??await readView(t,filter.listId):null;
   const filterTag=filter?.tagId?await readView(t,filter.tagId):null;
   if(filterList&&filterList.kind!=='list')throw Error('invalid filter list');
   if(filterTag&&filterTag.kind!=='tag')throw Error('invalid filter tag');
   return {...await workspaceSummary(t,m),...window,...facts,query,page,filterList,filterTag};
  })
 );

 const taskWorkspace=pageRequest((query:TaskPageQuery|null,limit:number=50,token:TaskPageToken|null=null,catalogAfter?:EntityId,
  folderAfter?:EntityId,tagAfter?:EntityId,signal?:AbortSignal,archived?:readonly string[])=>withReadSignal(read,signal)(async t=>{
  const m=await meta(t);
  const {lists,nextList}=await listWindow(t,catalogAfter);
  const folderPage=await queryIndex(t,'view-kind:folder:',101,folderAfter);
  const tagPage=await queryIndex(t,'view-kind:tag:',101,tagAfter);
  const folders=new Map(folderPage.slice(0,100).map(r=>[r.id,r]));
  for(const id of new Set(lists.flatMap(l=>l.folderId?[l.folderId]:[]))){
   if(folders.has(id))continue;
   const row=await readView(t,id);
   if(row.kind!=='folder')throw Error('invalid list folder');
   folders.set(id,row);
  }
  const tags=tagPage.slice(0,100);
  const smartPage=await queryIndex(t,'view-kind:smart-list:',51);
  const sidebarSmart=smartPage.slice(0,50).map(r=>{
   if(r.kind!=='smart-list')throw Error('invalid smart list index');
   return r;
  });
  const initial=query===null?preferredList(lists,archived):undefined;
  const selected=query??(initial?{kind:'list' as const,listId:initial.id}:null);
  let selectedList:ListRow|null=null,selectedSmart:SmartListRow|null=null;
  if(selected?.kind==='list'){
   const row=lists.find(l=>l.id===selected.listId)??await readView(t,selected.listId);
   if(row.kind!=='list')throw Error('invalid selected list');
   selectedList=row;
  }
  if(selected?.kind==='smart'){
   const row=sidebarSmart.find(r=>r.id===selected.id)??await readView(t,selected.id);
   if(row.kind!=='smart-list')throw Error('invalid selected smart list');
   selectedSmart=row;
  }
  if(!selected&&token)throw Error('missing task query');
  const page=selected?await readTaskPage(t,selected,limit,token,m,selectedSmart):null;
  const rowTags=new Map<EntityId,CatalogRow>(tags.filter((r):r is CatalogRow=>r.kind==='tag').map(r=>[r.id,r]));
  const rowSections=new Map<EntityId,CatalogRow>();
  const rows=page?.status==='ok'?page.rows:[];
  for(const row of rows){
   if(row.sectionId){
    const section=rowSections.get(row.sectionId)??await readView(t,row.sectionId);
    if(section.kind!=='section'||section.listId!==row.listId)throw Error('invalid row section');
    rowSections.set(section.id,section);
   }
   for(const id of row.tagIds)if(!rowTags.has(id)){
    const tag=await readView(t,id);
    if(tag.kind!=='tag')throw Error('invalid row tag');
    rowTags.set(id,tag);
   }
  }
  const facts=await rowFacts(t,rows,lists,selectedList);
  return {...await workspaceSummary(t,m),...facts,rowSections:[...rowSections.values()],rowTags:[...rowTags.values()],
   sidebarSmart,sidebarSmartMore:smartPage.length>50,lists,nextList,folders:[...folders.values()],tags,
   nextFolder:folderPage.length>100?folderPage[99].id:null,nextTag:tagPage.length>100?tags.at(-1)!.id:null,
   query:selected,selectedList,selectedSmart,page};
 }));
 return {taskFeed,taskWorkspace};
}
