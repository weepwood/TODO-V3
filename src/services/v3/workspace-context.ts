import type {Cursor,EntityId,EntityRow,ListRow} from '../../core/v3/contracts.ts';
import {firstPending} from './outbox-replay.ts';
import type {RecordTransaction} from './record-store.ts';
import type {Scope} from './transport.ts';
import {withReadSignal,type WorkspaceRead} from './workspace-read.ts';

export type WorkspaceMeta={viewVersion:Cursor;cursor:Cursor;pendingCount:number};
type Ports={
 read:WorkspaceRead;identity:Scope;meta:(t:RecordTransaction)=>Promise<WorkspaceMeta>;
 queryIndex:(t:RecordTransaction,prefix:string,limit:number,after?:EntityId)=>Promise<EntityRow[]>;
};

// Status and the list window have the same version and integrity checks
// whether they accompany task rows or a screen that does not use them.
export function createWorkspaceContext({read,meta,identity,queryIndex}:Ports){
 async function listWindow(t:RecordTransaction,after?:EntityId){
  const catalog=await queryIndex(t,'view-kind:list:',101,after);
  const lists=catalog.slice(0,100).map(r=>{
   if(r.kind!=='list')throw Error('invalid list catalog');
   return r;
  });
  return {lists,nextList:catalog.length>100?lists[99].id:null};
 }

 async function workspaceSummary(t:RecordTransaction,m:WorkspaceMeta){
  const first=await firstPending(t,identity,m);
  const rejection=first?.receipt&&first.receipt.status!=='accepted'?
   {operationId:first.operation.operationId,reason:first.receipt.reason}:null;
  return {viewVersion:m.viewVersion,cursor:m.cursor,pendingCount:m.pendingCount,rejection};
 }

 const workspaceContext=(mode:'summary'|'catalog',after?:EntityId,signal?:AbortSignal)=>withReadSignal(read,signal)(async t=>{
  if(mode!=='summary'&&mode!=='catalog'||mode==='summary'&&after!==undefined)throw Error('invalid workspace context');
  const m=await meta(t);
  const catalog=mode==='catalog'?await listWindow(t,after):{lists:[] as ListRow[],nextList:null};
  return {...catalog,...await workspaceSummary(t,m)};
 });
 return {listWindow,workspaceSummary,workspaceContext};
}
