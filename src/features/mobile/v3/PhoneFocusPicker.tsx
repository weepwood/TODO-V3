import {useLayoutEffect,useRef,useState} from 'react';
import {Check,Search} from 'lucide-react';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {useFocusTaskPicker} from '../../tasks/v3/useFocusTaskPicker.ts';
import {PhoneDialog} from './PhoneDialog.tsx';

type Props={
 app:V3Application;version:Cursor;id:EntityId|null;blocked:boolean;running:boolean;back:()=>void;
 choose:(id:EntityId|null)=>void;refresh:()=>void;
};

export default function PhoneFocusPicker({app,version,id,blocked,running,back,choose,refresh}:Props){
 const [input,type]=useState(''),composing=useRef(false);
 const scroll=useRef<HTMLDivElement>(null);
 const {current,error,text,search,retry,previous,next,valid}=useFocusTaskPicker(app,version,id,!blocked&&!running);
 const pending=!running&&(input!==text||!current&&!error);
 useLayoutEffect(()=>{scroll.current?.scrollTo({top:0})},[current]);
 return <PhoneDialog title="关联任务" back={back}>
  <section className="phone-detail">
   <header className="phone-bar">
    <button onClick={back}>取消</button><h2>关联任务</h2><span/>
   </header>
   <label className="phone-focus-search">
    <Search size={19}/>
    <input type="search" disabled={running||blocked} data-initial-focus aria-label="搜索关联任务" placeholder="搜索待办标题或备注" maxLength={400}
     enterKeyHint="search" autoComplete="off" value={input}
     onCompositionStart={()=>{composing.current=true}}
     onCompositionEnd={event=>{composing.current=false;search(event.currentTarget.value)}}
     onChange={event=>{type(event.target.value);if(!composing.current)search(event.target.value)}}
     onKeyDown={event=>{
      if(event.key==='Enter'&&!event.nativeEvent.isComposing&&!composing.current&&event.keyCode!==229)
       event.currentTarget.blur();
     }}/>
   </label>
   <div className="phone-editor phone-picker" ref={scroll} aria-busy={pending}>
    <button disabled={running||blocked} aria-pressed={id===null} onClick={()=>choose(null)}>不关联任务{id===null&&<Check size={19}/>}</button>
    {running?<p role="status" className="phone-wait">已有专注正在计时，请返回查看。</p>:
     error?<div role="alert">{error}{valid&&<button onClick={()=>{retry();refresh()}}>重试</button>}</div>:
     pending?<p role="status" className="phone-wait">正在查找任务…</p>:<>
      {current?.rows.map(row=><button key={row.id} aria-pressed={id===row.id} onClick={()=>choose(row.id)}>
       <span>{row.title}</span>{id===row.id&&<Check size={19}/>}
      </button>)}
      {!current?.rows.length&&<p className="phone-wait">{next?'这批任务没有匹配项。':'没有匹配的待办。'}</p>}
     </>}
   </div>
   {!running&&(previous||next)&&<div className="phone-pages phone-picker-pages">
    <button onClick={previous} disabled={!previous||pending}>上一批</button>
    <button onClick={next} disabled={!next||pending}>下一批</button>
   </div>}
  </section>
 </PhoneDialog>;
}
