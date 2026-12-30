import {TASK_NOTES_LIMIT} from '../../../core/v3/contracts.ts';
import {textFeedback,checklistFeedback} from '../../../core/v3/form-validation.ts';
import {useState,useEffect,useLayoutEffect,useRef} from 'react';
import type {Cursor,EntityId,ListRow,TemplateRow,Priority} from '../../../core/v3/contracts.ts';
import {validateBundle,BUNDLE_TASK_LIMIT,BUNDLE_LIMIT,serializeBundleTemplate,readBundleTemplateFile} from '../../../core/v3/bundle-template.ts';
import type {BundleTemplate,BundleNode,BundleInput,BundlePreview} from '../../../core/v3/bundle-template.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {newEntityId} from './task-intents.ts';
import type {Run} from './TaskOrganization.tsx';

type Model=Awaited<ReturnType<V3Application['bundleTemplateModel']>>;
type Props={app:V3Application;version:Cursor;today:string;lists:ListRow[];templates:TemplateRow[];disabled:boolean;run:Run;onDirty:(id:string,dirty:boolean)=>void};
type Edit={app:V3Application;version:Cursor;value:BundleTemplate;selected:EntityId};
type Instance={app:V3Application;version:Cursor;input:BundleInput;preview:BundlePreview|null};
const emptyNode=():BundleNode=>({key:newEntityId(),title:'',notes:'',priority:0,durationMinutes:30,points:0,dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[]});
const entityCount=(b:BundleTemplate)=>b.nodes.reduce((n,row)=>n+1+row.checklist.length,0);

