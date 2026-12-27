import {textFeedback} from '../../../core/v3/form-validation.ts';
import {useLayoutEffect,useRef,useState} from 'react';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';

type TaskPage=Extract<Awaited<ReturnType<V3Application['taskPage']>>,{status:'ok'}>;
export function useProjectTaskSearch(app:V3Application,owner:EntityId|undefined,version:Cursor|undefined,locked:boolean){
 const [text,setText]=useState(''),[page,setPage]=useState<TaskPage|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const query=text.trim(),inputError=textFeedback('搜索内容',query,200);
 const pending=useRef<AbortController|null>(null);
 function reset(){
  pending.current?.abort();
  pending.current=null;
  setBusy(false);setPage(null);setError('');
 }
 useLayoutEffect(()=>{setText('')},[app,owner]);
 useLayoutEffect(()=>{
  reset();
  return()=>pending.current?.abort();
 },[app,owner,version,locked]);

 // Every explicit search is a fresh attempt, including a retry with
 // unchanged text. A failed continuation keeps the last usable page.
 async function search(next:TaskPage['next']=null){
  if(!owner||version===undefined||locked||!query||inputError||pending.current)return;
  const request=new AbortController();
  pending.current=request;
  setBusy(true);setError('');
  if(!next)setPage(null);
  try{
   const result=await app.taskPage({kind:'search',text:query},25,next,request.signal);
   if(request.signal.aborted)return;
   if(result.status!=='ok'||result.viewVersion!==version){
    setPage(null);
    throw Error('任务搜索版本已变化');
   }
   setPage(result);
  }catch(e){
   if(!request.signal.aborted)setError(String(e));
  }finally{
   if(pending.current===request){pending.current=null;setBusy(false)}
  }
 }

 function changeText(value:string){
  reset();
  setText(value);
 }
 function nextPage(){
  if(page?.next)void search(page.next);
 }
 return {text,changeText,page,busy,error:inputError||error,disabled:locked||!query||!!inputError||busy,search,nextPage};
}
