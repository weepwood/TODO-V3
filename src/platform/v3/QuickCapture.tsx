import {V3Select,V3Option} from '../../components/TypedSelect.ts';
import {captureIntent} from '../../features/tasks/v3/task-defaults.ts';
import {submitCaptureRequest,type CaptureIssue,type CaptureSubmission} from '../../features/tasks/v3/capture-result.ts';
import {CapturePreview} from '../../features/tasks/v3/CapturePreview.tsx';
import type {UiPreferences} from '../../features/tasks/v3/ui-preferences.ts';
import {dayKey} from '../../core/civil-date.ts';
import {useEffect,useState,useRef} from 'react';
import {listen} from '@tauri-apps/api/event';
import {desktopNative} from '../runtime.js';
import type {AccountHost} from '../../services/v3/account-host.ts';
import type {EntityId,Cursor,ListRow,CatalogRow} from '../../core/v3/contracts.ts';
import {Modal} from '../../ui.jsx';

type App=AccountHost['app'];
type Row=ListRow|CatalogRow;
const PAGE=100;
// Bounded catalog search: search each indexed page, allow continuation even
// when no names on this page match. Never fetch the entire catalog at once.
function CaptureCatalog({app,kind,opened,selected,onSelect,disabled,initial}:{app:App;kind:'list'|'tag';opened:boolean;selected:Row|null;onSelect:(row:Row|null)=>void;disabled:boolean;initial?:boolean}){
 const [page,setPage]=useState<{rows:Row[];more:boolean;version:Cursor}|null>(null),[after,setAfter]=useState<EntityId|undefined>(),[query,setQuery]=useState(''),[error,setError]=useState(''),[reload,setReload]=useState(0),[loading,setLoading]=useState(false);
 const version=useRef<Cursor|null>(null);
 useEffect(()=>{
  if(!opened){setPage(null);setAfter(undefined);setQuery('');setError('');version.current=null;return}
  let active=true;setLoading(true);setPage(null);setError('');
  void (async()=>{
   const before=await app.catalogVersion();
   if(after&&version.current!==before)throw Error('目录已变化，请从第一页重新搜索');
   const rows=await app.listCatalog(kind,PAGE+1,after);
   if(await app.catalogVersion()!==before)throw Error('目录已变化，请从第一页重新搜索');
   if(!active)return;
   const typed=rows.slice(0,PAGE).filter((r):r is Row=>r.kind===kind);
   version.current=before;setPage({rows:typed,more:rows.length>PAGE,version:before});
   if(initial&&!selected&&!after&&!query)onSelect(typed.find(r=>['inbox','收集箱'].includes(r.name.trim().toLowerCase()))??typed[0]??null);
  })().catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,kind,opened,after,reload]);
 const label=kind==='list'?'清单':'标签',matches=page?.rows.filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase()))??[];
 const options=selected&&!matches.some(r=>r.id===selected.id)?[selected,...matches]:matches;
 return <div className="v3-capture-catalog">
  <label>搜索{label}<input aria-label={'搜索快捷'+label} maxLength={200} value={query} disabled={disabled} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}} onChange={e=>{setQuery(e.target.value);if(after)setAfter(undefined)}}/></label>
  <label>{label}<V3Select aria-label={'快捷任务'+label} value={selected?.id??''} disabled={disabled||loading||!!error} onValueChange={value=>{const row=options.find(r=>r.id===value);if(row)onSelect(row);else if(kind==='tag'&&value==='')onSelect(null)}}>{kind==='tag'&&<V3Option value="">无标签</V3Option>}{options.map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
  <div className="v3-actions"><small role="status">{loading?'正在读取目录…':error||('本页匹配 '+matches.length+' 项'+(page?.more?'，可继续搜索后续页':''))}</small>{(after||error)&&<button type="button" className="secondary" disabled={disabled||loading} onClick={()=>{setAfter(undefined);setReload(n=>n+1)}}>重新搜索{label}</button>}{page?.more&&<button type="button" className="secondary" disabled={disabled||loading} onClick={()=>setAfter(page.rows.at(-1)!.id)}>继续搜索{label}</button>}</div>
 </div>
}

