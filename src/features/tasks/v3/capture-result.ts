import {canonical,type Cursor,type EntityId,type Priority} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {makeCaptureRequest,type captureIntent} from './task-defaults.ts';

type CapturePort=Pick<V3Application,'capture'|'captureStatus'>;
type Draft={title:string;listId:EntityId;literal:boolean;tagId?:EntityId;priority?:Priority;today?:boolean;date?:string};
type Pending={app:CapturePort;key:string;request:ReturnType<typeof makeCaptureRequest>};
export type CaptureIssue={kind:'unknown'|'conflict'|'mismatch';pending:Pending;message:string;detail?:string};
export type CaptureSubmission=ReturnType<typeof captureIntent>|CaptureIssue;
type CaptureResult={kind:'saved';id:EntityId}|{kind:'retryable';reason:'view-changed'|'section-not-found';message:string}|CaptureIssue;

// Compare only the user's input. Recomputing the intent on retry could move a
// relative date or allocate a second reminder after defaults have changed.
export async function submitCaptureRequest(app:CapturePort,draft:Draft,source:CaptureSubmission,version?:Cursor):Promise<CaptureResult>{
 const {title,listId,literal,tagId,priority,today,date}=draft;
 const key=JSON.stringify([title,listId,literal,tagId,priority,today,date]);
 const retry='pending' in source;
 const pending=retry?source.pending:{app,key,request:makeCaptureRequest(source)};
 const {id,command,operationId}=pending.request;
 const mismatch:CaptureIssue={kind:'mismatch',pending,message:'录入内容或清单已变化，请返回原录入内容重试'};
 if(pending.app!==app||pending.key!==key)return mismatch;
 if(retry&&source.kind==='conflict')return source;
 const unknown=(error?:unknown):CaptureIssue=>({
  kind:'unknown',pending,message:'还没有确认添加结果。请重试，同一笔请求只会添加一次。',
  detail:error instanceof Error?error.message:error===undefined?undefined:String(error)
 });
 const saved={kind:'saved' as const,id};
 let failure:CaptureIssue|undefined;
 try{
  const operation=await app.capture(command,operationId,version);
  if(operation.operationId!==operationId||canonical(operation.command)!==canonical(command))return mismatch;
  if(!retry)return saved;
 }catch(error){
  if(error instanceof Error&&error.message==='operation identity already used')return mismatch;
  if(!retry&&error instanceof Error){
   if(error.message==='view-changed')return {kind:'retryable',reason:error.message,message:'本机内容已变化，请核对清单后重新添加。'};
   // A rejected initial task (with or without a reminder) staged nothing.
   // An earlier attempt with a lost acknowledgement still needs its identity.
   const task=command.type==='transaction.apply'?command.commands[0]:command;
   if(error.message==='section-not-found'&&task.type==='task.create'&&task.initial?.sectionId){
    return {kind:'retryable',reason:error.message,message:'默认分组已失效，请在桌面设置的「任务默认属性」中重新选择分组后再添加。'};
   }
  }
  if(!retry)return unknown(error);
  failure=unknown(error);
 }
 // A replay can return the original operation even after sync rejected it.
 // Missing evidence or a failed read must never clear the retained draft.
 try{
  const status=await app.captureStatus(operationId);
  if(status?.receipt&&status.receipt.operationId!==operationId)return mismatch;
  if(status?.phase==='conflict')return {kind:'conflict',pending,message:'本次请求存在冲突，请在冲突记录中处理'};
  if(failure)return failure;
  return status&&['queued','awaiting-confirmation','confirmed'].includes(status.phase)?saved:unknown();
 }catch(error){return unknown(error)}
}
