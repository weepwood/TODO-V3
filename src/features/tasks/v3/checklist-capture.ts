import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {newEntityId} from './task-intents.ts';

type Writer=Pick<V3Application,'prepareChecklistAppend'|'executeFromView'|'find'>;

// Each editor owns exactly one unresolved append. Reconcile by the generated
// ID, never by scanning the visible page for text that may occur many times.
export function checklistCapture(app:Writer,taskId:EntityId,allocate:()=>EntityId=newEntityId){
 let pending:{id:EntityId;text:string}|null=null;
 const reconcile=async()=>{
  const sent=pending;
  if(!sent)return null;
  const row=await app.find(sent.id);
  if(!row){pending=null;return null}
  if(row.id!==sent.id||row.kind!=='checklist'||row.taskId!==taskId||row.text!==sent.text){
   pending=null;throw Error('检查项已变化，请核对当前清单。');
  }
  pending=null;
  return sent.text;
 };
 const append=async(text:string,version:Cursor)=>{
  if(pending&&await reconcile()===text)return;
  const id=allocate();
  const command=await app.prepareChecklistAppend(taskId,id,text,version);
  try{await app.executeFromView(command,version)}
  catch(error){
   if(error instanceof Error&&['view-changed','batch participant locked'].includes(error.message))throw error;
   pending={id,text};
   if(await reconcile()!==text)throw error;
  }
 };
 return {append,reconcile};
}
