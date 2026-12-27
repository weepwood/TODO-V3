import {useEffect,useState} from 'react';
import type {Command,Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';

export type OrganizationProps={app:V3Application;id:EntityId;guard:LeaveGuard;back:()=>void;saved:()=>void};
type Source<T>={version:Cursor;task:TaskRow;catalog:T};
type Catalog<T>=(app:V3Application,version:Cursor,signal:AbortSignal)=>Promise<T>;
type Action='移动'|'修改标签';

// Read the task and its choices at one version. Only an explicit reload
// can rebase a pending selection on another version of the task.
export function usePhoneOrganization<T>(props:OrganizationProps,readCatalog:Catalog<T>,action:Action){
 const {app,id,guard,saved}=props;
 const label=action==='移动'?'清单':'标签';
 const changed='任务或'+label+'已变化，请重新读取后核对目标。';
 const [source,load]=useState<Source<T>>();
 const [attempt,retry]=useState(0),[issue,warn]=useState(''),[busy,lock]=useState(false);
 useEffect(()=>{
  const controller=new AbortController(),{signal}=controller;
  const read=async()=>{
   const version=await app.catalogVersion();
   if(signal.aborted)return;
   const task=await app.find(id);
   if(signal.aborted)return;
   if(task?.kind!=='task'||task.id!==id||task.status!=='pending'){
    warn('任务已完成或移除，无法'+action+'。');return;
   }
   const catalog=await readCatalog(app,version,signal);
   if(!signal.aborted)load({task,version,catalog});
  };
  read().catch(error=>{
   if(!signal.aborted)warn(error instanceof Error&&error.message==='view-changed'?changed:'读取任务或'+label+'失败，请重试。');
  });
  return ()=>controller.abort();
 },[app,id,attempt,action,label,readCatalog,changed]);
 const reload=()=>{warn('');load(undefined);retry(n=>n+1)};
 const save=async(command:Command|null,confirmed:(row:TaskRow)=>boolean)=>{
  if(!source||!command||issue||guard.current.busy)return;
  guard.current.busy=true;lock(true);
  try{
   try{await app.executeFromView(command,source.version)}
   catch(error){
    if(error instanceof Error&&error.message==='batch participant locked'){
     warn('任务参与了待确认的批量操作，暂时不能'+action+'。');return;
    }
    if(error instanceof Error&&error.message==='view-changed'){warn(changed);return}
    // A lost acknowledgement must never trigger a second write.
    const current=await app.find(id);
    if(current?.kind!=='task'||current.id!==id||current.status==='deleted'||!confirmed(current)){
     warn('尚未确认'+action+'结果，请重新读取后核对。');return;
    }
   }
   guard.current.dirty=false;saved();
  }catch{warn('未能核对保存结果，请重新读取任务。')}
  finally{guard.current.busy=false;lock(false)}
 };
 return {source,issue,busy,reload,save};
}
