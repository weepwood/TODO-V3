import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {ActivityTimeline} from '../../../components/ActivityTimeline.jsx';
import {ChildTasks} from '../../../components/ChildTasks.jsx';
import {DndContext,closestCenter,PointerSensor,KeyboardSensor,useSensor,useSensors} from '@dnd-kit/core';
import {CSS} from '@dnd-kit/utilities';
import {GripVertical,ArrowUp,ArrowDown,Trash2,MoreHorizontal} from 'lucide-react';
import {useSortable,SortableContext,verticalListSortingStrategy,sortableKeyboardCoordinates} from '@dnd-kit/sortable';
import {ChecklistRow} from '../../../components/ChecklistRow.jsx';
import {EditableText,PropertyActionPopover} from '../../../components/EditableProperty.jsx';
import {CheckInput} from '../../../design-system/Controls.jsx';
import {ChevronDown,ChevronRight,ListChecks,Plus,X} from 'lucide-react';
import {canonical} from '../../../core/v3/contracts.ts';
import type {ChecklistRow as CheckRow,TaskRow,EntityId,Cursor} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {newEntityId} from './task-intents.ts';
import {checklistCapture} from './checklist-capture.ts';
const Children=ChildTasks as unknown as ComponentType<Record<string,unknown>>,Timeline=ActivityTimeline as unknown as ComponentType<Record<string,unknown>>,Row=ChecklistRow as unknown as ComponentType<Record<string,unknown>>,Text=EditableText as unknown as ComponentType<Record<string,unknown>>,Check=CheckInput as unknown as ComponentType<Record<string,unknown>>;
type ChildPage=Extract<Awaited<ReturnType<V3Application['taskChildrenPage']>>,{status:'ok'}>;
type ActivityPage=Extract<Awaited<ReturnType<V3Application['taskActivityPage']>>,{status:'ok'}>;
type Summary=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>['checklistSummary'];

// Only the detail reader can count beyond the visible checklist page.
export function checklistLabel(summary:Summary){
 return !summary?'检查项待读取':summary.total?summary.done+'/'+summary.total+' 检查项':'检查项';
}
export function ChecklistProgress({summary,heading}:{summary:Summary;heading:boolean}){
 const label=checklistLabel(summary);
 return <>
  {heading&&<h3 className="v3-card-heading"><ListChecks size={16} aria-hidden="true"/>{label}</h3>}
  {summary&&summary.total>0&&<progress className="v3-checklist-progress" aria-label="检查项进度" aria-valuetext={label} value={summary.done} max={summary.total}/>}
 </>;
}

