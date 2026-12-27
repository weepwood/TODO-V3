import {useEffect,useMemo,useState} from 'react';
import {validText,type Cursor,type EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import {browseQuery} from './browse-query.ts';

type Page=Extract<Awaited<ReturnType<V3Application['focusTaskPicker']>>,{status:'ok'}>;

// Both workspaces use the same pending-task reader. A selection may live
// outside the displayed page or be excluded by the current search.
export function useFocusTaskPicker(app:V3Application,version:Cursor,id:EntityId|null,enabled:boolean){
 const [text,setText]=useState(''),[attempt,repeat]=useState(0);
 const [history,move]=useState<{version:Cursor;tokens:TaskPageToken[]}>({version,tokens:[]});
 const tokens=history.version===version?history.tokens:[];
 const token=tokens.at(-1)??null;
 const request=useMemo(()=>({app,version,id,text,token,attempt,enabled}),[app,version,id,text,token,attempt,enabled]);
 const [success,show]=useState<{request:typeof request;page:Page}>();
 const [problem,warn]=useState<{request:typeof request;message:string}>();
 const valid=validText(text,200);
 const current=success?.request===request?success.page:null;
 const displayed=success?.request.app===app?success.page:null;
 const error=!valid?'搜索内容最多 200 个字符。':problem?.request===request?problem.message:'';
 useEffect(()=>{
  if(!enabled||!valid)return;
  const reader=new AbortController();
  const timer=window.setTimeout(async()=>{
   try{
    const query=token?.query??browseQuery('all',text);
    if(query.kind!=='browse')throw Error('invalid focus page');
    const result=await app.focusTaskPicker(query,id,token,reader.signal);
    if(reader.signal.aborted)return;
    if(result.status==='restart'||result.viewVersion!==version){
     if(token)move({version,tokens:[]});
     else warn({request,message:'待办版本已变化，请重新读取。'});
     return;
    }
    show({request,page:result});
   }catch{if(!reader.signal.aborted)warn({request,message:'无法读取待办，请重试。'})}
  },text&&!token?180:0);
  return ()=>{clearTimeout(timer);reader.abort()};
 },[app,request,enabled,valid,text,token,id,version]);
 const search=(value:string)=>{
  if(value===text)return;
  setText(value);move({version,tokens:[]});
 };
 const previous=token?()=>move({version,tokens:tokens.slice(0,-1)}):undefined;
 const next=current?.next;
 return {text,search,error,current,displayed,previous,valid,
  retry:()=>repeat(n=>n+1),next:next?()=>move({version,tokens:[...tokens,next]}):undefined};
}
