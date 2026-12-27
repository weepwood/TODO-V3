import {useEffect,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {Plus} from 'lucide-react';
import {PropertyPopover} from '../../../components/EditableProperty.jsx';
import {TaskTagChoices,TaskTagRow} from '../TaskDetail.jsx';
import type {CatalogRow,Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {newEntityId,organizeTask} from './task-intents.ts';

type Tag=Pick<CatalogRow,'id'|'name'>;
type Organization=Awaited<ReturnType<V3Application['taskOrganization']>>;
const Row=TaskTagRow as unknown as ComponentType<{tags:Tag[];action?:ReactNode;onFilterTag?:(id:EntityId)=>void}>;
const Choices=TaskTagChoices as unknown as ComponentType<{tags:Tag[];selected:EntityId[];disabled:boolean;maxSelected:number;emptyLabel?:string;onToggle:(id:EntityId)=>void}>;
const Popover=PropertyPopover as unknown as ComponentType<{label:string;value:ReactNode;chevron:boolean;triggerClassName:string;disabled:boolean;children:(close:()=>void)=>ReactNode}>;
type Props={app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;run:Run;tags:Tag[];onFilterTag?:(id:EntityId)=>void};
function TagPicker({app,task,version,disabled,run,close,onFilterTag}:Omit<Props,'tags'>&{close:()=>void}){
 const [pages,setPages]=useState<(EntityId|undefined)[]>([undefined]),[request,setRequest]=useState(0);
 const [result,setResult]=useState<{app:V3Application;anchor:EntityId|undefined;data:Organization}|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [creating,setCreating]=useState(false),[name,setName]=useState('');
 const anchor=pages.at(-1);
 useEffect(()=>{
  let active=true;setLoading(true);setError('');
  app.taskOrganization(task.id,anchor).then(data=>{
   if(!active)return;
   if(data.task.id!==task.id||data.viewVersion!==version)throw Error('标签版本已变化，请重新读取');
   setResult({app,anchor,data});
  }).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,task.id,version,anchor,request]);
 // A tag toggle refreshes this page. Keep the same choices mounted while
 // refreshing, but only authorize changes from the current task and version.
 const visible=result?.app===app&&result.anchor===anchor&&result.data.task.id===task.id?result.data:null;
 const current=visible?.viewVersion===version?visible:null;
 const locked=disabled||loading||!!error||!current;
 const tags=[...new Map([...(visible?.tags??[]),...(visible?.related??[])].filter((r):r is CatalogRow=>r.kind==='tag').map(r=>[r.id,r])).values()];
 const toggle=(id:EntityId)=>{
  if(locked||!current)return;
  void run(async()=>{const command=organizeTask(current.task,{tagIds:current.task.tagIds.includes(id)?current.task.tagIds.filter(x=>x!==id):[...current.task.tagIds,id]});if(command)await app.executeFromView(command,current.viewVersion)});
 };
 return <>
  <h4>选择标签</h4>
  {visible&&<Choices tags={tags} selected={task.tagIds} disabled={locked} maxSelected={100} emptyLabel={onFilterTag?'还没有可选的标签':undefined} onToggle={toggle}/>}
  {error?<p role="alert">{error} <button type="button" className="text-link" onClick={()=>setRequest(v=>v+1)}>重新读取</button></p>
   :!current?<p role="status" className={visible?'field-sr-only':undefined}>正在读取标签…</p>:null}
  {(pages.length>1||visible?.nextTag)&&<div className="v3-actions"><small>第 {pages.length} 页 · 含已选标签</small>{pages.length>1&&<button type="button" className="secondary compact" disabled={locked} onClick={()=>setPages(p=>p.slice(0,-1))}>上一页标签</button>}{visible?.nextTag&&<button type="button" className="secondary compact" disabled={locked} onClick={()=>setPages(p=>[...p,visible.nextTag!])}>下一页标签</button>}</div>}
  {task.tagIds.length>=100&&<small>已达到单任务 100 个标签上限。</small>}
  {onFilterTag&&<>{creating?<form className="check-add" onSubmit={e=>{
   e.preventDefault();const value=name.trim();if(locked||!value)return;
   void run(()=>app.executeFromView({type:'tag.create',id:newEntityId(),name:value},version),()=>{setName('');setCreating(false);setPages([undefined])});
  }}><input aria-label="新标签名称" placeholder="标签名称" maxLength={200} value={name} onChange={e=>setName(e.target.value)}/><button type="submit" className="secondary" disabled={locked||!name.trim()}>创建标签</button></form>:<button type="button" className="text-link" disabled={locked} onClick={()=>setCreating(true)}>新建标签</button>}</>}
  <button type="button" className="secondary" onClick={close}>完成</button>
 </>;
}
export function TaskTags({tags,...props}:Props){
 return <Row tags={tags} onFilterTag={props.onFilterTag} action={props.task.status==='pending'?<Popover disabled={props.disabled} label="编辑标签" value={<Plus size={15}/>} chevron={false} triggerClassName="inspector-add-action">{close=><TagPicker {...props} close={close}/>}</Popover>:null}/>;
}
