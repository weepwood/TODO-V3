import {useTaskDraft} from './useTaskDraft.ts';
import {TaskDetailProperties,TaskSaveStatus} from './TaskDetailProperties.tsx';
import {SharedAction as Button} from '../../../components/TypedControls.ts';
import {TaskExecutionHold} from './TaskExecutionHold.tsx';
import {useRetainedDialog} from './useRetainedDialog.ts';
import {TaskDetail,TaskPriorityProperty,TaskDateTimeProperties,TaskDeadlineProperty,TaskDurationProperty,TaskPointsProperty,TaskAdvancedPlan,TaskListProperty,TaskProgressProperty,TaskStatusProperty} from '../TaskDetail.jsx';
import {TaskPeriod} from '../TaskPeriod.jsx';
import {dayProjector} from '../../../core/v3/planning.ts';
import {ChildSection,ActivitySection,ChecklistProgress,checklistLabel,ChecklistSection,StepSection} from './DetailSupplement.tsx';
import {TaskFocusDetails} from './TaskFocusDetails.tsx';
import {TaskPlanEditor} from './TaskPlanEditor.tsx';
import {statusOptions,effectiveStatus} from '../../../core/v3/task-status.ts';
import {useEffect,useId,useRef,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {ArrowLeft,ChevronDown,ChevronRight,Clock,Timer,ListTodo,Trash2,History,CalendarDays,FileText,Layers,MoreHorizontal,Copy,ListChecks,Link2,Paperclip,ListTree} from 'lucide-react';
import {Menu} from '../../../ui.jsx';
import {DetailSurface} from '../../../components/DetailSurface.jsx';
import {DetailSection} from '../../../components/DetailSection.jsx';
import {useDetailDensity} from '../../../components/useDetailDensity.js';
import {TaskTitle} from '../../../components/TaskTitle.jsx';
import {PointerSensor,useSensor,useSensors} from '@dnd-kit/core';
import {MarkdownNotes} from '../../../detail-tools.jsx';
import type {UiPreferences} from './ui-preferences.ts';
import type {AttachmentPort} from '../../../services/v3/attachment-service.ts';
import {PropertyGrid} from '../../../components/EditableProperty.jsx';
import {canonical,TASK_NOTES_LIMIT} from '../../../core/v3/contracts.ts';
import type {Command,EntityId,TaskRow,ListRow,Cursor,Priority,CatalogRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {TaskExtensionsEditor} from './TaskExtensions.tsx';
import {TaskScheduleProperties} from './TaskScheduleProperties.tsx';
import {TaskTags} from './TaskTags.tsx';
import {TaskOrganizationEditor,TaskGroupEditor} from './TaskOrganization.tsx';
import {newEntityId,civilEditorValue,civilEditorChange,civilDeadlineChange,moveTask,temporalLabel,saveTaskTemplate} from './task-intents.ts';

const OriginalDetail=TaskDetail as unknown as ComponentType<{source:Record<string,unknown>}>;
const OriginalDateTime=TaskDateTimeProperties as unknown as ComponentType<{date:string;time:string;locked:boolean;retainDate:boolean;planLocked:boolean;dateLocked:boolean;timeLocked:boolean;dateLabel:string|null;timeLabel:string|null;onDate:(v:string)=>void;onTime:(v:string)=>void;showDate?:boolean;showTime?:boolean}>;
const OriginalDeadline=TaskDeadlineProperty as unknown as ComponentType<{task:{deadline:string;status:string;completedAt:string|null};locked:boolean;patch:(p:{deadline:string})=>void;label:string|null}>;
const OriginalDuration=TaskDurationProperty as unknown as ComponentType<{duration:number;locked:boolean;max:number;onChange:(v:number)=>void}>;
const OriginalPoints=TaskPointsProperty as unknown as ComponentType<{points:number;locked:boolean;onChange:(v:number)=>void}>;
const OriginalAdvancedPlan=TaskAdvancedPlan as unknown as ComponentType<{open:boolean;onToggle:(v:boolean)=>void;summary:string[];children:ReactNode;after:ReactNode}>;
type StatusOption=ReturnType<typeof statusOptions>[number];
const OriginalList=TaskListProperty as unknown as ComponentType<{list:ListRow;lists:ListRow[];locked:boolean;disabled:boolean;onChange:(value:string)=>void;label:string;controlLabel:string;className:string}>;
const OriginalProgress=TaskProgressProperty as unknown as ComponentType<{label:string;task:{title:string;status:string;manualProgress?:number};summary:{total:number;done:number}|null;locked:boolean;editable:boolean;onChange:(value:number|undefined,expected:number|undefined)=>void}>;
const OriginalStatus=TaskStatusProperty as unknown as ComponentType<{status:string;selected:StatusOption|null;options:StatusOption[];locked:boolean;disabled:boolean;onChange:(value:string)=>void}>;
const OriginalPriority=TaskPriorityProperty as unknown as ComponentType<{priority:Priority;locked:boolean;onChange:(value:Priority)=>void}>;
type Detail=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type Run=(work:()=>Promise<unknown>,success?:()=>void)=>Promise<boolean>;
const contentFirstOrder=['notes','checklist','plan','organization','children','relations','resources','activity'];
const foldedDetailSections=new Set(['plan','organization','children','relations','resources','activity']);
type DetailView='plan'|'manage'|'resources';
const viewLabels={plan:'安排任务',manage:'任务设置',resources:'附件与自定义属性'};
function ContextRow({label,hint,open,onToggle,icon:Icon,children}:{label:string;hint?:string;open:boolean;onToggle:()=>void;icon:typeof ListTodo;children:ReactNode}){
 const id=useId();
 return <div className="v3-context-row">
  <button className="v3-context-trigger" type="button" aria-label={label} aria-describedby={hint?id+'-hint':undefined} aria-expanded={open} aria-controls={id} onClick={onToggle}>
   <Icon size={15} aria-hidden="true"/><span>{label}</span>{hint&&<small id={id+'-hint'}>{hint}</small>}<ChevronDown size={14} aria-hidden="true"/>
  </button>
  <div className="v3-context-body" id={id} hidden={!open}>{children}</div>
 </div>;
}
type EditorProps={
 app:V3Application;detail:Detail;studio:boolean;syncSummary?:string;onOpenFocus?:()=>void;readNotice?:ReactNode;
 lists:ListRow[];busy:boolean;closing:boolean;run:Run;onClose:()=>void;
 closeRequest:React.RefObject<(()=>void)|null>;leaveRequest:React.RefObject<((next:()=>void)=>void)|null>;
 onChecklistPage:(id?:EntityId)=>void;onDirty:(dirty:boolean)=>void;onFilterTag:(id:EntityId)=>void;
 compact:boolean;preferences:UiPreferences;resizeHandle:ReactNode;onMotionTouch:(panel:HTMLElement)=>void;
 attachments?:AttachmentPort;onOpen:(id:EntityId)=>void;onTemplateSaved:()=>void;onGroupCatalog:(row?:CatalogRow)=>void;
};
export function TaskEditor({app,detail,studio,syncSummary,onOpenFocus,readNotice,lists,busy,closing,run,
 onClose,closeRequest,leaveRequest,onChecklistPage,onDirty,onFilterTag,compact,preferences,resizeHandle,
 onMotionTouch,attachments,onOpen,onTemplateSaved,onGroupCatalog}:EditorProps){
 const task=detail.task;
 const [organizationOpen,setOrganizationOpen]=useState(false),[extensionsOpen,setExtensionsOpen]=useState(false),[extensionsDirty,setExtensionsDirty]=useState(false),[notesExpanded,setNotesExpanded]=useState(false);
 const [childDraft,setChildDraft]=useState(''),[historyOpen,setHistoryOpen]=useState(false),[extensionsVisited,setExtensionsVisited]=useState(false);
 const [view,setView]=useState<DetailView|null>(null);
 const entry=useRef<HTMLButtonElement|null>(null),viewTitle=useRef<HTMLHeadingElement>(null),homeScroll=useRef(0);
 const focusBack=useRef(false);
 const execute=(c:Command)=>app.executeFromView(c,detail.viewVersion);
 const [item,setItem]=useState('');
 const [planEdit,setPlanEdit]=useState<{task:TaskRow;version:Cursor}|null>(null);
 const planPresence=useRetainedDialog(planEdit);
 const {fields,setFields,timing,setTiming,points,setPoints,progress,setProgress,
  autoSave,setSaveMode,composing,setComposing,dirty,unsaved,validDraft,validNotes,failed,
  blocked,waiting,stale,reset,commit,guardLeave}=useTaskDraft({
   app,task,version:detail.viewVersion,preferences,run,busy,closing,notesExpanded,extensionsDirty,
   editingPlan:!!planEdit,pendingEntry:!!item.trim()||!!childDraft.trim(),
  });
 useEffect(()=>{onDirty(unsaved);return()=>onDirty(false)},[unsaved,onDirty]);
 const civilStart=civilEditorValue(timing.start),civilDeadline=civilEditorValue(timing.deadline);
 const dateTimeProps={date:civilStart.date,time:civilStart.time,locked:blocked,retainDate:task.status==='pending',planLocked:!!task.plan?.locked,dateLocked:civilStart.absolute,timeLocked:civilStart.absolute||!civilStart.date,dateLabel:civilStart.label,timeLabel:civilStart.absolute?'保留绝对时间':!civilStart.date?'请先设置日期':null,onDate:(date:string)=>setTiming(t=>({...t,start:civilEditorChange(t.start,'date',date)})),onTime:(time:string)=>setTiming(t=>({...t,start:civilEditorChange(t.start,'time',time)}))};

 const [advancedOpen,setAdvancedOpen]=useState(!!(task.taskPeriod||task.plan||task.points));
 const guardClose=()=>guardLeave(onClose);
 useEffect(()=>{closeRequest.current=guardClose;leaveRequest.current=guardLeave;return()=>{if(closeRequest.current===guardClose)closeRequest.current=null;if(leaveRequest.current===guardLeave)leaveRequest.current=null}});
 const [densities,changeDensity,sectionOrder,reorderSection]=useDetailDensity(preferences,contentFirstOrder) as [Record<string,string>,(id:string,mode:string)=>void,string[],(id:string,over:string)=>void];
 const inspectorSensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
 const visibleSections=sectionOrder.filter(id=>contentFirstOrder.includes(id));
 const density=(id:string)=>densities[id]||(foldedDetailSections.has(id)?'title':'full');
 const moveSection=(id:string,delta:number)=>{
  const target=visibleSections[visibleSections.indexOf(id)+delta];
  if(target)reorderSection(id,target);
 };
 const Section=DetailSection as unknown as ComponentType<{id:string;title:string;icon:typeof ListTodo;children:ReactNode;meta?:ReactNode;summary?:ReactNode;density:string;onDensityChange:(mode:string)=>void;onMove:(delta:number)=>void}>;
 const detailRef=useRef<HTMLDivElement>(null);
 const openView=(next:DetailView,trigger:HTMLButtonElement)=>{
  if(!view){entry.current=trigger;homeScroll.current=detailRef.current?.scrollTop??0}
  if(next==='resources')setExtensionsVisited(true);
  setView(next);
 };
 const backView=()=>{if(planEdit||notesExpanded)return;focusBack.current=true;setView(null)};
 useEffect(()=>{
  const host=detailRef.current;
  if(!studio||!host)return;
  if(view){host.scrollTop=0;viewTitle.current?.focus({preventScroll:true})}
  else if(focusBack.current){focusBack.current=false;host.scrollTop=homeScroll.current;(entry.current?.isConnected?entry.current:host.querySelector<HTMLButtonElement>('.v3-time-entry'))?.focus({preventScroll:true})}
 },[studio,view]);
 const planVisible=studio?view==='plan':density('plan')==='full';
 const managementVisible=studio?view==='manage':density('organization')==='full';
 const lifecycleBlocked=busy||waiting||unsaved||stale;
 const act=(type:'task.complete'|'task.reopen'|'task.restore'|'task.delete')=>{if(!lifecycleBlocked&&(type==='task.delete'||type==='task.restore'||task.occurrence?.mode!=='completion')&&(type!=='task.complete'||!detail.blockers.length))void run(()=>execute({type,id:task.id,baseRevision:task.revision}))};
 const revealPlan=(action:string)=>{if(action==='date'){const trigger=detailRef.current?.querySelector<HTMLButtonElement>('.v3-detail-quick .date-trigger');if(trigger){trigger.focus();trigger.click();return}}changeDensity('plan','full');requestAnimationFrame(()=>{const section=detailRef.current?.querySelector('[data-detail-section=plan]');section?.scrollIntoView({block:'nearest',behavior:'instant'});section?.querySelector<HTMLButtonElement>('.detail-section-toggle')?.focus({preventScroll:true})})};
 const section=(id:string,title:string,icon:typeof ListTodo,body:ReactNode,summary?:ReactNode,meta?:ReactNode)=><Section key={id} id={id} title={title} icon={icon} density={density(id)} onDensityChange={mode=>changeDensity(id,mode)} onMove={delta=>moveSection(id,delta)} summary={summary} meta={meta}>{body}</Section>;
 const checks=<>
  <ChecklistProgress summary={detail.checklistSummary} heading={studio}/>
  <ChecklistSection contextual={studio} app={app} task={task} rows={detail.checklist} version={detail.viewVersion} complete={detail.checklistSummary?.total===detail.checklist.length&&!detail.nextChecklist} orderReady={detail.checklistOrderReady} previous={detail.previousChecklist} following={detail.followingChecklist} disabled={blocked||dirty} run={run} item={item} onItem={setItem} onCreated={()=>setItem('')}/>
  {detail.nextChecklist&&<Button disabled={busy} onClick={()=>onChecklistPage(detail.nextChecklist!)}>下一页检查项</Button>}
  {detail.previousChecklist&&<Button compact disabled={busy} onClick={()=>onChecklistPage()}>回到首项</Button>}</>;
 const extensions=<TaskExtensionsEditor attachments={attachments} app={app} task={task} version={detail.viewVersion} disabled={blocked||dirty||!!item.trim()||!!childDraft.trim()} run={run} onDirty={setExtensionsDirty} contextual={studio} visible={!studio||view==='resources'}/>;
 const related=(contextual:boolean)=><TaskOrganizationEditor app={app} task={task} version={detail.viewVersion} disabled={blocked||unsaved} run={run} onFilterTag={onFilterTag} contextual={contextual}/>;
 const saveMode=<button type="button" className="text-link" aria-pressed={autoSave} disabled={blocked||closing} onClick={setSaveMode}>{autoSave?'自动保存：开':'自动保存：关'}</button>;
 const saveActions=task.status==='pending'&&<div className="v3-edit-status-actions">
  {dirty&&<button type="button" className="text-link" disabled={blocked||closing||composing||notesExpanded||!validDraft} onClick={()=>void commit()}>{failed?'重试保存':'保存任务'}</button>}
  {!studio&&saveMode}
 </div>;
 const saveStatus=<TaskSaveStatus sync={syncSummary} state={task.status==='pending'?{stale,waiting,busy,failed,dirty,validNotes,validDraft,autoSave}:null}>
  {studio&&saveActions}
 </TaskSaveStatus>;
 const listControl=<OriginalList className="v3-quick-list" label="所属清单" controlLabel="移动任务" list={detail.list} lists={lists.some(l=>l.id===task.listId)?lists:[detail.list,...lists]} locked={task.status!=='pending'} disabled={blocked||unsaved} onChange={value=>{if(blocked||unsaved)return;const target=lists.find(l=>l.id===value);if(target){const c=moveTask(task,target.id);if(c)void run(()=>execute(c))}}}/>;
 const deadline=<OriginalDeadline task={{deadline:civilDeadline.date+(civilDeadline.time?'T'+civilDeadline.time:''),status:task.status,completedAt:task.completedAt}} label={civilDeadline.label} locked={blocked||civilDeadline.absolute} patch={({deadline})=>setTiming(t=>({...t,deadline:civilDeadlineChange(t.deadline,deadline)}))}/>;
 const scheduleProps={app,task,version:detail.viewVersion,disabled:blocked||unsaved,run,contextual:studio};
 const focusCard=<section className="v3-inspector-card v3-focus-card" aria-label="任务专注" data-detail-section={studio?'focus':undefined}>
  <div className="v3-focus-heading">
   <h3 className="v3-card-heading"><Timer size={16} aria-hidden="true"/>专注与番茄</h3>
   {onOpenFocus&&task.status==='pending'&&<button type="button" className="text-link" disabled={lifecycleBlocked||closing} onClick={onOpenFocus}>前往专注<ChevronRight size={14} aria-hidden="true"/></button>}
  </div>
  <TaskFocusDetails key={task.id} app={app} task={task} version={detail.viewVersion} visible={studio?!view:planVisible}/>
 </section>;
 const planBody=<><PropertyGrid>
    <OriginalDateTime showDate={studio} {...dateTimeProps}/>
    {deadline}
    <TaskScheduleProperties {...scheduleProps} visible={planVisible}/>
    <OriginalDuration duration={timing.durationMinutes} locked={blocked} max={10080} onChange={durationMinutes=>setTiming(t=>({...t,durationMinutes}))}/>
   </PropertyGrid>

   {studio?<TaskFocusDetails key={task.id} app={app} task={task} version={detail.viewVersion} visible={planVisible}/>:focusCard}
   <OriginalAdvancedPlan open={advancedOpen} onToggle={setAdvancedOpen} summary={[...(task.taskPeriod?['已设周期']:[]),...(Number(points)?['积分 '+points+' 分']:[])]} after={<><div className="v3-actions"><Button disabled={blocked||unsaved} onClick={()=>setPlanEdit({task,version:detail.viewVersion})}>编辑规划时间块</Button></div>{planPresence.value&&<TaskPlanEditor key={planPresence.session} open={planPresence.open} onExited={planPresence.onExited} onPresented={planPresence.onPresented} app={app} task={planPresence.value.task} version={planPresence.value.version} currentVersion={detail.viewVersion} disabled={busy||waiting} run={run} onClose={()=>setPlanEdit(null)}/>}</>}>
    <div className="editable-property"><span className="property-label">任务周期</span><div className="property-value">{!blocked&&!unsaved?<TaskPeriod task={{taskPeriod:task.taskPeriod,date:dayProjector(Intl.DateTimeFormat().resolvedOptions().timeZone)(task.start)??'',deadline:dayProjector(Intl.DateTimeFormat().resolvedOptions().timeZone)(task.deadline)??''}} compact={compact} onChange={(period:import('../../../core/v3/contracts.ts').ExecutionPeriod|undefined,expected:import('../../../core/v3/contracts.ts').ExecutionPeriod|null)=>{if(canonical(task.taskPeriod??null)!==canonical(expected))return;void run(()=>execute({type:'task.patch',id:task.id,baseRevision:task.revision,patch:{taskPeriod:period??null}}))}}/>:<span>{task.taskPeriod?task.taskPeriod.start+' → '+task.taskPeriod.end:'未设置'}</span>}</div></div>
    <div className="editable-property"><span className="property-label">规划占位</span><div className="property-value">{task.plan?.minutes??task.durationMinutes} 分钟 · {task.plan?.segments.length??0} 个补充段{task.plan?.locked?' · 已锁定':''}</div></div>
    <OriginalPoints points={Number(points)} locked={blocked} onChange={v=>setPoints(String(v))}/>
   </OriginalAdvancedPlan>
</>;
 const managementBody=<>
   <PropertyGrid>
    <OriginalProgress label={progress!==null&&task.status==='pending'?'手动进度':'任务进度'} task={{title:task.title,status:task.status,manualProgress:progress??undefined}} summary={detail.checklistSummary} editable locked={blocked} onChange={(value,expected)=>{if(!blocked&&(progress??undefined)===expected)setProgress(value??null)}}/>
    <OriginalStatus status={task.status==='deleted'?'trash':task.status==='completed'?'completed':task.stage??'todo'} selected={effectiveStatus(task,detail.list)} options={statusOptions(detail.list)} locked={task.status!=='pending'} disabled={blocked||unsaved} onChange={value=>{if(!blocked&&!unsaved)void run(()=>execute({type:'task.stage',id:task.id,baseRevision:task.revision,listRevision:detail.list.revision,value}))}}/>
    <TaskExecutionHold app={app} task={task} version={detail.viewVersion} disabled={blocked||unsaved} run={run}/>
   </PropertyGrid>
   <TaskGroupEditor app={app} task={task} version={detail.viewVersion} visible={managementVisible} disabled={blocked||unsaved} run={run} onCatalog={onGroupCatalog}/>
   {!studio&&(task.occurrence||detail.blockers.length>0)&&<div className="v3-form">
    {task.occurrence&&<p className="muted">重复实例 · {task.occurrence.day}（在时间、提醒与计划中管理）</p>}
    {detail.blockers.length>0&&<p role="status" className="muted">还有 {detail.blockers.length} 个未完成前置任务</p>}
   </div>}
</>;
 const tags=<TaskTags app={app} task={task} version={detail.viewVersion} disabled={blocked||unsaved} run={run} tags={detail.assignedTags} onFilterTag={studio?onFilterTag:undefined}/>;
 const notesBody=<><div className="v3-form"><MarkdownNotes showHeading={studio} label="备注" maxLength={TASK_NOTES_LIMIT} value={fields.notes} locked={blocked} storage={preferences} taskId={task.id} onExpandedChange={setNotesExpanded} onChange={(notes:string)=>setFields(f=>({...f,notes}))}/></div>{!studio&&tags}
</>;
 const stepsBody=<StepSection visible={!view} app={app} task={task} version={detail.viewVersion} onOpen={onOpen} disabled={blocked||dirty||!!item.trim()} run={run} childDraft={childDraft} onChildDraft={setChildDraft}>
  <section className="v3-inspector-card v3-document-steps" data-detail-section="checklist" aria-label="检查项">{checks}</section>
 </StepSection>;
 const focusLayout={
  active:!!view,
  path:<div className="v3-task-path"><button type="button" className="v3-document-action" aria-label={'任务设置：'+(detail.list?.name||'未归属')} onClick={e=>openView('manage',e.currentTarget)}><Layers size={14} aria-hidden="true"/><span>{detail.list?.name||'未归属'}</span><ChevronRight size={14} aria-hidden="true"/></button></div>,
  content:<div className="v3-task-document">
   {detail.blockers.length>0&&<button type="button" className="v3-document-action v3-blocker-link" onClick={e=>{setOrganizationOpen(true);openView('manage',e.currentTarget)}}><Link2 size={15} aria-hidden="true"/>{detail.blockers.length} 项前置任务未完成</button>}
   <section data-detail-section="notes" className="v3-inspector-card v3-document-notes" aria-label="任务备注">{notesBody}</section>
   {stepsBody}
   {view!=='plan'&&focusCard}
   <div className="v3-inspector-card v3-document-footer">
    <button type="button" className="v3-document-action" aria-description="管理附件与自定义属性" onClick={e=>openView('resources',e.currentTarget)}>
     <Paperclip size={15} aria-hidden="true"/>{extensionsDirty?'附件 · 有草稿':'附件'}
     <small aria-hidden="true">自定义属性</small><ChevronRight size={14} aria-hidden="true"/>
    </button>
   </div>
  </div>,
  view:(view||extensionsVisited)?<div className="v3-inspector-view" hidden={!view}>
   {view&&<><button type="button" className="v3-document-action v3-view-back" onClick={backView}><ArrowLeft size={16} aria-hidden="true"/>返回任务</button>
    <h2 tabIndex={-1} ref={viewTitle}>{viewLabels[view]}</h2><p className="v3-view-task-name">{fields.title}</p></>}
   {view==='plan'&&<section className="v3-inspector-view-body v3-inspector-card" aria-label="安排任务" data-detail-section="plan">{planBody}{task.occurrence&&<small>重复实例 · {task.occurrence.day}</small>}</section>}
   {view==='manage'&&<section className="v3-inspector-view-body v3-inspector-card" aria-label="任务设置" data-detail-section="organization">
    <PropertyGrid>{listControl}</PropertyGrid>{managementBody}
    <ContextRow icon={Link2} label="关联任务" hint={detail.blockers.length?detail.blockers.length+' 项前置未完成':undefined} open={organizationOpen} onToggle={()=>setOrganizationOpen(v=>!v)}>{organizationOpen&&related(true)}</ContextRow>
    <ContextRow icon={History} label="活动与系列历史" open={historyOpen} onToggle={()=>setHistoryOpen(v=>!v)}><ActivitySection visible={historyOpen} app={app} task={task} version={detail.viewVersion}/></ContextRow>
    <div className="v3-save-preference">{task.status==='pending'&&saveMode}</div>
   </section>}
   {extensionsVisited&&<section className="v3-inspector-view-body v3-inspector-card" aria-label="任务附件" data-detail-section="resources" hidden={view!=='resources'}>{extensions}</section>}
  </div>:null,
  onKeyDown:(e:React.KeyboardEvent)=>{if(view&&e.key==='Escape'&&!e.defaultPrevented&&!e.nativeEvent.isComposing&&!planEdit&&!notesExpanded&&(e.target as HTMLElement).closest('.v3-inspector-view')){e.stopPropagation();e.preventDefault();backView()}},
  arrange:(trigger:HTMLButtonElement)=>openView('plan',trigger),
 };
 return <DetailSurface compact={compact} closing={closing} onClose={guardClose} title="任务详情" className={studio?"v3-inspector v3-focus-inspector":"v3-inspector"} headerActions={<>{saveStatus}{!task.deletedAt&&<Menu trigger={<button type="button" className="icon-button" aria-label="详情操作" title="详情操作"><MoreHorizontal size={18}/></button>} items={[...(task.status==='pending'?[{label:'保存模板',icon:Copy,disabled:lifecycleBlocked,run:()=>void run(()=>saveTaskTemplate(app,task,detail.viewVersion,newEntityId()),onTemplateSaved)}]:[]),{label:'移入回收站',icon:Trash2,danger:true,disabled:lifecycleBlocked,run:()=>act('task.delete')}]} open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined}/>}</>} resizeHandle={resizeHandle} onMotionTouch={onMotionTouch}>
  <OriginalDetail source={{task,locked:task.status!=='pending',compactLayout:compact,detailRef,sectionOrder:visibleSections,sensors:inspectorSensors,effectiveDensity:density,changeDensity,reorderSection,revealPlan,focusAvailable:false,quietActions:true,actionsDisabled:lifecycleBlocked,completeDisabled:task.occurrence?.mode==='completion'||task.status==='pending'&&detail.blockers.length>0,reopenDisabled:task.occurrence?.mode==='completion',finish:()=>act('task.complete'),reopen:()=>act('task.reopen'),restore:()=>act('task.restore'),remove:()=>act('task.delete'),saveTemplate:()=>void run(()=>saveTaskTemplate(app,task,detail.viewVersion,newEntityId()),onTemplateSaved),onClose:guardClose,
   onCompositionStartCapture:()=>setComposing(true),onCompositionEndCapture:()=>setComposing(false),
   notice:<>{readNotice}{stale&&<div className="v3-notice" role="alert">任务已更新。保留了你的草稿，请核对后重新编辑。<Button disabled={busy} onClick={()=>{if(window.confirm('放弃当前草稿并载入新版本？')){reset(task);setItem('');setChildDraft('')}}}>载入新版本</Button></div>}{task.status==='deleted'&&<p className="muted">已移入回收站</p>}</>,
   titleEditor:<TaskTitle maxLength={1000} value={fields.title} readOnly={blocked||task.status!=='pending'} onChange={(e:React.ChangeEvent<HTMLTextAreaElement>)=>{const title=e.target.value;setFields(f=>({...f,title}))}}/>,
   editStatus:studio?null:saveActions,
   quickProperties:<TaskDetailProperties studio={studio}
    date={!(studio&&view)?<OriginalDateTime showTime={false} {...dateTimeProps}/>:null}
    priority={<OriginalPriority priority={fields.priority} locked={blocked||task.status!=='pending'} onChange={priority=>setFields(f=>({...f,priority}))}/>}
    list={listControl}
    deadline={!view&&deadline}
    reminder={!view&&<TaskScheduleProperties {...scheduleProps} visible quick/>}
    tags={tags}
    schedule={<button type="button" className="property-trigger v3-time-entry" aria-label="时间设置" title="时间设置" onClick={e=>openView('plan',e.currentTarget)}><span><Clock size={15} aria-hidden="true"/>{civilStart.time||'时间设置'}</span><ChevronRight size={14} aria-hidden="true"/></button>}
   />,
   focusLayout:studio?focusLayout:null,
   sectionCards:studio?[]:[
    section('plan','时间、提醒与计划',CalendarDays,planBody,[civilStart.time?civilStart.time:'',task.deadline?'截止 '+temporalLabel(task.deadline):'',task.plan?.locked?'计划锁定':''].filter(Boolean).join(' · ')),
    section('organization','组织与状态',Layers,managementBody,task.manualProgress!=null?task.manualProgress+'%':undefined),
    section('notes','备注与标签',FileText,notesBody,[fields.notes?fields.notes.trim().slice(0,120):'点击展开添加备注',task.tagIds.length?task.tagIds.length+' 个标签':null].filter(Boolean).join(' · ')),
    section('checklist','检查清单',ListChecks,checks,undefined,detail.checklistSummary?.total===0?undefined:checklistLabel(detail.checklistSummary)),
    section('children','子任务',ListTree,<ChildSection visible={density('children')==='full'} app={app} task={task} version={detail.viewVersion} onOpen={onOpen} disabled={blocked||unsaved} run={run}/> ),
    section('relations','关联任务',Link2,<>   <Button disabled={busy} onClick={()=>setOrganizationOpen(v=>!v)} aria-expanded={organizationOpen}>组织关系</Button>
   {organizationOpen&&related(false)}
</>,[task.tagIds.length?task.tagIds.length+' 个标签':'',task.parentId?'已有父任务':'',task.dependsOn.length?task.dependsOn.length+' 项前置任务':''].filter(Boolean).join(' · ')),
    section('resources','链接与附件',Paperclip,<>   <Button disabled={busy} aria-expanded={extensionsOpen} onClick={()=>{if(!extensionsOpen||!extensionsDirty||window.confirm('放弃尚未保存的属性草稿？'))setExtensionsOpen(v=>!v)}}>高级任务属性</Button>
   {extensionsOpen&&extensions}
</>),
    section('activity','活动与系列历史',History,<ActivitySection visible={density('activity')==='full'} app={app} task={task} version={detail.viewVersion}/>)
   ]}}/>
 </DetailSurface>;
}
