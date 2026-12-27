import {useCallback,useEffect,useRef,useState} from 'react';
import type {Filters} from './PhoneSearchFilters.tsx';
import {ChevronDown,Flag,List,Search,Tag,X} from 'lucide-react';
import {validText,type Priority} from '../../../core/v3/contracts.ts';
import {priorityFromInput} from '../../tasks/v3/task-intents.ts';
import {priorityNames} from './PhoneRows.tsx';
import type {Screen} from './usePhoneNavigation.ts';
import './phone-search.css';

type Values=Filters&{text:string;term:string;priority:Priority|null;completed:boolean};
const blank:Values={text:'',term:'',priority:null,completed:false};

// Keep the live editor separate from the query. The same navigation entry
// can be restored with Forward, while a newly opened search starts empty.
export function usePhoneSearch(screen:Screen){
 const [entry,store]=useState<{screen:Screen;values:Values}>();
 const [composing,compose]=useState<Screen>();
 const values=entry?.screen===screen?entry.values:blank;
 const {text,term}=values,typing=composing===screen;
 const valid=validText(text,200);
 const waiting=screen.name==='search'&&(typing||text!==term);
 const edit=useCallback((patch:Partial<Values>)=>{
  store(prev=>({screen,values:{...(prev?.screen===screen?prev.values:blank),...patch}}));
 },[screen]);
 useEffect(()=>{
  if(!waiting||typing||!valid)return;
  const timer=window.setTimeout(()=>edit({term:text}),180);
  return ()=>clearTimeout(timer);
 },[edit,text,waiting,typing,valid]);
 useEffect(()=>{compose(undefined)},[screen]);
 return {values,waiting,typing,valid,edit,compose:(active:boolean)=>compose(active?screen:undefined)};
}

export function PhoneSearch({search,listName,tagName}:{search:ReturnType<typeof usePhoneSearch>;listName?:string;tagName?:string}){
 const {values,typing,valid,edit,compose}=search;
 const {text,completed,priority,list,tag}=values;
 const input=useRef<HTMLInputElement>(null);
 const listLabel=listName??list?.name,tagLabel=tagName??tag?.name;
 return <div className="phone-search-panel">
  <form className="phone-search" role="search" onSubmit={e=>{
   e.preventDefault();
   if(typing||!valid)return;
   edit({term:text});input.current?.blur();
  }}>
   <div className="phone-search-input">
    <Search size={18}/>
    <input ref={input} autoFocus type="search" autoComplete="off" placeholder="标题或备注"
     aria-label={completed?'搜索已完成任务':'搜索待办'} maxLength={400} enterKeyHint="search"
     value={text} aria-invalid={!valid}
     onCompositionStart={()=>compose(true)} onCompositionEnd={()=>compose(false)}
     onKeyDown={e=>{if(e.key==='Enter'&&(typing||e.nativeEvent.isComposing||e.keyCode===229))e.preventDefault()}}
     onChange={e=>edit(e.target.value?{text:e.target.value}:{text:'',term:''})}/>
    {!!text&&<button type="button" aria-label="清空搜索" disabled={typing} onClick={()=>{
     edit({text:'',term:''});input.current?.focus();
    }}><X size={18}/></button>}
   </div>
   <button type="submit" disabled={typing||!valid}>搜索</button>
  </form>
  <div className="phone-search-options">
   <div role="group" aria-label="任务状态">
    <button type="button" aria-pressed={!completed} onClick={()=>edit({completed:false})}>待办</button>
    <button type="button" aria-pressed={completed} onClick={()=>edit({completed:true})}>已完成</button>
   </div>
   <label data-active={priority!==null}>
    <Flag size={15}/>
    <select aria-label="按优先级筛选" value={priority??''}
     onChange={e=>edit({priority:e.target.value===''?null:priorityFromInput(e.target.value)})}>
     <option value="">全部优先级</option>
     {[3,2,1,0].map(level=><option key={level} value={level}>{priorityNames[level]}</option>)}
    </select>
    <ChevronDown size={16}/>
   </label>
  </div>
  {(list||tag)&&<div className="phone-filter-chips" role="group" aria-label="已选条件">
   {list&&<button type="button" aria-label={'清除清单筛选 '+listLabel} onClick={()=>edit({list:undefined})}>
    <List size={16}/><span>{listLabel}</span><X size={15}/>
   </button>}
   {tag&&<button type="button" aria-label={'清除标签筛选 '+tagLabel} onClick={()=>edit({tag:undefined})}>
    <Tag size={16}/><span>{tagLabel}</span><X size={15}/>
   </button>}
  </div>}
  {!valid&&!typing&&<p role="alert">搜索内容最多 200 个字符。</p>}
 </div>;
}