type StepMode='checklist'|'children';
type StepProps={
 app:V3Application;task:TaskRow;version:Cursor;onOpen:(id:EntityId)=>void;
 disabled:boolean;run:Run;visible?:boolean;children:ReactNode;
 mode?:StepMode;onModeChange?:(next:StepMode)=>void;
 childDraft?:string;onChildDraft?:(value:string)=>void;
};
function useChildPage(app:V3Application,task:TaskRow,version:Cursor,visible:boolean){
 const [anchor,setAnchor]=useState<{version:Cursor;id:EntityId}|null>(null),[data,setPageResult]=useState<ChildPage|null>(null),[error,setError]=useState('');
 const after=anchor?.version===version?anchor.id:undefined;
 useEffect(()=>{if(!visible)return;let live=true;setError('');app.taskChildrenPage(task.id,version,after).then(r=>{if(live){if(r.status==='ok')setPageResult(r);else setError('任务数据已更新，请重新读取')}}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[app,task.id,version,after,visible]);
 const current=data?.viewVersion===version?data:null;
 return {after,current,error,setPageResult,setAnchor};
}

export function StepSection({app,task,version,onOpen,disabled,run,visible=true,children,mode,onModeChange,childDraft,onChildDraft}:StepProps){
 const [localMode,setLocalMode]=useState<StepMode>('checklist');
 const [localDraft,setLocalDraft]=useState('');
 const isChild=(mode??localMode)==='children';
 const choose=(next:StepMode)=>{setLocalMode(next);onModeChange?.(next)};
 const draft=childDraft??localDraft;
 const update=onChildDraft??setLocalDraft;
 const {after,current,error,setPageResult,setAnchor}=useChildPage(app,task,version,visible&&isChild);
 const panelId=useId();
 const Arrow=isChild?ChevronDown:ChevronRight;
 return <div className="inspector-steps">
  {children}
  <section className="v3-inspector-card v3-child-tasks" data-detail-section="children" aria-label="独立子任务">
  <button type="button" className="inspector-child-toggle" aria-expanded={isChild} aria-controls={panelId}
   onClick={()=>choose(isChild?'checklist':'children')}>
   <Arrow size={14} aria-hidden="true"/>子任务
   {!isChild&&draft.trim()&&<small aria-hidden="true">草稿</small>}
  </button>
  <div id={panelId} hidden={!isChild}>
   {error?<p role="alert">{error}</p>:!current?<p role="status">正在读取子任务…</p>:<>
    {current.children.length>0&&<Children task={task} children={current.children} select={onOpen} locked/>}
    {current.children.length===0&&!current.next&&(after||task.status!=='pending')&&<p className="muted small">{after?'本批没有更多子任务':'暂无子任务'}</p>}
    {(after||current.next)&&<div className="v3-actions">
     {after&&<button type="button" className="secondary" onClick={()=>{setPageResult(null);setAnchor(null)}}>回到首批</button>}
     {current.next&&<button type="button" className="secondary" onClick={()=>{setPageResult(null);setAnchor({version,id:current.next!})}}>继续查找子任务</button>}
    </div>}
   </>}
   {task.status==='pending'&&<StepCapture label="新建子任务" placeholder="新建子任务" item={draft} onItem={update}
    disabled={disabled||!current||!!error||!visible||!isChild}
    create={title=>run(()=>app.executeFromView({
     type:'task.create',id:newEntityId(),listId:task.listId,title,notes:'',priority:0,
     parent:{id:task.id,revision:task.revision}
    },version),()=>update(''))}/>}
  </div>
  </section>
 </div>;
}

function StepCapture({item,onItem,disabled,label,placeholder,maxLength,create}:{
 item:string;onItem:(v:string)=>void;disabled:boolean;label:string;placeholder:string;
 maxLength?:number;create:(value:string)=>Promise<boolean>;
}){
 const entry=useRef<HTMLInputElement>(null),composing=useRef(false),submitting=useRef(false);
 const [adding,setAdding]=useState(false);
 const append=async()=>{
  const text=item.trim();
  if(disabled||submitting.current||composing.current||!text)return;
  submitting.current=true;
  setAdding(true);
  // Keep the keyboard open through the busy state. Never steal focus on completion.
  entry.current?.focus();
  try{
   await create(text);
  }finally{
   submitting.current=false;
   setAdding(false);
  }
 };
 return <form className="check-add" onSubmit={e=>{e.preventDefault();void append()}}>
  <Plus size={16} aria-hidden="true"/>
  <input ref={entry} aria-label={label} placeholder={placeholder} maxLength={maxLength} value={item}
   disabled={disabled&&!adding} readOnly={adding} enterKeyHint="next"
   onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
   onBlur={()=>{composing.current=false}}
   onKeyDown={e=>{
    if(e.key!=='Enter')return;
    e.stopPropagation();
    if(e.nativeEvent.isComposing||composing.current)return;
    e.preventDefault();
    if(!e.repeat&&e.nativeEvent.keyCode!==229)void append();
   }}
   onChange={e=>onItem(e.target.value)}/>
  {item.trim()&&<button className="secondary compact" type="submit" disabled={disabled||adding}>添加</button>}
 </form>;
}

export function ChildSection({app,task,version,onOpen,disabled,run,visible=true}:{visible?:boolean;app:V3Application;task:TaskRow;version:Cursor;onOpen:(id:EntityId)=>void;disabled:boolean;run:Run}){
 const {after,current,error,setPageResult,setAnchor}=useChildPage(app,task,version,visible);
 return <>{error?<p role="alert">{error}</p>:!current?<p role="status">正在读取子任务…</p>:<>
 <Children task={task} children={current.children} select={onOpen} locked={disabled||task.status!=='pending'} asyncCreate addChild={(title:string)=>run(()=>app.executeFromView({type:'task.create',id:newEntityId(),listId:task.listId,title,notes:'',priority:0,parent:{id:task.id,revision:task.revision}},version))}/>
 <p className="muted small">本批匹配 {current.children.length} 项 · 已检查 {current.examined} 项任务。{current.next?'还有其他任务待检查。':'当前扫描已到末尾。'}仅显示未删除的直接子任务。</p>
 <div className="v3-actions">{after&&<button className="secondary" onClick={()=>{setPageResult(null);setAnchor(null)}}>回到首批</button>}{current.next&&<button className="secondary" onClick={()=>{setPageResult(null);setAnchor({version,id:current.next!})}}>继续查找子任务</button>}</div></>}
 <p className="muted small">新建子任务将继承父任务的清单及分组；父任务版本变化时拒绝创建。</p></>;
}
const names:Record<string,string>={'task.create':'创建任务','task.edit':'修改任务','task.patch':'修改任务属性','task.executionHold':'变更执行状态','task.undoEdit':'撤销任务编辑','task.organize':'调整任务关系','task.schedule':'调整计划','task.plan':'调整时间块','task.stage':'变更状态','task.points':'调整积分','task.complete':'完成任务','task.completeBatch':'批量完成','task.reopen':'取消完成','task.delete':'移入回收站','task.restore':'恢复任务','checklist.create':'添加检查项','checklist.append':'添加检查项','checklist.delete':'删除检查项','reminder.create':'添加提醒','list.reorder':'调整清单顺序','series.advance':'推进重复实例','list.statusConfig':'迁移状态'};
const authorityNames:Record<string,string>={created:'创建',title:'标题',notes:'备注',priority:'优先级',listId:'清单',sectionId:'分组',parentId:'父任务',tagIds:'标签',dependsOn:'依赖',sortKey:'顺序',start:'计划开始',deadline:'截止时间',durationMinutes:'预计时长',points:'积分',manualProgress:'进度',taskPeriod:'执行周期',executionHold:'等待与暂缓',plan:'时间块',stage:'阶段',customStage:'自定义状态',status:'状态',occurrence:'重复实例',completedAt:'完成时间',deletedAt:'删除时间'};
function entry(id:string,at:string,label:string,detail:string,kind='neutral'){const date=new Date(at);return {id,day:[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'),time:date.toTimeString().slice(0,5),dateTime:date.toISOString(),label,detail,kind,order:date.getTime()}}
export function ActivitySection({app,task,version,visible=true}:{visible?:boolean;app:V3Application;task:TaskRow;version:Cursor}){
 const [anchor,setAnchor]=useState<{version:Cursor;id:Cursor}|null>(null),[data,setPageResult]=useState<ActivityPage|null>(null),[error,setError]=useState('');
 const after=anchor?.version===version?anchor.id:undefined;
 useEffect(()=>{if(!visible)return;let live=true;setError('');app.taskActivityPage(task.id,version,after).then(r=>{if(live){if(r.status==='ok')setPageResult(r);else setError('记录已变化，请重新读取')}}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[app,task.id,version,after,visible]);
 const current=data?.viewVersion===version?data:null;
 const facts=[entry('created',task.createdAt,'创建时间','当前任务记录','created'),...(task.completedAt?[entry('completed',task.completedAt,'完成时间','当前任务记录','completed')]:[]),...(task.deletedAt?[entry('deleted',task.deletedAt,'移入回收站时间','当前任务记录','deleted')]:[])].sort((a,b)=>b.order-a.order);
 const operations=(current?.items??[]).map(h=>entry(h.sequence,h.at,h.types.map(t=>names[t]??t).join('、'),h.outcome==='confirmed'?'本机提交，已确认':'本机提交，冲突')).sort((a,b)=>b.order-a.order);
 return <><h3>任务记录</h3><Timeline entries={facts} label="任务已知时间"/>
 <h3>已接收的同步变更</h3><p className="muted small">记录本机实际收到的最近30次任务确认变更（含其他设备及本机同步），仅显示发生变化的属性；没有操作者信息。首次同步、重新引导跳过的历史及子记录变更不在其中，不能替代完整审计日志。</p>
 {current&&<Timeline entries={current.observed.map(r=>entry('sync-'+r.cursor,r.at,r.fields.map(f=>authorityNames[f]??f).join('、'),'同步游标 '+r.cursor+' · 任务版本 '+r.revision))} label="已接收同步变更" empty="暂无本机观察到的同步变更"/>}
 <h3>本机操作历史</h3><p className="muted small">仅包含本设备保留的已确认或冲突操作；不代表所有设备、历史删除项或完整审计日志。按操作序列从早到晚分页，每批按时间倒序显示。</p>
 {error?<p role="alert">{error}</p>:!current?<p role="status">正在读取操作历史…</p>:<><Timeline entries={operations} label="任务活动时间线" empty="本批无匹配操作"/><small>本批检查 {current.examined} 条操作</small><div className="v3-actions">{after&&<button className="secondary" onClick={()=>{setPageResult(null);setAnchor(null)}}>回到首批历史</button>}{current.next&&<button className="secondary" onClick={()=>{setPageResult(null);setAnchor({version,id:current.next!})}}>继续读取任务历史</button>}</div></>}</>;
}
// The handle is both a local pointer drag target and an accessible fallback:
// Enter opens the actions, Space keeps the original sortable keyboard sensor.
function StepHandleRow({row,disabled,sortable,up,down,remove,children}:{
 row:CheckRow;disabled:boolean;sortable:boolean;up?:()=>void;down?:()=>void;remove:()=>void;children:ReactNode;
}){
 const [open,setOpen]=useState(false);
 const {setNodeRef,setActivatorNodeRef,attributes,listeners,transform,transition,isDragging}=useSortable({id:row.id,disabled:!sortable});
 const Icon=sortable?GripVertical:MoreHorizontal;
 const closeThen=(action:()=>void)=>{setOpen(false);action()};
 return <div ref={setNodeRef} className="checklist-sort-row v3-direct-step" data-moving={isDragging||undefined}
  style={{transform:CSS.Translate.toString(transform),transition}}>
  <PropertyActionPopover open={open} onOpenChange={setOpen} className="v3-step-actions" label="检查项操作" trigger={
    <button type="button" ref={setActivatorNodeRef} className={'icon-button '+(sortable?'checklist-drag':'')}
     {...(sortable?attributes:{})} {...(sortable&&!open?listeners:{})}
     onKeyDown={event=>{if(sortable&&!open&&event.key!=='Enter')listeners?.onKeyDown?.(event)}}
     aria-label={'检查项操作 '+row.text} disabled={disabled}
     title={sortable?'拖动排序，点击查看操作；空格键开始排序':'检查项操作'}>
     <Icon size={16} aria-hidden="true"/>
    </button>
  }>
     {up&&<button type="button" aria-label={'上移检查项 '+row.text} disabled={!sortable} onClick={()=>closeThen(up)}><ArrowUp size={16}/>上移</button>}
     {down&&<button type="button" aria-label={'下移检查项 '+row.text} disabled={!sortable} onClick={()=>closeThen(down)}><ArrowDown size={16}/>下移</button>}
     <button type="button" className="danger" aria-label={'删除检查项 '+row.text} disabled={disabled} onClick={()=>closeThen(remove)}><Trash2 size={16}/>删除</button>
  </PropertyActionPopover>
  {children}
 </div>;
}
export function ChecklistSection({contextual=false,app,task,rows,version,complete,orderReady,previous,following,disabled,run,item,onItem,onCreated}:{contextual?:boolean;app:V3Application;task:TaskRow;rows:CheckRow[];version:Cursor;complete:boolean;orderReady:boolean;previous:EntityId|null;following:EntityId|null;disabled:boolean;run:Run;item:string;onItem:(v:string)=>void;onCreated:()=>void}){
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}));
 const capture=useMemo(()=>checklistCapture(app,task.id),[app,task.id]);
 const fence=useRef<{version:Cursor;rows:CheckRow[]}|null>(null);
 const remove=(r:CheckRow)=>{if(!disabled&&window.confirm('永久删除此检查项？此操作暂不支持撤销。'))void run(()=>app.executeFromView({type:'checklist.delete',id:r.id,taskId:task.id,baseRevision:r.revision},version))};
 const hasNeighbor=rows.length>=2||!!previous||!!following;
 const canOrder=hasNeighbor&&orderReady&&!disabled;
 const edit=(r:CheckRow,patch:Partial<Pick<CheckRow,'text'|'done'>>)=>{if(!disabled)void run(()=>app.executeFromView({type:'checklist.edit',id:r.id,baseRevision:r.revision,text:r.text,done:r.done,sortKey:r.sortKey,...patch},version))};
 const move=(from:EntityId,to:EntityId)=>{if(canOrder)void run(async()=>{const c=await app.prepareChecklistOrder(task.id,from,to,version);if(c)await app.executeFromView(c,version)})};
 return <div className="inspector-checklist"><DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={()=>{fence.current={version,rows:structuredClone(rows)}}} onDragCancel={()=>{fence.current=null}} onDragEnd={({active,over})=>{const previous=fence.current;fence.current=null;if(previous&&over&&canOrder&&previous.version===version&&canonical(previous.rows)===canonical(rows))move(String(active.id) as EntityId,String(over.id) as EntityId)}}><SortableContext items={rows.map(r=>r.id)} strategy={verticalListSortingStrategy}>{rows.map((r,i)=>{
  const before=rows[i-1]?.id??previous,after=rows[i+1]?.id??following;
  const body=<div className="check-item" data-done={r.done}><label className="v3-step-check"><Check aria-label={'检查项 '+r.text} checked={r.done} disabled={disabled} onChange={(e:React.ChangeEvent<HTMLInputElement>)=>edit(r,{done:e.target.checked})}/></label>{disabled?<span className="inspector-check-text">{r.text}</span>:<Text value={r.text} label={'编辑检查项 '+r.text} onCommit={(text:string)=>edit(r,{text})}/>}
    {!contextual&&<>{hasNeighbor&&<><button type="button" className="icon-button checklist-order" aria-label={'上移检查项 '+r.text} disabled={!canOrder||i===0&&!previous} onClick={()=>move(r.id,rows[i-1]?.id??previous!)}>↑</button><button type="button" className="icon-button checklist-order" aria-label={'下移检查项 '+r.text} disabled={!canOrder||i===rows.length-1&&!following} onClick={()=>move(r.id,rows[i+1]?.id??following!)}>↓</button></>}<button type="button" className="icon-button inspector-check-remove" aria-label={'删除检查项 '+r.text} disabled={disabled} onClick={()=>remove(r)}><X size={14}/></button></>}
   </div>;
  return contextual?<StepHandleRow key={r.id} row={r} sortable={canOrder} disabled={disabled}
    up={before?()=>move(r.id,before):undefined} down={after?()=>move(r.id,after):undefined} remove={()=>remove(r)}>{body}</StepHandleRow>
   :<Row key={r.id} id={r.id} disabled={!canOrder}>{body}</Row>;
 })}</SortableContext></DndContext>
 {!orderReady&&(rows.length>0||!complete)?<p className="muted small">检查项尚有待确认修改，或超过排序预算。</p>:!complete?<p className="muted small">支持跨页上下移动；单次重排最多50项，移动后回到首批。</p>:null}
 <StepCapture label="新检查项" placeholder="添加检查项" maxLength={1000} item={item} onItem={onItem} disabled={disabled}
  create={text=>run(()=>capture.append(text,version),onCreated)}/>
 {rows.length>0&&<details className="muted small">
  <summary>排序工具</summary>
  <button type="button" className="secondary compact" disabled={disabled||!orderReady} onClick={()=>void run(async()=>{const c=await app.prepareChecklistOrder(task.id,null,null,version);if(c)await app.executeFromView(c,version)})}>整理末尾排序空间</button>
 </details>}
 </div>;
}
