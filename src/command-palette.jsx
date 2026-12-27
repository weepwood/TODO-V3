import {SearchField,Segmented} from "./design-system/Controls.jsx";
import React,{useEffect,useLayoutEffect,useId,useMemo,useRef,useState} from 'react';
import {ChevronRight,Command,ListTodo,Layers} from "lucide-react";
import {Modal} from './ui.jsx';
import {commandScore,commandTokens,searchRank} from './core/command-ranking.ts';
import {rankCommands,readRecentCommands,rememberCommand,commandKind,scopeCommands} from './command-search.js';
export function CommandPalette({open,onClose,onExited,entries,storage,onSearchAll,initialQuery="",searchSource=/** @type {((text:string,scope:import("./core/v3/command-search.ts").SearchScope,recent:string[],version:string,signal:AbortSignal)=>Promise<import("./core/v3/command-search.ts").SearchResult>)|undefined} */(undefined),searchVersion=/** @type {string|undefined} */(undefined),onSelectHit=/** @type {((hit:import("./core/v3/command-search.ts").SearchHit,version:string,signal:AbortSignal)=>Promise<boolean>)|undefined} */(undefined)}){
 const [query,setQuery]=useState(initialQuery),[scope,setScope]=useState('all'),[active,setActive]=useState(0),[recent,setRecent]=useState(()=>readRecentCommands(storage));const list=useId(),ref=useRef(null),pointer=useRef(null);
 const [remote,setRemote]=useState(null),[attempt,setAttempt]=useState(0),[executing,setExecuting]=useState(false),[actionError,setActionError]=useState('');
 const actionGate=useRef(null);
 // Wait until Modal has recorded the opening control before moving focus.
 const searchInput=useRef(null);
 const focusSearch=()=>queueMicrotask(()=>{
  const input=searchInput.current;
  if(input?.isConnected&&input.closest('.command-palette[data-state="open"]'))input.focus({preventScroll:true});
 });
 // Use a fresh identity on each transition, including A -> B -> A. A
 // previous lookup must not publish into a later visit to the same query.
 const request=useMemo(()=>({query,scope,recent,searchSource,searchVersion,attempt}),[query,scope,recent,searchSource,searchVersion,attempt]);
 function cancelSelection(){
  const action=actionGate.current;
  if(!action?.controller)return false;
  actionGate.current=null;
  action.controller.abort();
  setExecuting(false);
  return true;
 }
 useLayoutEffect(()=>{
  const action=actionGate.current;
  if(action?.controller&&(!open||action.request!==request)){
   cancelSelection();
   if(open)setActionError('搜索结果已变化，请重新选择。');
  }
 },[open,request]);
 useLayoutEffect(()=>()=>{
  actionGate.current?.controller?.abort();
  actionGate.current=null;
 },[]);
 useLayoutEffect(()=>{
  if(open&&actionError&&!executing)focusSearch();
 },[open,actionError,executing]);
 function dismiss(){
  if(!actionGate.current||cancelSelection())onClose();
 }
 useEffect(()=>{
  if(!open||!searchSource||searchVersion==null)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const result=await searchSource(query,scope,recent,searchVersion,controller.signal);
    if(controller.signal.aborted)return;
    if(result.viewVersion!==searchVersion)throw Error('搜索结果已变化，请重试。');
    setRemote({request,result,error:''});
   }catch(e){
    if(!controller.signal.aborted)setRemote({request,result:null,error:String(e?.message??e)});
   }
  },120);
  return()=>{clearTimeout(timer);controller.abort()};
 },[open,searchSource,request]);
 const current=!!searchSource&&searchVersion!=null&&remote?.request===request,ready=!searchSource||current&&!!remote.result;
 const remoteError=current?remote.error:'';
 const lastResults=useRef([]),computed=useMemo(()=>{
  if(!open)return null;
  if(!searchSource)return rankCommands(scopeCommands(entries,scope),query,60,recent);
  if(!ready)return [];
  const tokens=commandTokens(query),local=scopeCommands(entries,scope).flatMap(entry=>{const score=commandScore(entry,tokens);return score===null?[]:[{...entry,score,id:entry.id||entry.name}]});
  return [...local,...remote.result.hits.map(hit=>({...hit,kind:hit.kind==='task'?'task':'list',remoteHit:hit}))].sort(searchRank(recent)).slice(0,60);
 },[open,entries,query,recent,scope,searchSource,ready,remote]);
 useLayoutEffect(()=>{if(open)lastResults.current=computed},[open,computed]);
 const results=computed??lastResults.current,index=Math.min(active,Math.max(0,results.length-1)),selected=results[index];
 useEffect(()=>{if(open){setQuery(initialQuery);setActive(0);setScope('all');setRemote(null);setActionError('')}},[open,initialQuery]);
 useEffect(()=>{ref.current?.querySelector('[data-active="true"]')?.scrollIntoView({block:'nearest'})},[index,query,scope]);
 async function run(entry){
  if(!entry||actionGate.current||!ready)return;
  if(!searchSource){setRecent(rememberCommand(storage,entry,recent));onClose();entry.run();return}
  const action={request,controller:entry.remoteHit?new AbortController():null};
  actionGate.current=action;
  setExecuting(true);
  setActionError('');
  try{
   const accepted=action.controller
    ?await onSelectHit?.(entry.remoteHit,remote.result.viewVersion,action.controller.signal)
    :await entry.run();
   if(actionGate.current!==action)return;
   if(accepted===false){setActionError('操作未执行，现有编辑已保留。');return}
   setRecent(rememberCommand(storage,entry,recent));onClose();
  }catch(e){
   if(actionGate.current===action)setActionError(e?.message==='view-changed'?'搜索结果已变化，请重新选择。':String(e?.message??e));
  }finally{
   if(actionGate.current===action){actionGate.current=null;setExecuting(false)}
  }
 }
 function searchAll(){
  if(!ready||actionGate.current||!onSearchAll)return;
  if(!searchSource){onClose();onSearchAll(query.trim());return}
  if(onSearchAll(query.trim())!==false)onClose();
 }
 return <Modal open={open} onPresented={focusSearch} onExited={onExited} onClose={dismiss} title="命令面板" className="command-palette" description="统一搜索任务、备注、标签、清单与操作，支持非连续字符；最近使用优先。">
 <SearchField className="palette-search" clearLabel="清空命令搜索" inputRef={searchInput} role="combobox" aria-label="搜索命令与任务" aria-expanded="true" aria-busy={!ready||executing||undefined} aria-controls={list} aria-autocomplete="list" aria-activedescendant={selected?list+'-'+index:undefined} value={query} maxLength={searchSource?200:undefined} disabled={executing} placeholder="搜索任务、备注、清单或命令…" onValueChange={value=>{setQuery(value);setActive(0);setActionError('')}} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();setActive(e.key==='Home'?0:e.key==='End'?Math.max(0,results.length-1):Math.max(0,Math.min(results.length-1,index+(e.key==='ArrowDown'?1:-1))))}else if(e.key==='Enter'){e.preventDefault();run(selected)}}}/>
 <Segmented as="nav" className="palette-scopes" label="命令搜索范围" options={ [['all','全部'],['task','任务'],['list','清单'],['command','操作']].map(([value,label])=>({value,label})) } value={scope} onValueChange={value=>{if(!executing){setScope(value);setActive(0);setActionError('')}}}/>
 <div className="palette-results" role="listbox" id={list} ref={ref}>{results.map((entry,i)=><div id={list+'-'+i} key={entry.id||entry.name} role="option" aria-selected={i===index} data-active={i===index} className="palette-option" onPointerMove={e=>{const prev=pointer.current;pointer.current=[e.clientX,e.clientY];if(!prev||prev[0]!==e.clientX||prev[1]!==e.clientY)setActive(i)}} onMouseDown={e=>e.preventDefault()} onClick={()=>run(entry)}>{commandKind(entry)==='task'?<ListTodo size={16}/>:commandKind(entry)==='list'?<Layers size={16}/>:<Command size={16}/>}<span><strong>{entry.name}</strong>{(entry.detail||(!query&&recent.includes(entry.id||entry.name)))&&<small>{entry.detail}{!query&&recent.includes(entry.id||entry.name)?' · 最近使用':''}</small>}</span><ChevronRight size={14}/></div>)}</div>{!ready&&<p role={remoteError?'alert':'status'} className="muted palette-empty">{remoteError?'搜索失败：'+remoteError:'正在搜索完整工作空间…'}{remoteError&&<button className="secondary compact" onClick={()=>{setAttempt(n=>n+1);focusSearch()}}>重试</button>}</p>}{actionError&&<p role="alert">{actionError}</p>}{ready&&!results.length&&<p className="muted palette-empty" role="status"><strong>没有匹配结果</strong><span>试试其他关键词或搜索范围。</span></p>}
 <div className="palette-footer"><span>{ready?results.length:0} 项结果（最多 60 项）{searchSource&&ready?' · '+remote.result.matched+' 项数据匹配':''}</span>{query.trim()&&(scope==='all'||scope==='task')&&onSearchAll&&<button type="button" className="secondary compact palette-search-all" disabled={!ready||executing} onClick={searchAll}>查看全部任务结果 <ChevronRight size={14}/></button>}</div></Modal>
}
