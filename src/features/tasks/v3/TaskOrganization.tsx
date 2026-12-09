import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {useEffect,useState} from 'react';
import type {FormEvent,ComponentType} from 'react';
import {TaskGroupProperty} from '../TaskDetail.jsx';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {EntityId,Cursor,Command,TaskRow,CatalogRow} from '../../../core/v3/contracts.ts';
import type {BrowseQuery,TaskView} from '../../../core/v3/task-query.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import {organizeTask,newEntityId} from './task-intents.ts';

export type Run=(work:()=>Promise<unknown>,success?:()=>void)=>Promise<boolean>;
export function browseQuery(view:TaskView='all',text='',listId:EntityId|null=null):BrowseQuery{
 const n=new Date(),day=[n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-');
 return {kind:'browse',view,day,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,text,priority:null,listId,tagId:null};
}
type Organization=Awaited<ReturnType<V3Application['taskOrganization']>>;
function LinkedTaskPicker({app,task,version,disabled,onPick}:{app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;onPick:(row:TaskRow,kind:'parent'|'dependency',version:Cursor)=>void}){
 const [text,setText]=useState(''),[kind,setKind]=useState<'parent'|'dependency'>('parent'),[completed,setCompleted]=useState(false);
 const [query,setQuery]=useState<BrowseQuery|null>(null),[token,setToken]=useState<TaskPageToken|null>(null);
 const [result,setResult]=useState<Awaited<ReturnType<V3Application['taskPage']>>|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(!query)return;let active=true;setError('');setResult(null);
  app.taskPage(query,20,token).then(r=>{if(!active)return;if(r.status==='restart'){setToken(null);setQuery({...query});return}setResult(r)}).catch(e=>{if(active)setError(String(e))});
  return()=>{active=false};
 },[app,query,token,version]);
 const search=(e:FormEvent)=>{e.preventDefault();setToken(null);setQuery(browseQuery(completed?'completed':'all',text))};
 return <div className="v3-form">
  <form className="v3-form" onSubmit={search}>
   <label>关系类型<V3Select aria-label="关系类型" value={kind} onValueChange={value=>setKind(value==='parent'?'parent':'dependency')}><V3Option value="parent">父任务</V3Option><V3Option value="dependency">前置任务</V3Option></V3Select></label>
   <label>搜索已完成<input aria-label="搜索已完成关系任务" type="checkbox" checked={completed} onChange={e=>setCompleted(e.target.checked)}/></label>
   <label>搜索关联任务<input aria-label="搜索关联任务" value={text} maxLength={200} onChange={e=>setText(e.target.value)}/></label>
   <button className="secondary" type="submit" disabled={disabled}>查找关联任务</button>
  </form>
  {error&&<p role="alert">{error}</p>}
  {result?.status==='ok'&&<><div aria-label="关联任务候选">{result.rows.filter(r=>r.id!==task.id).map(r=><button className="nav-row" key={r.id} disabled={disabled||result.viewVersion!==version} onClick={()=>onPick(r,kind,result.viewVersion)}>{r.title} · {r.status==='completed'?'已完成':'待办'}</button>)}</div>
   {!result.rows.some(r=>r.id!==task.id)&&<p className="muted">本批没有可选任务</p>}
   {result.next&&<button className="secondary" disabled={disabled} onClick={()=>setToken(result.next)}>继续查找</button>}</>}
 </div>;
}
type Group=CatalogRow&{kind:'section'};
type GroupPage=Awaited<ReturnType<V3Application['taskGroupPage']>>;
const GroupProperty=TaskGroupProperty as unknown as ComponentType<{group:Group|null;groups:Group[];locked:boolean;disabled:boolean;controlLabel:string;onChange:(value:string)=>void;onCreate?:()=>void;onRename?:()=>void}>;
export function TaskGroupEditor({app,task,version,visible,disabled,run,onCatalog}:{app:V3Application;task:TaskRow;version:Cursor;visible:boolean;disabled:boolean;run:Run;onCatalog:(row?:CatalogRow)=>void}){
 const [pages,setPages]=useState<(EntityId|undefined)[]>([undefined]),[retry,setRetry]=useState(0);
 const [result,setResult]=useState<{anchor:EntityId|undefined;retry:number;data:GroupPage}|null>(null),[error,setError]=useState('');
 const anchor=pages.at(-1);
 useEffect(()=>{if(!visible)return;let active=true;setError('');
  app.taskGroupPage(task.id,anchor).then(data=>{if(active)setResult({anchor,retry,data})}).catch(e=>{if(active)setError(String(e))});
  return()=>{active=false};
 },[app,task.id,version,anchor,retry,visible]);
 const displayed=result?.data??null;
 const current=result&&result.anchor===anchor&&result.retry===retry&&displayed?.viewVersion===version?displayed:null;
 const locked=disabled||!current||!!error;
 const group=displayed?.sections.find(r=>r.id===displayed.task.sectionId)??null;
 if(!visible)return null;
 return <div className="v3-detail-group-field">
  {displayed?<GroupProperty group={group} groups={displayed.sections} locked={task.status!=='pending'} disabled={locked} controlLabel="任务分组" onCreate={()=>{if(!locked)onCatalog()}} onRename={group?()=>{if(!locked)onCatalog(group)}:undefined} onChange={value=>{if(locked||!current)return;const target=current.sections.find(r=>r.id===value);if(value&&!target)return;void run(async()=>{const c=organizeTask(current.task,{sectionId:target?.id??null});if(c)await app.executeFromView(c,current.viewVersion)})}}/>:!error&&<p role="status" className="muted">正在读取分组…</p>}
  {!current&&displayed&&!error&&<small className="muted" role="status">正在更新分组…</small>}
  {error&&<p role="alert">{error} <button type="button" className="text-link" onClick={()=>{setPages([undefined]);setRetry(v=>v+1)}}>重新读取分组</button></p>}
  {task.status==='pending'&&(pages.length>1||current?.nextSection)&&<div className="v3-actions"><small>分组目录第 {pages.length} 页</small>{pages.length>1&&<button type="button" className="text-link" disabled={locked} onClick={()=>setPages(p=>p.slice(0,-1))}>上一页分组</button>}{current?.nextSection&&<button type="button" className="text-link" disabled={locked} onClick={()=>setPages(p=>[...p,current.nextSection!])}>下一页分组</button>}</div>}
 </div>;
}
export function TaskOrganizationEditor({app,task,version,disabled,run,onFilterTag}:{app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;run:Run;onFilterTag:(id:EntityId)=>void}){
 const [data,setDataResult]=useState<Organization|null>(null),[error,setError]=useState(''),[tagName,setTagName]=useState('');
 const [tagPages,setTagPages]=useState<(EntityId|undefined)[]>([undefined]);
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;setError('');setLoading(true);
  app.taskOrganization(task.id,tagPages.at(-1)).then(r=>{if(active)setDataResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,task.id,version,tagPages]);
 const locked=disabled||loading||data?.viewVersion!==version;
 const submit=(patch:Partial<Pick<TaskRow,'sectionId'|'parentId'|'tagIds'|'dependsOn'>>)=>{
  if(!data||locked)return;
  void run(async()=>{const c=organizeTask(data.task,patch);if(c)await app.executeFromView(c,data.viewVersion)});
 };
 const createTag=(name:string,clear:()=>void)=>{
  if(locked||!name.trim())return;
  const command:Command={type:'tag.create',id:newEntityId(),name:name.trim()};
  void run(()=>app.executeFromView(command,version),clear);
 };
 if(error)return <div role="alert">{error}<button className="secondary" onClick={()=>setTagPages([undefined])}>重新读取组织关系</button></div>;
 if(!data)return <p className="muted">读取组织关系…</p>;
 const tags=[...new Map([...data.tags,...data.related].filter((r):r is CatalogRow&{kind:'tag'}=>r.kind==='tag').map(r=>[r.id,r])).values()];
 const linked=(id:EntityId)=>data.related.find(r=>r.id===id&&r.kind==='task') as TaskRow|undefined;
 return <section className="v3-form" aria-label="组织关系">
  <h3>组织关系</h3>
  <h3>标签</h3>
  <div className="v3-tag-options">{tags.map(r=><label key={r.id}><input type="checkbox" aria-label={'标签 '+r.name} disabled={locked} checked={task.tagIds.includes(r.id)} onChange={e=>submit({tagIds:e.target.checked?[...task.tagIds,r.id]:task.tagIds.filter(id=>id!==r.id)})}/>{r.name}</label>)}</div>
  <div className="v3-actions"><small>标签目录第 {tagPages.length} 页（含当前已关联）</small>{tagPages.length>1&&<button className="secondary" disabled={locked} onClick={()=>setTagPages(p=>p.slice(0,-1))}>上一页标签</button>}{data.nextTag&&<button className="secondary" disabled={locked} onClick={()=>setTagPages(p=>[...p,data.nextTag!])}>下一页标签</button>}</div>
  {tags.filter(r=>task.tagIds.includes(r.id)).map(r=><button className="secondary" disabled={locked} key={r.id} onClick={()=>onFilterTag(r.id)}>查看标签 {r.name} 的待办</button>)}
  <form className="check-add" onSubmit={e=>{e.preventDefault();createTag(tagName,()=>setTagName(''))}}><input aria-label="新标签名称" maxLength={200} value={tagName} onChange={e=>setTagName(e.target.value)}/><button type="submit" className="secondary" disabled={locked||!tagName.trim()}>创建标签</button></form>
  <h3>父任务</h3>
  {task.parentId?<div className="v3-actions"><span>{linked(task.parentId)?.title??task.parentId}</span><button className="secondary" disabled={locked} onClick={()=>submit({parentId:null})}>移除父任务</button></div>:<small>无父任务</small>}
  <h3>前置任务</h3>
  {task.dependsOn.map(id=><div className="v3-actions" key={id}><span>{linked(id)?.title??id}</span><button className="secondary" disabled={locked} onClick={()=>submit({dependsOn:task.dependsOn.filter(x=>x!==id)})}>移除前置任务</button></div>)}
  <LinkedTaskPicker app={app} task={task} version={version} disabled={locked} onPick={(r,kind,v)=>{
   if(v!==data.viewVersion)return;
   if(kind==='parent')submit({parentId:r.id});else if(!task.dependsOn.includes(r.id))submit({dependsOn:[...task.dependsOn,r.id]});
  }}/>
 </section>;
}
