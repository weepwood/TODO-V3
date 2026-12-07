import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {useEffect,useState} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Cursor,EntityId,SmartFilter,SmartListRow} from '../../../core/v3/contracts.ts';
import {canonical,smartViews} from '../../../core/v3/contracts.ts';
import type {Run} from './TaskOrganization.tsx';
import {newEntityId,priorityFromInput} from './task-intents.ts';
type Page=Awaited<ReturnType<V3Application['smartLists']>>;
const blank:SmartFilter={view:'all',text:'',priority:null,listId:null,tagId:null};
const names=['全部待办','今天','最近七天','过期','随时','已完成','重复任务'];
export function SmartLists({app,version,busy,run,onChoose,onDirty}:{app:V3Application;version:Cursor;busy:boolean;run:Run;onChoose:(row:SmartListRow)=>void;onDirty:(dirty:boolean)=>void}){
 const [data,setPageResult]=useState<Page|null>(null),[anchors,setAnchors]=useState<(EntityId|undefined)[]>([undefined]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [base,setBase]=useState<SmartListRow|null>(null),[name,setName]=useState(''),[filter,setFilter]=useState<SmartFilter>(blank);
 const dirty=name!== (base?.name??'')||canonical(filter)!==canonical(base?.filter??blank);
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty]);
 const reset=(row:SmartListRow|null)=>{setBase(row);setName(row?.name??'');setFilter(row?.filter??blank)};
 useEffect(()=>{let active=true;setLoading(true);setError('');app.smartLists(anchors.at(-1)).then(p=>{if(active)setPageResult(p)}).catch(e=>{if(active){setPageResult(null);setError(String(e))}}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[app,version,anchors]);
 const locked=busy||loading||!!error||data?.viewVersion!==version;
 const current=base&&data?.rows.find(r=>r.id===base.id),stale=base!==null&&(!current||canonical(base)!==canonical(current));
 const catalog=(kind:'list'|'tag',selected:EntityId|null)=>[...new Map([...(kind==='list'?data?.lists??[]:data?.tags??[]),...data?.related??[]].filter(r=>r.kind===kind).map(r=>[r.id,r])).values()].filter(r=>r.kind===kind).map(r=>({id:r.id,name:'name' in r?r.name:r.id,selected:r.id===selected}));
 const choose=(row:SmartListRow|null)=>{if(!dirty||window.confirm('放弃未保存的智能清单编辑？'))reset(row)};
 return <section className="v3-form" aria-label="智能清单"><h1>智能清单</h1>
  <p className="muted">筛选定义随账号同步；时间条件按设备当前日期和时区计算。</p>
  {error&&<p role="alert">{error}</p>}
  {data?.rows.map(row=><div className="v3-history-row" key={row.id}><button className="nav-row" disabled={locked||row.archived} onClick={()=>onChoose(row)}>{row.name}</button><button className="secondary" disabled={locked} onClick={()=>choose(row)}>编辑 {row.name}</button><button className="secondary" disabled={locked||dirty} onClick={()=>void run(()=>app.executeFromView({type:'smart-list.edit',id:row.id,baseRevision:row.revision,name:row.name,filter:row.filter,archived:!row.archived},data.viewVersion),()=>{if(base?.id===row.id)reset(null)})}>{row.archived?'恢复':'归档'} {row.name}</button></div>)}
  <div className="v3-actions"><button className="secondary" disabled={locked||dirty||anchors.length===1} onClick={()=>{reset(null);setAnchors(a=>a.slice(0,-1))}}>上一页智能清单</button><button className="secondary" disabled={locked||dirty||!data?.next} onClick={()=>{reset(null);setAnchors(a=>[...a,data!.next!])}}>下一页智能清单</button><button className="secondary" disabled={locked} onClick={()=>choose(null)}>新建智能清单</button></div>
  {stale&&<p role="alert">当前智能清单已变化，保留草稿。<button className="secondary" disabled={locked} onClick={()=>choose(current??null)}>载入当前定义</button></p>}
  <form className="v3-form" onSubmit={e=>{e.preventDefault();if(!data||locked||stale)return;void run(()=>app.executeFromView(base?{type:'smart-list.edit',id:base.id,baseRevision:base.revision,name:name.trim(),filter,archived:base.archived}:{type:'smart-list.create',id:newEntityId(),name:name.trim(),filter},data.viewVersion),()=>reset(null))}}>
   <label>名称<input aria-label="智能清单名称" value={name} maxLength={200} onChange={e=>setName(e.target.value)}/></label>
   <label>任务范围<V3Select aria-label="智能任务范围" value={filter.view} onValueChange={value=>setFilter(f=>({...f,view:value as SmartFilter['view']}))}>{smartViews.map((v,i)=><V3Option key={v} value={v}>{names[i]}</V3Option>)}</V3Select></label>
   <label>关键词<input aria-label="智能关键词" maxLength={200} value={filter.text} onChange={e=>setFilter(f=>({...f,text:e.target.value}))}/></label>
   <label>优先级<V3Select aria-label="智能优先级" value={filter.priority??''} onValueChange={value=>setFilter(f=>({...f,priority:value===''?null:priorityFromInput(value)}))}><V3Option value="">全部</V3Option>{[0,1,2,3].map(n=><V3Option key={n} value={n}>{['无','低','中','高'][n]}</V3Option>)}</V3Select></label>
   <label>清单<V3Select aria-label="智能所属清单" value={filter.listId??''} onValueChange={value=>setFilter(f=>({...f,listId:(value||null) as EntityId|null}))}><V3Option value="">全部</V3Option>{catalog('list',filter.listId).map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
   <label>标签<V3Select aria-label="智能标签" value={filter.tagId??''} onValueChange={value=>setFilter(f=>({...f,tagId:(value||null) as EntityId|null}))}><V3Option value="">全部</V3Option>{catalog('tag',filter.tagId).map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
   {(data?.listsTruncated||data?.tagsTruncated)&&<small>创建时仅提供首 100 个清单和标签；已有引用始终保留。</small>}
   <button className="primary" disabled={locked||stale||!name.trim()||!dirty}>保存智能清单</button>
  </form>
 </section>
}
