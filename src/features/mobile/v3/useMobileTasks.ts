import {useEffect,useRef,useState} from 'react';
import type {EntityId} from '../../../core/v3/contracts.ts';
import type {BrowseQuery} from '../../../core/v3/task-query.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import {dayKey} from '../../../core/civil-date.ts';

export type Workspace=Awaited<ReturnType<V3Application['taskWorkspace']>>;
export type TaskSlice=Workspace&{page:Extract<NonNullable<Workspace['page']>,{status:'ok'}>};

function validSlice(data:Workspace):data is TaskSlice{return data.page?.status==='ok'}

// Publish whole pages from a single version. Earlier pages remain readable
// when loading more fails. A changed query cannot borrow rows or a cursor.
export function useMobileTasks(app:V3Application,query:BrowseQuery,catalogAfter?:EntityId){
 const [epoch,invalidate]=useState(0),[retry,repeat]=useState(0);
 const [published,publish]=useState<{query:BrowseQuery;epoch:number;catalogAfter?:EntityId;pages:TaskSlice[]}>();
 const [request,setRequest]=useState<{query:BrowseQuery;epoch:number;token:TaskPageToken}>();
 const [failure,setFailure]=useState(''),[loading,setLoading]=useState(true);
 const active=useRef<AbortController|null>(null);
 const matching=published?.query===query&&published.catalogAfter===catalogAfter;
 const current=matching&&published.epoch===epoch;
 const pages=matching?published.pages:[];
 const token=request?.query===query&&request.epoch===epoch?request.token:null;

 useEffect(()=>app.subscribe(kind=>{
  if(kind==='indexes')return;
  active.current?.abort();
  invalidate(n=>n+1);
 }),[app]);

 useEffect(()=>{
  const reader=new AbortController();
  active.current=reader;
  setLoading(true);setFailure('');
  app.taskWorkspace(query,50,token,catalogAfter,undefined,undefined,reader.signal).then(data=>{
   if(reader.signal.aborted)return;
   if(!validSlice(data)||token&&data.viewVersion!==token.viewVersion){
    if(!token)throw Error('missing page');
    invalidate(n=>n+1);
    return;
   }
   publish(prev=>{
    const append=token&&prev?.query===query&&prev.epoch===epoch&&prev.pages[0].viewVersion===data.viewVersion;
    return {query,epoch,catalogAfter,pages:append?[...prev.pages,data]:[data]};
   });
  }).catch(()=>{
   if(!reader.signal.aborted)setFailure(token?'下一页读取失败，前面的任务已保留。':'任务读取失败，请重试。');
  }).finally(()=>{if(!reader.signal.aborted)setLoading(false)});
  return ()=>reader.abort();
 },[app,query,catalogAfter,epoch,retry,token]);

 const next=pages.at(-1)?.page.next;
 return {pages,data:pages[0] as TaskSlice|undefined,loading:loading||!current&&!failure,
  failure,retry:()=>repeat(n=>n+1),more:next&&current?()=>setRequest({query,epoch,token:next}):undefined,
  refresh:()=>invalidate(n=>n+1)};
}

// A phone may stay suspended past midnight or resume in another time zone.
export function useCivilClock(){
 const read=()=>({today:dayKey(),zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
 const [clock,setClock]=useState(read);
 useEffect(()=>{
  let timer:number;
  const check=()=>{
   const next=read();
   setClock(prev=>prev.today===next.today&&prev.zone===next.zone?prev:next);
   const now=new Date();
   clearTimeout(timer);
   timer=window.setTimeout(check,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()-now.getTime()+100);
  };
  check();window.addEventListener('pageshow',check);document.addEventListener('visibilitychange',check);
  return ()=>{clearTimeout(timer);window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check)};
 },[]);
 return clock;
}
