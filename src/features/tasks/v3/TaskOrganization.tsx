import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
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
export function TaskOrganizationEditor({app,task,version,disabled,run,onFilterTag}:{app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;run:Run;onFilterTag:(id:EntityId)=>void}){
 const [data,setDataResult]=useState<Organization|null>(null),[error,setError]=useState(''),[tagName,setTagName]=useState(''),[sectionName,setSectionName]=useState('');
 const [tagPages,setTagPages]=useState<(EntityId|undefined)[]>([undefined]),[sectionPages,setSectionPages]=useState<(EntityId|undefined)[]>([undefined]);
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;setError('');setLoading(true);
  app.taskOrganization(task.id,tagPages.at(-1),sectionPages.at(-1)).then(r=>{if(active)setDataResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,task.id,version,tagPages,sectionPages]);
 const locked=disabled||loading||data?.viewVersion!==version;
 const submit=(patch:Partial<Pick<TaskRow,'sectionId'|'parentId'|'tagIds'|'dependsOn'>>)=>{
  if(!data||locked)return;
  void run(async()=>{const c=organizeTask(data.task,patch);if(c)await app.executeFromView(c,data.viewVersion)});
 };
 const create=(kind:'tag'|'section',name:string,clear:()=>void)=>{
  if(locked||!name.trim())return;
  const command:Command=kind==='tag'?{type:'tag.create',id:newEntityId(),name:name.trim()}:{type:'section.create',id:newEntityId(),listId:task.listId,name:name.trim()};
  void run(()=>app.executeFromView(command,version),clear);
 };
 if(error)return <div role="alert">{error}<button className="secondary" onClick={()=>{setTagPages([undefined]);setSectionPages([undefined])}}>重新读取组织关系</button></div>;
 if(!data)return <p className="muted">读取组织关系…</p>;
 const tags=[...new Map([...data.tags,...data.related].filter((r):r is CatalogRow&{kind:'tag'}=>r.kind==='tag').map(r=>[r.id,r])).values()];
 const sections=[...new Map([...data.sections,...data.related].filter((r):r is CatalogRow&{kind:'section'}=>r.kind==='section'&&r.listId===task.listId).map(r=>[r.id,r])).values()];
 const linked=(id:EntityId)=>data.related.find(r=>r.id===id&&r.kind==='task') as TaskRow|undefined;
 return <section className="v3-form" aria-label="组织关系">
  <h3>组织关系</h3>
  <label>分组<V3Select aria-label="任务分组" disabled={locked} value={task.sectionId??''} onValueChange={value=>submit({sectionId:sections.find(r=>r.id===value)?.id??null})}><V3Option value="">无分组</V3Option>{sections.map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
  <div className="v3-actions"><small>分组目录第 {sectionPages.length} 页（含当前已关联）</small>{sectionPages.length>1&&<button className="secondary" disabled={locked} onClick={()=>setSectionPages(p=>p.slice(0,-1))}>上一页分组</button>}{data.nextSection&&<button className="secondary" disabled={locked} onClick={()=>setSectionPages(p=>[...p,data.nextSection!])}>下一页分组</button>}</div>
  <form className="check-add" onSubmit={e=>{e.preventDefault();create('section',sectionName,()=>setSectionName(''))}}><input aria-label="新分组名称" maxLength={200} value={sectionName} onChange={e=>setSectionName(e.target.value)}/><button type="submit" className="secondary" disabled={locked||!sectionName.trim()}>创建分组</button></form>
  <h3>标签</h3>
  <div className="v3-tag-options">{tags.map(r=><label key={r.id}><input type="checkbox" aria-label={'标签 '+r.name} disabled={locked} checked={task.tagIds.includes(r.id)} onChange={e=>submit({tagIds:e.target.checked?[...task.tagIds,r.id]:task.tagIds.filter(id=>id!==r.id)})}/>{r.name}</label>)}</div>
  <div className="v3-actions"><small>标签目录第 {tagPages.length} 页（含当前已关联）</small>{tagPages.length>1&&<button className="secondary" disabled={locked} onClick={()=>setTagPages(p=>p.slice(0,-1))}>上一页标签</button>}{data.nextTag&&<button className="secondary" disabled={locked} onClick={()=>setTagPages(p=>[...p,data.nextTag!])}>下一页标签</button>}</div>
  {tags.filter(r=>task.tagIds.includes(r.id)).map(r=><button className="secondary" disabled={locked} key={r.id} onClick={()=>onFilterTag(r.id)}>查看标签 {r.name} 的待办</button>)}
  <form className="check-add" onSubmit={e=>{e.preventDefault();create('tag',tagName,()=>setTagName(''))}}><input aria-label="新标签名称" maxLength={200} value={tagName} onChange={e=>setTagName(e.target.value)}/><button type="submit" className="secondary" disabled={locked||!tagName.trim()}>创建标签</button></form>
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
