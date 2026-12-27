import {useEffect,useMemo,useState} from 'react';
import type {Cursor,EntityId,FocusRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

export type FocusStatus=Awaited<ReturnType<V3Application['focusStatus']>>;
export function usePhoneFocus(app:V3Application,version:Cursor|undefined,taskId:EntityId|null){
 const [retry,repeat]=useState(0);
 const request=useMemo(()=>({app,version,taskId,retry}),[app,version,taskId,retry]);
 const [last,show]=useState<{request:typeof request;status:FocusStatus}>();
 const [failed,fail]=useState<typeof request>();
 useEffect(()=>{
  if(version===undefined)return;
  const reader=new AbortController();
  app.focusStatus(version,taskId,reader.signal).then(status=>{
   if(reader.signal.aborted)return;
   if(status.viewVersion!==version){fail(request);return}
   show({request,status});
  }).catch(()=>{if(!reader.signal.aborted)fail(request)});
  return ()=>reader.abort();
 },[request,app,version,taskId]);
 const status=last?.request.app===app&&last.request.taskId===taskId?last.status:undefined;
 return {status,failed:failed===request,ready:last?.request===request,retry:()=>repeat(n=>n+1)};
}

// Only the live display ticks. Resuming a suspended tab recomputes elapsed
// time from the persisted clock rather than adding missed interval ticks.
export function usePhoneTime(timer:FocusRow){
 const [now,tick]=useState(Date.now);
 useEffect(()=>{
  let id:number|undefined;
  const update=()=>{
   clearTimeout(id);
   if(document.visibilityState!=='visible')return;
   tick(Date.now());
   if(!timer.clock?.pausedAt)id=window.setTimeout(update,1000);
  };
  update();
  document.addEventListener('visibilitychange',update);window.addEventListener('pageshow',update);
  return ()=>{clearTimeout(id);document.removeEventListener('visibilitychange',update);window.removeEventListener('pageshow',update)};
 },[timer]);
 return now;
}