export function QuickCapture({host,hideTrigger=false,openSignal=0,preferences}:{host:Pick<AccountHost,'app'>;hideTrigger?:boolean;openSignal?:number;preferences:UiPreferences}){
 const [opened,setOpened]=useState(false),[title,setTitle]=useState(''),[list,setList]=useState<Row|null>(null),[tag,setTag]=useState<Row|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[literal,setLiteral]=useState(false),[composing,setComposing]=useState(false),[retry,setRetry]=useState<CaptureIssue>(),[,refreshPreview]=useState(0);
 const busyRef=useRef(false),composition=useRef(false),input=useRef<HTMLInputElement>(null);
 const locked=busy||!!retry,conflict=retry?.kind==='conflict';
 const context=tag?{tagId:tag.id}:undefined;
 const intent=list&&title.trim()&&!composing?captureIntent(preferences,list.id,dayKey(),title,literal,Date.now(),context):null;
 useEffect(()=>{if(openSignal>0)setOpened(true)},[openSignal]);
 useEffect(()=>{if(!desktopNative)return;let active=true,unlisten:(()=>void)|undefined;void listen('todo-quick-add',()=>{if(active)setOpened(true)}).then(fn=>{if(active)unlisten=fn;else fn()});return()=>{active=false;unlisten?.()}},[]);
 const reset=()=>{setTitle('');setLiteral(false);setError('');setRetry(undefined);composition.current=false;setComposing(false)};
 const submit=async()=>{
  if(busyRef.current||composition.current||composing||conflict||!list||!title.trim()||(!retry&&intent?.error))return;
  let source:CaptureSubmission|undefined=retry;
  if(!source){
   const now=Date.now(),latest=captureIntent(preferences,list.id,dayKey(new Date(now)),title,literal,now,context);
   if(latest.fingerprint!==intent?.fingerprint){refreshPreview(v=>v+1);setError('录入日期或默认提醒已变化，请核对预览后再次创建');return}
   source=latest;
  }
  busyRef.current=true;setBusy(true);setError('');
  try{
   const result=await submitCaptureRequest(host.app,{title,listId:list.id,literal,...context},source);
   if(result.kind==='saved'){reset();setOpened(false);return}
   setRetry(result.kind==='retryable'?undefined:result);
   setError(result.kind==='unknown'&&result.detail?result.detail:result.message);
  }catch(e){setError(String(e))}
  finally{busyRef.current=false;setBusy(false)}
 };
 const close=()=>{if(!busyRef.current&&(!title.trim()||window.confirm(retry?'放弃本次请求？若此前已保存，放弃不会删除任务。':'放弃尚未保存的录入草稿？'))){setOpened(false);reset();setList(null);setTag(null)}};
 return <>{!hideTrigger&&<button className="secondary" onClick={()=>setOpened(true)} disabled={busy}>快捷录入</button>}<Modal open={opened} onClose={close} title="快捷录入" description={undefined} onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}><form className="v3-form v3-quick-capture" aria-label="快捷录入" onSubmit={e=>{e.preventDefault();void submit()}}>
  <label>任务<input ref={input} autoFocus aria-label="快捷任务标题" aria-describedby={intent?.preview?'v3-quick-capture-preview':undefined} maxLength={1000} value={title} disabled={locked} onCompositionStart={()=>{composition.current=true;setComposing(true)}} onCompositionEnd={()=>{composition.current=false;setComposing(false)}} onKeyDown={e=>{if(e.key==='Enter'&&(e.nativeEvent.isComposing||e.keyCode===229||composition.current)){e.preventDefault();e.stopPropagation()}if(e.key==='Escape'&&intent?.preview&&!literal&&!composing){e.preventDefault();e.stopPropagation();setLiteral(true)}}} onChange={e=>{setTitle(e.target.value);setLiteral(false)}}/></label>
  <CapturePreview preview={intent?.preview??null} literal={literal} id="v3-quick-capture-preview" disabled={locked} onToggle={()=>{setLiteral(v=>!v);input.current?.focus({preventScroll:true})}}/>
  <CaptureCatalog app={host.app} kind="list" initial opened={opened} selected={list} onSelect={setList} disabled={locked}/>
  <CaptureCatalog app={host.app} kind="tag" opened={opened} selected={tag} onSelect={setTag} disabled={locked}/>
  {error&&<p role="alert">{error}</p>}{retry&&!conflict&&<p role="status">本次请求已保留，重试不会重复创建。</p>}<div className="v3-actions"><button className="primary" disabled={busy||conflict||composing||!title.trim()||!list||!retry&&!!intent?.error}>{conflict?'录入冲突':retry?'重试快捷任务':'保存快捷任务'}</button><button type="button" className="secondary" disabled={busy} onClick={close}>关闭快捷录入</button></div>
 </form></Modal></>
}
