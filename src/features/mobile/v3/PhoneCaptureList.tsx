import {useEffect,useState} from 'react';
import {ChevronLeft} from 'lucide-react';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readCaptureLists} from '../../tasks/v3/move-catalog.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import {PhoneListChoices} from './PhoneListChoices.tsx';

type Props={
 app:V3Application;version:Cursor;selected:EntityId;
 choose:(list:ListRow)=>void;back:()=>void;refresh:()=>void;
};

export function PhoneCaptureList({app,version,selected,choose,back,refresh}:Props){
 const [attempt,retry]=useState(0);
 const [result,setResult]=useState<{version:Cursor;attempt:number;lists?:ListRow[];issue?:string}>();
 useEffect(()=>{
  const controller=new AbortController(),{signal}=controller;
  void readCaptureLists(app,version,signal).then(lists=>{
   if(!signal.aborted)setResult({version,attempt,lists});
  }).catch(error=>{
   if(signal.aborted)return;
   const issue=error instanceof Error&&error.message==='view-changed'?'清单已变化，请重新读取。':'读取清单失败，请重试。';
   setResult({version,attempt,issue});
  });
  return ()=>controller.abort();
 },[app,version,attempt]);
 const current=result?.version===version&&result.attempt===attempt?result:null;
 return <PhoneDialog title="选择清单" back={back}>
  <section className="phone-detail">
   <header className="phone-bar">
    <button type="button" onClick={back} aria-label="返回"><ChevronLeft size={24}/>返回</button>
    <h2 data-initial-focus tabIndex={-1}>选择清单</h2>
   </header>
   <div className="phone-editor">
    {!current&&<p className="phone-wait" role="status">正在读取清单…</p>}
    {current?.issue&&<div role="alert">{current.issue}
     <button type="button" onClick={()=>{refresh();retry(n=>n+1)}}>重新读取</button>
    </div>}
    {current?.lists&&<PhoneListChoices lists={current.lists} selected={selected} disabled={false} choose={choose}/>}
   </div>
  </section>
 </PhoneDialog>;
}
