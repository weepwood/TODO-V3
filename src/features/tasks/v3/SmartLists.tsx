import {Filter,Plus,MoreHorizontal} from 'lucide-react';
import {Menu} from '../../../ui.jsx';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';
import {useDialogPresence} from '../../../design-system/useDialogPresence.js';
import {WorkspaceState} from './WorkspaceState.tsx';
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
export function SmartLists({app,version,busy,run,onChoose,onDirty,createRequested,onCreateConsumed}:{createRequested:boolean;onCreateConsumed:()=>void;app:V3Application;version:Cursor;busy:boolean;run:Run;onChoose:(row:SmartListRow)=>void;onDirty:(dirty:boolean)=>void}){
 const [data,setPageResult]=useState<Page|null>(null),[anchors,setAnchors]=useState<(EntityId|undefined)[]>([undefined]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0),[editing,setEditing]=useState(false);
 const presence=useDialogPresence(editing,{requireMount:true});
 const [base,setBase]=useState<SmartListRow|null>(null),[name,setName]=useState(''),[filter,setFilter]=useState<SmartFilter>(blank);
 const dirty=name!== (base?.name??'')||canonical(filter)!==canonical(base?.filter??blank);
 useEffect(()=>{onDirty(editing&&dirty);return()=>onDirty(false)},[editing,dirty,onDirty]);
 const reset=(row:SmartListRow|null)=>{setBase(row);setName(row?.name??'');setFilter(row?.filter??blank)};
 useEffect(()=>{let active=true;setLoading(true);setError('');app.smartLists(anchors.at(-1)).then(p=>{if(active)setPageResult(p)}).catch(e=>{if(active){setError(String(e))}}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[app,version,anchors,retry]);
 const locked=busy||loading||!!error||data?.viewVersion!==version;
 const current=base&&data?.rows.find(r=>r.id===base.id),stale=base!==null&&(!current||canonical(base)!==canonical(current));
 const catalog=(kind:'list'|'tag',selected:EntityId|null)=>[...new Map([...(kind==='list'?data?.lists??[]:data?.tags??[]),...data?.related??[]].filter(r=>r.kind===kind).map(r=>[r.id,r])).values()].filter(r=>r.kind===kind).map(r=>({id:r.id,name:'name' in r?r.name:r.id,selected:r.id===selected}));
 const choose=(row:SmartListRow|null)=>{if(!editing||!dirty||window.confirm('放弃未保存的智能清单编辑？')){reset(row);setEditing(true)}};
 useEffect(()=>{if(createRequested&&!locked&&!editing){reset(null);setEditing(true);onCreateConsumed()}},[createRequested,locked,editing,onCreateConsumed]);
 const close=()=>{if(!busy&&(!dirty||window.confirm('放弃未保存的智能清单编辑？')))setEditing(false)};
 const describe=(row:SmartListRow)=>[names[smartViews.indexOf(row.filter.view)],row.filter.text&&'关键词：'+row.filter.text,row.filter.priority!==null&&['无优先级','低优先级','中优先级','高优先级'][row.filter.priority],row.filter.listId&&'清单：'+(catalog('list',row.filter.listId).find(r=>r.selected)?.name??'已引用清单'),row.filter.tagId&&'标签：'+(catalog('tag',row.filter.tagId).find(r=>r.selected)?.name??'已引用标签')].filter(Boolean).join(' · ');
 return <section className="v3-smart-workspace" aria-label="智能清单"><header className="v3-life-heading"><h2>智能清单</h2>{data&&<span className="v3-refresh-status" role="status">{loading&&!error?'正在更新':''}</span>}<button className="primary" disabled={locked||editing} onClick={()=>choose(null)}><Plus size={16}/>新建智能清单</button></header>
 <details className="v3-analysis-notes"><summary>智能清单如何工作</summary><p>筛选定义随账号同步；时间条件按设备当前日期和时区计算。</p></details>
 {error?<WorkspaceState kind="error" title="读取智能清单失败" hint={error+(data?' · 保留上次结果，暂不可编辑':'')} onRetry={()=>setRetry(n=>n+1)}/>:loading&&!data&&<WorkspaceState kind="loading" title="正在读取智能清单"/>}
 {data?.rows.map(row=><article className="v3-smart-card" key={row.id}><div className="v3-smart-card-icon" aria-hidden="true"><Filter size={18}/></div><div className="v3-smart-card-main">{row.archived?<strong className="v3-card-title">{row.name}</strong>:<button className="v3-card-title v3-smart-name" disabled={locked} onClick={()=>onChoose(row)}>{row.name}</button>}<small>{describe(row)}</small>{row.archived&&<small>已归档</small>}</div><div className="v3-card-actions"><button className="secondary compact" disabled={locked||editing} aria-label={'编辑 '+row.name} onClick={()=>choose(row)}>编辑</button><Menu open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined} trigger={<button className="icon-button" disabled={locked||editing} aria-label={'智能清单操作 '+row.name}><MoreHorizontal size={18}/></button>} items={[{label:(row.archived?'恢复':'归档')+' '+row.name,run:()=>void run(()=>app.executeFromView({type:'smart-list.edit',id:row.id,baseRevision:row.revision,name:row.name,filter:row.filter,archived:!row.archived},data.viewVersion))}]}/></div></article>)}
 {data&&!loading&&!error&&!data.rows.length&&<WorkspaceState kind="empty" title="暂无智能清单" hint="保存常用筛选条件，以后直接打开即可。" icon={Filter}/>}
 {data&&(anchors.length>1||data.next)&&<div className="v3-pagination"><button className="secondary" disabled={locked||editing||anchors.length===1} onClick={()=>setAnchors(a=>a.slice(0,-1))}>上一页智能清单</button><small>第 {anchors.length} 页</small><button className="secondary" disabled={locked||editing||!data.next} onClick={()=>setAnchors(a=>[...a,data.next!])}>下一页智能清单</button></div>}
 {presence.present&&<Modal description={undefined} onCloseAutoFocus={undefined} open={editing} title={base?'编辑智能清单':'新建智能清单'} className="v3-smart-editor form-layout-dialog" onClose={close} onExited={presence.onExited} onPresented={presence.onPresented}>
 <form className="v3-form" onSubmit={e=>{e.preventDefault();if(!editing||!data||locked||stale||!name.trim()||!dirty)return;void run(()=>app.executeFromView(base?{type:'smart-list.edit',id:base.id,baseRevision:base.revision,name:name.trim(),filter,archived:base.archived}:{type:'smart-list.create',id:newEntityId(),name:name.trim(),filter},data.viewVersion),()=>setEditing(false))}}>
   <div className="dialog-body">
   {stale&&<p role="alert">当前智能清单已变化，保留草稿。<button type="button" className="secondary" disabled={locked} onClick={()=>choose(current??null)}>载入当前定义</button></p>}
   <label>名称<input aria-label="智能清单名称" value={name} maxLength={200} onChange={e=>setName(e.target.value)}/></label>
   <label>任务范围<V3Select aria-label="智能任务范围" value={filter.view} onValueChange={value=>setFilter(f=>({...f,view:value as SmartFilter['view']}))}>{smartViews.map((v,i)=><V3Option key={v} value={v}>{names[i]}</V3Option>)}</V3Select></label>
   <label>关键词<input aria-label="智能关键词" maxLength={200} value={filter.text} onChange={e=>setFilter(f=>({...f,text:e.target.value}))}/></label>
   <label>优先级<V3Select aria-label="智能优先级" value={filter.priority??''} onValueChange={value=>setFilter(f=>({...f,priority:value===''?null:priorityFromInput(value)}))}><V3Option value="">全部</V3Option>{[0,1,2,3].map(n=><V3Option key={n} value={n}>{['无','低','中','高'][n]}</V3Option>)}</V3Select></label>
   <label>清单<V3Select aria-label="智能所属清单" value={filter.listId??''} onValueChange={value=>setFilter(f=>({...f,listId:(value||null) as EntityId|null}))}><V3Option value="">全部</V3Option>{catalog('list',filter.listId).map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
   <label>标签<V3Select aria-label="智能标签" value={filter.tagId??''} onValueChange={value=>setFilter(f=>({...f,tagId:(value||null) as EntityId|null}))}><V3Option value="">全部</V3Option>{catalog('tag',filter.tagId).map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
   {(data?.listsTruncated||data?.tagsTruncated)&&<small>创建时仅提供首 100 个清单和标签；已有引用始终保留。</small>}
   </div><div className="dialog-actions"><button type="button" className="secondary" disabled={busy||!editing} onClick={close}>取消</button><button type="submit" className="primary" disabled={!editing||locked||stale||!name.trim()||!dirty}>保存智能清单</button></div>
  </form></Modal>}
 </section>
}
