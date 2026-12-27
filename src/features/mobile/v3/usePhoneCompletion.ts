import {useEffect,useRef,useState} from 'react';
import {nextCounter,type Cursor,type EntityId,type TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {taskEditFingerprint} from '../../tasks/v3/task-intents.ts';

type Receipt={id:EntityId;expected:string};
type Notice={message:string;receipt?:Receipt};

// Undo is a normal, version-checked reopen. A newer edit invalidates this
// receipt even if another client happened to predict the same revision.
function completed(task:TaskRow):Receipt{
 const expected=taskEditFingerprint({...task,status:'completed',revision:nextCounter(task.revision,'revision')});
 return {id:task.id,expected};
}

export function usePhoneCompletion(app:V3Application,refresh:()=>void,advance:(id:EntityId)=>void){
 const writing=useRef(false);
 const [busy,setBusy]=useState(false),[issue,setIssue]=useState('');
 const [notice,setNotice]=useState<Notice>(),[paused,pause]=useState(false);
 const clear=()=>{setIssue('');setNotice(undefined);pause(false)};
 const say=(message:string,receipt?:Receipt)=>{pause(false);setNotice({message,receipt})};
 useEffect(()=>{
  if(!notice||paused||busy)return;
  const timer=window.setTimeout(()=>setNotice(undefined),notice.receipt?7000:2600);
  return ()=>clearTimeout(timer);
 },[notice,paused,busy]);
 const run=async(work:()=>Promise<void>)=>{
  if(writing.current)return;
  writing.current=true;setBusy(true);setIssue('');
  try{await work()}
  catch{setIssue('无法确认任务状态。请核对最新内容后重试。');refresh()}
  finally{writing.current=false;setBusy(false)}
 };
 const toggle=(task:TaskRow,version:Cursor)=>run(async()=>{
  clear();
  if(task.occurrence?.mode==='completion'){
   if(task.status==='pending')advance(task.id);
   return;
  }
  const done=task.status==='completed';
  const receipt=done?undefined:completed(task);
  await app.executeFromView({type:done?'task.reopen':'task.complete',id:task.id,baseRevision:task.revision},version);
  say(done?'已重新打开任务':'已完成任务',receipt);
 });
 const undo=()=>run(async()=>{
  const receipt=notice?.receipt;
  if(!receipt)return;
  const latest=await app.taskDetail(receipt.id);
  if(!latest||taskEditFingerprint(latest.task)!==receipt.expected){
   clear();setIssue('任务已有其他修改，无法撤销完成。可在已完成列表中核对。');refresh();return;
  }
  await app.executeFromView({type:'task.reopen',id:receipt.id,baseRevision:latest.task.revision},latest.viewVersion);
  say('已撤销完成');
 });
 return {busy,notice,pause,clear,say,issue,setIssue,toggle,undo};
}
