import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {detailCloseDuration,useDetailMotion} from '../../../components/useDetailMotion.js';
import type {EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

type Detail=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type Request={app:V3Application;id:EntityId;after?:EntityId};
type Image={request:Request;detail:Detail;version:number;indexVersion:number};
type Failure={request:Request;message:string|null};
type Options={app:V3Application;version:number;indexVersion:number;compact:boolean;scope:string;contentRef:RefObject<HTMLDivElement|null>};

// Keep the published editor (including unsaved input) mounted until a new
// task has actually loaded. A detail failure never changes list authority.
export function useTaskInspector({app,version,indexVersion,compact,scope,contentRef}:Options){
 const [requested,setRequested]=useState<Request|null>(null);
 const [published,setPublished]=useState<Image|null>(null);
 const [failure,setFailure]=useState<Failure|null>(null);
 const [closing,setClosing]=useState(false);
 const request=requested?.app===app?requested:null;
 const image=published?.request.app===app?published:null;
 const issue=failure?.request.app===app?failure:null;
 const detail=image?.detail??null;
 const selected=detail?.task.id??null;
 const target=request?.id??null;
 const pending=target!==selected;
 const motion=useDetailMotion(contentRef,{id:selected,visible:!!detail,closing,compact,scope});
 const epoch=useRef(0);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 // The workspace consumes this after unmount and any return page read.
 const focusAfterClose=useRef<EntityId|null>(null);

 function cancelTimers(){
  if(timer.current!==null)clearTimeout(timer.current);
  timer.current=null;
  focusAfterClose.current=null;
 }
 useLayoutEffect(()=>()=>{epoch.current++;cancelTimers()},[app]);

 function publish(request:Request,next:Detail){
  if(request.id!==selected)motion.prepare(detail?'switch':'open',request.id,true);
  setPublished({request,detail:next,version,indexVersion});
  setFailure(old=>old?.request.id===request.id?null:old);
 }

 useEffect(()=>{
  if(!request||closing)return;
  // Returning to the current task during a pending switch should not refetch
  // or reset its checklist page unless the authoritative view has changed.
  if(image?.request===request&&image.version===version&&image.indexVersion===indexVersion)return;
  const read=++epoch.current;
  const failed=(message:string|null)=>{
   if(read!==epoch.current)return;
   setFailure({request,message});
   if(request.id!==selected)setRequested(image?.request??null);
  };
  app.taskDetail(request.id,request.after).then(next=>{
   if(read!==epoch.current)return;
   if(!next){failed(null);return}
   if(next.task.id!==request.id)throw Error('任务详情与请求不一致');
   publish(request,next);
  }).catch(error=>failed(error instanceof Error?error.message:String(error)));
  return ()=>{epoch.current++};
 },[app,request,version,indexVersion,closing]);

 function show(id:EntityId,resolved?:Detail){
  cancelTimers();
  setClosing(false);
  if(id===target&&!resolved)return;
  epoch.current++;
  setFailure(null);
  const same=image?.request.id===id;
  // Reuse the current checklist page when a search selects its open editor.
  if(resolved&&(closing||!same||image.version!==version||image.detail.viewVersion!==resolved.viewVersion)){
   const next={app,id};
   setRequested(next);
   publish(next,resolved);
  }else setRequested(same?image.request:{app,id});
 }
 function retryCurrent(){
  if(!issue||issue.request.id!==selected)return;
  epoch.current++;
  setRequested({...issue.request});
 }
 function invalidate(){
  // Called synchronously from the authority subscription before React commits
  // its new version. Even an already-queued read must not publish old data.
  epoch.current++;
  checklistPage();
 }
 function checklistPage(after?:EntityId){
  setRequested(old=>old&&old.after!==after?{...old,after}:old);
 }
 function close(){
  if(!selected||timer.current!==null)return;
  epoch.current++;
  if(pending)setRequested(image?.request??null);
  const finish=()=>{
   timer.current=null;
   setClosing(false);
   setRequested(null);
   setPublished(null);
   setFailure(null);
   focusAfterClose.current=selected;
  };
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
  motion.prepare('close',selected,false);
  setClosing(true);
  timer.current=setTimeout(finish,detailCloseDuration(compact));
 }
 return {detail,selected,target,closing,pending,issue,motion,show,close,focusAfterClose,checklistPage,invalidate,retryCurrent,
  locked:pending||!!image&&image.version!==version||!!issue&&issue.request.id===selected};
}