export function BundleTemplates({app,version,today,lists,templates,disabled,run,onDirty}:Props){
 const [open,setOpen]=useState(false),[model,setModel]=useState<{app:V3Application;value:Model}|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [edit,setEdit]=useState<Edit|null>(null),[instance,setInstance]=useState<Instance|null>(null),[source,setSource]=useState(''),[reading,setReading]=useState(false),[saving,setSaving]=useState(false);
 const [catalog,setCatalog]=useState<{app:V3Application;version:Cursor;rows:ListRow[];more:boolean}|null>(null),[catalogBusy,setCatalogBusy]=useState(false),[catalogError,setCatalogError]=useState('');
 const fileInput=useRef<HTMLInputElement>(null),[fileError,setFileError]=useState('');
 const current=useRef({app,version,instance,edit});current.current={app,version,instance,edit};
 const dirty=!!edit||!!instance||saving;
 useLayoutEffect(()=>{onDirty('bundle-templates',dirty);return()=>onDirty('bundle-templates',false)},[dirty,onDirty]);
 useEffect(()=>{setEdit(null);setInstance(null);setModel(null);setCatalog(null);setError('')},[app]);
 useEffect(()=>{setFileError('')},[app,version,open]);
 useEffect(()=>{if(!open)return;let active=true;setReading(true);setError('');
  app.bundleTemplateModel(version).then(value=>{if(active)setModel({app,value})}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setReading(false)});
  return()=>{active=false}
 },[app,version,open,retry]);
 const data=model?.app===app?model.value:null,ready=!!data&&data.viewVersion===version&&!reading&&!disabled;
 const stale=!!edit&&(edit.app!==app||edit.version!==version)||!!instance&&(instance.app!==app||instance.version!==version);
 const locked=!ready||stale||saving;
 const draft=edit?.app===app?edit:null,active=instance?.app===app?instance:null;
 const node=draft?.value.nodes.find(n=>n.key===draft.selected);
 const patch=(changes:Partial<BundleNode>)=>setEdit(e=>e?{...e,value:{...e.value,nodes:e.value.nodes.map(n=>n.key===e.selected?{...n,...changes}:n)}}:e);
 const add=(n:BundleNode)=>setEdit(e=>e&&e.value.nodes.length<BUNDLE_TASK_LIMIT?{...e,selected:n.key,value:{...e.value,nodes:[...e.value.nodes,n]}}:e);
 const begin=(b?:BundleTemplate)=>{const nodes=b?.nodes??[emptyNode(),emptyNode()];setEdit({app,version,value:b?structuredClone(b):{id:newEntityId(),name:'',nodes},selected:nodes[0].key});setSource('');setError('');setFileError('')};
 const canAdd=ready&&!dirty&&data.rows.length<BUNDLE_LIMIT;
 const importFile=async(file:File)=>{
  if(!canAdd)return;
  setSaving(true);setFileError('');
  try{
   const copy=await readBundleTemplateFile(file,data,newEntityId());
   if(current.current.app!==app)return;
   if(current.current.version!==version)throw Error('数据版本已变化，请重新导入');
   begin(copy);
  }catch(e){if(current.current.app===app)setFileError(String(e))}
  finally{setSaving(false)}
 };
 const exportFile=(b:BundleTemplate)=>{
  if(!ready||dirty)return;
  setFileError('');
  try{
   const text=serializeBundleTemplate(b,data.workspaceId);
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
   link.download='todo-v3-bundle-template.json';
   try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(link.href),1000)}
  }catch(e){setFileError(String(e))}
 };
 const beginInstance=(b:BundleTemplate)=>{setInstance({app,version,input:{templateId:b.id,listId:lists[0]?.id??'' as EntityId,anchor:today,project:''},preview:null});setCatalog(null);setCatalogError('');setError('')};
 useEffect(()=>{if(!active)return;let valid=true;setCatalogBusy(true);
  app.listCatalog('list',101).then(async rows=>{if(await app.catalogVersion()!==version)throw Error('清单版本已变化');if(valid)setCatalog({app,version,rows:rows.slice(0,100).filter((r):r is ListRow=>r.kind==='list'),more:rows.length>100})}).catch(e=>{if(valid)setCatalogError(String(e))}).finally(()=>{if(valid)setCatalogBusy(false)});
  return()=>{valid=false};
 },[app,active?.input.templateId,version]);
 const available=Array.from(new Map([...lists,...(catalog?.app===app&&catalog.version===version?catalog.rows:[])].map(l=>[l.id,l])).values());
 const moreLists=async()=>{if(!catalog||locked||catalogBusy||!catalog.rows.length)return;setCatalogBusy(true);try{
  const rows=await app.listCatalog('list',101,catalog.rows.at(-1)!.id);if(await app.catalogVersion()!==version)throw Error('清单版本已变化');
  if(current.current.app===app&&current.current.version===version&&current.current.instance)setCatalog({...catalog,rows:[...catalog.rows,...rows.slice(0,100).filter((r):r is ListRow=>r.kind==='list')],more:rows.length>100})
 }catch(e){setCatalogError(String(e))}finally{setCatalogBusy(false)}};
 const changeInput=(p:Partial<BundleInput>)=>setInstance(i=>i?{...i,input:{...i.input,...p},preview:null}:i);
 const projectError=active&&textFeedback('项目变量',active.input.project,200);
 let validation='';
 if(draft)try{validateBundle(draft.value)}catch(e){
  // Surface the field to fix without silently clipping the text on input.
  validation=textFeedback('组合名称',draft.value.name,200);
  for(const [index,n] of draft.value.nodes.entries()){
   if(validation)break;
   const issue=textFeedback('任务标题',n.title,1000)||textFeedback('备注',n.notes,TASK_NOTES_LIMIT)||checklistFeedback(n.checklist);
   if(issue)validation='第 '+(index+1)+' 个任务的'+issue;
  }
  validation ||= String((e as Error).message);
 }
 const save=async(b:BundleTemplate|null,id:EntityId)=>{setSaving(true);setError('');try{await run(()=>app.saveBundleTemplate(id,b,version),()=>{if(current.current.app===app){setEdit(null);setModel(null);setRetry(n=>n+1)}})}finally{setSaving(false)}};
 const preview=async()=>{if(!active||locked||projectError)return;setSaving(true);setError('');const request=active;try{
  const p=await app.previewBundle(request.input,request.version);
  if(current.current.instance===request&&current.current.app===app&&current.current.version===version)setInstance({...request,preview:p})
 }catch(e){setError(String(e))}finally{setSaving(false)}};
 const create=async()=>{if(!active?.preview||locked)return;setSaving(true);setError('');try{await run(()=>app.executeBundle(active.input,active.preview!,active.version),()=>setInstance(null))}finally{setSaving(false)}};
 const refName=(id:EntityId)=>draft?.value.nodes.find(n=>n.key===id)?.title||'未命名任务';
 return <details className="review-section" onToggle={e=>{if(!e.currentTarget.open&&dirty){e.currentTarget.open=true;return}setOpen(e.currentTarget.open)}}>
  <summary>多任务组合模板</summary><p className="muted small">组合模板仅存本机。每组 2–20 项任务，含检查项最多 50 个实体。按基准日偏移自然日，支持父子和前置依赖。创建后整组进入待同步队列，仍需服务端确认。</p>
  <div className="workspace-actions">
   <button type="button" className="secondary compact" disabled={!canAdd} onClick={()=>begin()}>新建组合模板</button>
   <button type="button" className="secondary compact" disabled={!canAdd} onClick={()=>fileInput.current?.click()}>导入组合模板</button>
   <input hidden type="file" accept=".json,application/json" aria-label="组合模板文件" ref={fileInput} disabled={!canAdd} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void importFile(file)}}/>
  </div>
  <p className="muted small">每次导出一份明文 JSON，请妥善保管。导入后先核对草稿，保存为新副本。含标签的模板仅限原工作空间。</p>
  {fileError&&<p role="alert">{fileError}</p>}
  {open&&!ready&&!error&&<small role="status">正在读取组合模板…</small>}
  {error&&<p role="alert">{error} <button type="button" className="text-link" onClick={()=>setRetry(n=>n+1)}>重试</button></p>}
  {ready&&!data.rows.length&&!dirty&&<p className="muted small">暂无组合模板。</p>}
  {data?.rows.map(b=><div className="record-row" key={b.id}><div><strong>{b.name}</strong><small> · {b.nodes.length} 项任务 · {entityCount(b)} 个实体</small></div><div className="workspace-actions">
   <button type="button" className="primary compact" disabled={!ready||dirty} onClick={()=>beginInstance(b)}>配置组合实例</button>
   <button type="button" className="secondary compact" disabled={!ready||dirty} onClick={()=>begin(b)}>编辑组合</button>
   <button type="button" className="secondary compact" disabled={!ready||dirty} onClick={()=>exportFile(b)}>导出组合模板</button>
   <button type="button" className="text-link" disabled={!ready||dirty} onClick={()=>{if(confirm('删除该组合定义？已经生成的任务不受影响。'))void save(null,b.id)}}>删除组合</button>
  </div></div>)}
  {draft&&node&&<div className="v3-form">
   <label>组合名称<input aria-label="组合模板名称" disabled={locked} value={draft.value.name} onChange={e=>setEdit({...draft,value:{...draft.value,name:e.target.value}})}/></label>
   <div className="workspace-actions"><V3Select aria-label="编辑组合任务" value={draft.selected} disabled={locked} onValueChange={id=>setEdit({...draft,selected:id as EntityId})}>{draft.value.nodes.map((n,i)=><V3Option key={n.key} value={n.key}>{i+1}. {n.title||'未命名任务'}</V3Option>)}</V3Select><button type="button" className="secondary compact" disabled={locked||draft.value.nodes.length>=BUNDLE_TASK_LIMIT} onClick={()=>add(emptyNode())}>添加任务</button><button type="button" className="secondary compact" disabled={locked||draft.value.nodes.length<=2} onClick={()=>{if(draft.value.nodes.some(n=>n.parent===node.key||n.dependencies.includes(node.key))&&!confirm('移除该任务及指向它的组合关系？'))return;const nodes=draft.value.nodes.filter(n=>n.key!==node.key).map(n=>({...n,parent:n.parent===node.key?null:n.parent,dependencies:n.dependencies.filter(id=>id!==node.key)}));setEdit({...draft,value:{...draft.value,nodes},selected:nodes[0].key})}}>移除当前任务</button></div>
   <div className="workspace-actions"><V3Select aria-label="复制单任务模板" value={source} disabled={locked} onValueChange={setSource}><V3Option value="">从本页单任务模板复制</V3Option>{templates.filter(t=>!t.archived).map(t=><V3Option key={t.id} value={t.id}>{t.name}</V3Option>)}</V3Select><button type="button" className="secondary compact" disabled={locked||!source||draft.value.nodes.length>=BUNDLE_TASK_LIMIT} onClick={()=>{const t=templates.find(t=>t.id===source&&!t.archived);if(t){add({...emptyNode(),title:t.title,notes:t.notes,priority:t.priority,durationMinutes:t.durationMinutes,points:t.points,tagIds:[...(t.content?.tagIds??[])],checklist:[...(t.content?.checklist??[])]});setSource('')}}}>复制为组合任务</button></div>
   <small>复制标题、备注、优先级、预计时长、积分、标签及检查项；不继承单任务模板的执行周期、目标清单。</small>
   <label>任务标题<input aria-label="组合任务标题" disabled={locked} value={node.title} onChange={e=>patch({title:e.target.value})}/></label>
   <label>备注<textarea aria-label="组合任务备注" disabled={locked} value={node.notes} onChange={e=>patch({notes:e.target.value})}/></label>
   <small>标题、备注、检查项支持 <code>{'{{项目}}、{{日期}}、{{清单}}'}</code>；日期为每项实际计划日。</small>
   <label>计划日偏移（天）<input type="number" aria-label="组合计划日偏移" min={-365} max={365} step={1} disabled={locked} value={Number.isNaN(node.dayOffset)?'':node.dayOffset} onChange={e=>patch({dayOffset:e.target.valueAsNumber})}/></label>
   <label>截止日偏移（可空）<input type="number" aria-label="组合截止日偏移" min={-365} max={365} step={1} disabled={locked} value={node.deadlineOffset===null||Number.isNaN(node.deadlineOffset)?'':node.deadlineOffset} onChange={e=>patch({deadlineOffset:e.target.value===''?null:e.target.valueAsNumber})}/></label>
   <label>预计分钟<input type="number" aria-label="组合任务预计分钟" min={1} max={10080} disabled={locked} value={Number.isNaN(node.durationMinutes)?'':node.durationMinutes} onChange={e=>patch({durationMinutes:e.target.valueAsNumber})}/></label>
   <label>优先级<V3Select aria-label="组合任务优先级" value={String(node.priority)} disabled={locked} onValueChange={v=>patch({priority:Number(v) as Priority})}>{[0,1,2,3].map((v,i)=><V3Option key={v} value={String(v)}>{['无','低','中','高'][i]}</V3Option>)}</V3Select></label>
   <label>积分<input type="number" aria-label="组合任务积分" min={-99999} max={99999} disabled={locked} value={Number.isNaN(node.points)?'':node.points} onChange={e=>patch({points:e.target.valueAsNumber})}/></label>
   <label>父任务<V3Select aria-label="组合父任务" value={node.parent??''} disabled={locked} onValueChange={v=>patch({parent:v?v as EntityId:null})}><V3Option value="">无父任务</V3Option>{draft.value.nodes.filter(n=>n.key!==node.key).map(n=><V3Option key={n.key} value={n.key}>{refName(n.key)}</V3Option>)}</V3Select></label>
   <fieldset disabled={locked}><legend>前置依赖</legend>{draft.value.nodes.filter(n=>n.key!==node.key).map(n=><label key={n.key}><input type="checkbox" aria-label={'依赖 '+refName(n.key)} checked={node.dependencies.includes(n.key)} onChange={e=>patch({dependencies:e.target.checked?[...node.dependencies,n.key]:node.dependencies.filter(id=>id!==n.key)})}/>{refName(n.key)}</label>)}</fieldset>
   <label>检查项（每行一项）<textarea key={node.key} aria-label="组合任务检查项" disabled={locked} defaultValue={node.checklist.join('\n')} onChange={e=>patch({checklist:e.target.value.split('\n').map(v=>v.trim()).filter(Boolean)})}/></label>
   {node.tagIds.length>0&&<div className="workspace-actions">{node.tagIds.map(id=><button key={id} type="button" className="secondary compact" disabled={locked} onClick={()=>patch({tagIds:node.tagIds.filter(t=>t!==id)})}>移除标签 {data?.tags[id]??id.slice(0,8)}</button>)}</div>}
   <small>{draft.value.nodes.length} 项任务 · {entityCount(draft.value)}/50 个实体</small>
   {validation&&<small role="status">{validation}</small>}
   {stale&&<p role="alert">数据版本已变化，请取消后重新打开，草稿未写入。</p>}
   <div className="workspace-actions"><button type="button" className="secondary" disabled={saving} onClick={()=>setEdit(null)}>取消编辑组合</button><button type="button" className="primary" disabled={locked||!!validation} onClick={()=>void save(draft.value,draft.value.id)}>保存组合模板</button></div>
  </div>}
  {active&&<div className="v3-form">
   <h4>配置组合实例</h4>
   <label>目标清单<V3Select aria-label="组合目标清单" value={active.input.listId} disabled={locked} onValueChange={v=>changeInput({listId:v as EntityId})}>{available.map(l=><V3Option key={l.id} value={l.id}>{l.name}</V3Option>)}</V3Select></label>
   {catalog?.more&&<button type="button" className="secondary compact" disabled={locked||catalogBusy} onClick={()=>void moreLists()}>更多目标清单</button>}{catalogError&&<p role="alert">{catalogError}</p>}
   <label>基准日期<input aria-label="组合基准日期" type="date" disabled={locked} value={active.input.anchor} onChange={e=>changeInput({anchor:e.target.value})}/></label>
   <label>项目变量<input aria-label="组合项目变量" disabled={locked} value={active.input.project} onChange={e=>changeInput({project:e.target.value})}/></label>
   {projectError&&<p role="alert">{projectError}</p>}
   {stale&&<p role="alert">数据版本已变化，请取消后重新配置。</p>}
   <button type="button" className="secondary compact" disabled={locked||!!projectError||!active.input.listId||!civilDay(active.input.anchor)} onClick={()=>void preview()}>预览组合实例</button>
   {active.preview&&<><small>{active.preview.rows.length} 项任务 · {active.preview.entityCount} 个实体 · 预计 {active.preview.totalMinutes} 分钟 · {active.preview.listName}</small>
    <div className="review-rows">{active.preview.rows.map(n=><div className="record-row" key={n.key}><div><strong>{n.title}</strong><small> · {n.date}{n.deadlineDate?' → 截止 '+n.deadlineDate:''} · {n.durationMinutes} 分钟</small>{n.parent&&<small> · 父任务：{active.preview!.rows.find(t=>t.key===n.parent)?.title}</small>}{n.dependencies.length>0&&<small> · 依赖：{n.dependencies.map(id=>active.preview!.rows.find(t=>t.key===id)?.title).join('、')}</small>}{n.checklist.length>0&&<ul>{n.checklist.map((t,i)=><li key={i}>{t}</li>)}</ul>}{n.notes&&<small>{n.notes}</small>}</div></div>)}</div></>}
   <div className="workspace-actions"><button type="button" className="secondary" disabled={saving} onClick={()=>setInstance(null)}>取消组合实例</button><button type="button" className="primary" disabled={locked||!active.preview} onClick={()=>void create()}>确认创建整组任务</button></div>
  </div>}
 </details>;
}
