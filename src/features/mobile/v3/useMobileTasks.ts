import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {EntityId} from '../../../core/v3/contracts.ts';
import type {BrowseQuery} from '../../../core/v3/task-query.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import type {Screen} from './usePhoneNavigation.ts';
import {dayKey} from '../../../core/civil-date.ts';

export type WorkspaceContext=Awaited<ReturnType<V3Application['workspaceContext']>>;
export type Workspace=Awaited<ReturnType<V3Application['taskWorkspace']>>;
export type TaskSlice=Workspace&{page:Extract<NonNullable<Workspace['page']>,{status:'ok'}>};

function validSlice(data:Workspace):data is TaskSlice{return data.page?.status==='ok'}

type Place={key:string;depth:number;top:number};
type Scope={query:BrowseQuery;catalogAfter?:EntityId;mode:'tasks'|'summary'|'catalog'};

function screenData({name}:Screen):Scope['mode']{
 switch(name){
  case 'focus':case 'habits':case 'settings':return 'summary';
  case 'calendar':case 'lists':case 'more':return 'catalog';
  default:return 'tasks';
 }
}
type Attempt={scope:Scope;epoch:number;token:TaskPageToken|null;retry:number};

// Remember only how far this navigation entry was read. Task records and
// continuation tokens must be obtained again after a revision or a return.
function usePhonePosition(screen:Screen,scope:Scope){
 const [positions]=useState(()=>new WeakMap<Screen,Place>());
 const scroller=useRef<HTMLDivElement>(null),restored=useRef<Place|null>(null);
 const place=useMemo(()=>{
  const key=JSON.stringify(scope),previous=positions.get(screen);
  return previous?.key===key?previous:{key,depth:1,top:0};
 },[positions,screen,scope]);
 useLayoutEffect(()=>{positions.set(screen,place)},[positions,screen,place]);
 const remember=()=>{
  if(scroller.current&&restored.current===place)place.top=scroller.current.scrollTop;
 };
 return {scroller,restored,place,remember};
}

// Keep the previous snapshot readable until every requested page of the
// new version is available. A failed continuation cannot discard page one.
export function useMobileTasks(app:V3Application,screen:Screen,query:BrowseQuery,catalogAfter?:EntityId){
 const [epoch,invalidate]=useState(0),[retry,repeat]=useState(0);
 const mode=screenData(screen);
 const scope=useMemo(()=>({query,catalogAfter,mode}),[app,query,catalogAfter,mode]);
 const {scroller,restored,place,remember}=usePhonePosition(screen,scope);
 const [published,publish]=useState<{attempt:Attempt;pages:TaskSlice[];data:WorkspaceContext}>();
 const [request,setRequest]=useState<{scope:Scope;epoch:number;token:TaskPageToken}>();
 const [problem,fail]=useState<{attempt:Attempt;message:string}>();
 const active=useRef<AbortController|null>(null);
 const token=request?.scope===scope&&request.epoch===epoch?request.token:null;
 const attempt=useMemo(()=>({scope,epoch,token,retry}),[scope,epoch,token,retry]);
 const pages=published?.attempt.scope===scope?published.pages:[];
 const current=published?.attempt===attempt;
 const failure=problem?.attempt===attempt?problem.message:'';
 const loading=!current&&!failure;
 useLayoutEffect(()=>{
  if(restored.current!==place){
   restored.current=current?place:null;
   scroller.current?.scrollTo({top:current?place.top:0});
  }
  if(current)place.depth=Math.max(1,pages.length);
 },[current,place,scroller,restored,pages.length]);

 useEffect(()=>app.subscribe(kind=>{
  if(kind==='indexes')return;
  active.current?.abort();
  invalidate(n=>n+1);
 }),[app]);

 useEffect(()=>{
  if(current||failure)return;
  const reader=new AbortController();
  active.current=reader;
  const load=async()=>{
   if(mode!=='tasks'){
    const data=await app.workspaceContext(mode,catalogAfter,reader.signal);
    if(!reader.signal.aborted)publish({attempt,pages:[],data});
    return;
   }
   const fresh:TaskSlice[]=[];
   let cursor=token;
   const count=token?1:place.depth;
   for(let i=0;i<count;i++){
    const data=await app.taskWorkspace(query,50,cursor,catalogAfter,undefined,undefined,reader.signal);
    if(reader.signal.aborted)return;
    if(!validSlice(data)||cursor&&data.viewVersion!==cursor.viewVersion){
     if(!cursor)throw Error('missing page');
     invalidate(n=>n+1);return;
    }
    fresh.push(data);
    cursor=data.page.next;
    if(!cursor)break;
   }
   const append=token&&published?.attempt.scope===scope&&published.attempt.epoch===epoch&&
    published.pages.at(-1)?.page.next===token;
   const pages=append?[...published.pages,...fresh]:fresh;
   publish({attempt,pages,data:pages[0]});
  };
  load().catch(()=>{
   if(reader.signal.aborted)return;
   const retained=published?.attempt.scope===scope;
   if(mode!=='tasks'){
    fail({attempt,message:retained?'刷新未完成，仍显示上次的内容。':'读取工作区失败，请重试。'});return;
   }
   fail({attempt,message:token?'下一页读取失败，前面的任务已保留。':
    retained?'刷新未完成，仍显示上次的任务。':'任务读取失败，请重试。'});
  });
  return ()=>reader.abort();
 },[app,attempt,current,failure,query,catalogAfter,place,published,scope,epoch,token,mode]);

 const next=pages.at(-1)?.page.next;
 const data=published?.attempt.scope===scope?published.data:undefined;
 return {scroller,remember,pages,data,loading,showTasks:mode==='tasks',
  failure,retry:()=>repeat(n=>n+1),more:next&&current?()=>setRequest({scope,epoch,token:next}):undefined,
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
