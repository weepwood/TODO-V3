import {SharedAction as Button,SharedCheck as Checkbox} from '../../../components/TypedControls.ts';
import {V3Select as SharedSelect,V3Option as Option} from '../../../components/TypedSelect.ts';
import {deferredWorkspace} from './deferred-workspace.ts';
import {WorkspaceLoadBoundary} from './WorkspaceLoadBoundary.tsx';
import {WorkspaceState} from './WorkspaceState.tsx';
import {TaskExecutionHold} from './TaskExecutionHold.tsx';
import {NextActionPanel} from './NextActionPanel.tsx';
import {useRetainedDialog,type DialogPresentation} from './useRetainedDialog.ts';
import {TaskDetail,TaskPriorityProperty,TaskDateTimeProperties,TaskDeadlineProperty,TaskDurationProperty,TaskPointsProperty,TaskAdvancedPlan,TaskListProperty,TaskProgressProperty,TaskStatusProperty} from '../TaskDetail.jsx';
import {ListIconPicker} from '../../../components/ListIconPicker.jsx';
import {ColorControl} from '../../../components/ColorControl.jsx';
import {validListAppearance} from '../../../core/v3/contracts.ts';
import type {ListAppearance} from '../../../core/v3/contracts.ts';
import {DatePicker} from '../../../components/DatePicker.jsx';
import {TimeControl} from '../../../components/TimeControl.jsx';
import {useFocusCycle} from './useFocusCycle.ts';
import {OrganizationDialog} from './OrganizationDialog.tsx';
import {BatchCapture} from '../../../components/ProfessionalCapture.jsx';
import {BulkPropertiesDialog,readMoveCatalog,readListSections} from './BulkPropertiesDialog.tsx';
import type {BulkSelection} from './BulkPropertiesDialog.tsx';
import {captureTaskCommand,parsedCapturePreview,parsedCaptureCommand,singleCapturePreview,singleCaptureCommand} from './task-defaults.ts';
import {TaskPeriod} from '../TaskPeriod.jsx';
import {dayProjector} from '../../../core/v3/planning.ts';
import {ChildSection,ActivitySection,ChecklistSection} from './DetailSupplement.tsx';
const StatisticsWorkspaceLoad=deferredWorkspace(()=>import('./StatisticsWorkspace.tsx').then(m=>({default:m.StatisticsWorkspace}))),StatisticsWorkspace=StatisticsWorkspaceLoad.Component;
import type {ActivityPort} from './ActivityWorkspace.tsx';
const ActivityWorkspaceLoad=deferredWorkspace(()=>import('./ActivityWorkspace.tsx').then(m=>({default:m.ActivityWorkspace}))),ActivityWorkspace=ActivityWorkspaceLoad.Component;
const TimelineWorkspaceLoad=deferredWorkspace(()=>import('./TimelineWorkspace.tsx').then(m=>({default:m.TimelineWorkspace}))),TimelineWorkspace=TimelineWorkspaceLoad.Component;
import {TaskFocusDetails} from './TaskFocusDetails.tsx';
import {TaskPlanEditor} from './TaskPlanEditor.tsx';
import {TaskStatusSettings} from '../../../components/TaskStatusSettings.jsx';
import {statusOptions,effectiveStatus} from '../../../core/v3/task-status.ts';
import type {StatusConfig} from '../../../core/v3/contracts.ts';
import {useEffect,useMemo,useRef,useState,Suspense} from 'react';
import type {ComponentType,ReactNode,FormEvent} from 'react';
import {ListTodo,List,Trash2,Plus,RefreshCw,History,ChevronLeft,ChevronRight,Undo2,CalendarDays,CalendarRange,CalendarClock,ChartNoAxesGantt,Kanban,Grid2X2,Filter,Repeat,Timer,Gift,Receipt,CalendarPlus,Bookmark,Inbox,AlertCircle,Sun,Clock,CheckCircle2,Target,ChartNoAxesCombined,Workflow,ChevronRight as BreadcrumbArrow,FileText,Layers,Flag,MoreHorizontal,Pencil,Sunrise,CalendarX,Copy,Folder,Tag,FolderInput,GripVertical,ListChecks,Link2,Paperclip,ListTree} from 'lucide-react';
import {Empty,Menu,ContextMenu,InlineTitle} from '../../../ui.jsx';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';
import {SidebarRow} from '../../../components/SidebarRow.jsx';
import {DetailSurface} from '../../../components/DetailSurface.jsx';
import {DetailSection} from '../../../components/DetailSection.jsx';
import {useDetailDensity} from '../../../components/useDetailDensity.js';
import {TaskTitle} from '../../../components/TaskTitle.jsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {useTaskListMotion} from '../../../components/useTaskListMotion.js';
import {TaskRow as OriginalTaskRow} from '../TaskRow.jsx';
import {desktopSelection} from '../../../core/task-list-interaction.js';
import {defaults as shortcutDefaults,shortcutAction} from '../../../core/shortcuts.js';
import {rowPresentation,rowScheduleCommand,scheduleUndoReceipt,undoRowSchedule,canScheduleRow,canReorderRows,rowReorderCommand,canDragSectionRows,sectionDropCommand} from './row-presentation.ts';
const GoalsWorkspace=deferredWorkspace(()=>import('./GoalsWorkspace.tsx').then(m=>({default:m.GoalsWorkspace}))).Component;
const TaskReview=deferredWorkspace(()=>import('./ReviewWorkspace.tsx').then(m=>({default:m.ReviewWorkspace}))).Component;
const WorkflowWorkspaceLoad=deferredWorkspace(()=>import('./WorkflowWorkspace.tsx').then(m=>({default:m.WorkflowWorkspace}))),WorkflowWorkspace=WorkflowWorkspaceLoad.Component;
import {CommandPalette} from '../../../command-palette.jsx';
import type {SearchHit,SearchScope} from '../../../core/v3/command-search.ts';
import type {ReviewRange,ReviewModel} from '../../../core/v3/review.ts';
import {DesktopNav} from '../../../layouts/DesktopNav.jsx';
import {WorkspaceFrame,WorkspaceToolbar} from '../../../layouts/WorkspaceFrame.tsx';
import {MobileNav} from '../../../layouts/mobile/MobileNav.jsx';
import {WorkspaceSidebar} from '../../../layouts/WorkspaceSidebar.jsx';
import {WorkspaceHeading,TaskCaptureBar,TaskListGroups} from '../../../task-list.jsx';
import {TaskViewMenu} from '../../../components/TaskViewMenu.jsx';
import {LIST_LAYOUT_KEY,TASK_PINS_KEY,readListLayouts,defaultListLayout,listLayoutScope,saveListLayout,readTaskPins,toggleTaskPin,normalizeListLayout,layoutRows,LIST_PRESETS_KEY,readListPresets,saveListPreset} from './list-layout.ts';
import type {ListLayout,TaskBucket,ListPreset} from './list-layout.ts';
import {SidebarSortable} from '../../../layouts/SidebarSortable.jsx';
import {DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,closestCenter} from '@dnd-kit/core';
import {SortableContext,useSortable,verticalListSortingStrategy,sortableKeyboardCoordinates,arrayMove} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {Disclosure} from '../../../design-system/Disclosure.jsx';
import {usePanelLayout,PanelHandle} from '../../../panel-layout.jsx';
import {MarkdownNotes} from '../../../detail-tools.jsx';
import {detailCloseDuration,useDetailMotion} from '../../../components/useDetailMotion.js';
import {memoryPreferences} from './ui-preferences.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {AttachmentPort} from '../../../services/v3/attachment-service.ts';

import {PropertyGrid} from '../../../components/EditableProperty.jsx';
import {SearchField} from '../../../design-system/Controls.jsx';
import {canonical,nextCounter} from '../../../core/v3/contracts.ts';
import type {Command,EntityId,TaskFields,TaskRow,TaskTiming,ListRow,Cursor,Priority,CatalogRow,SmartFilter} from '../../../core/v3/contracts.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import type {TaskPageQuery,TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
const PlanningWorkspaceLoad=deferredWorkspace(()=>import('./PlanningWorkspace.tsx').then(m=>({default:m.PlanningWorkspace}))),PlanningWorkspace=PlanningWorkspaceLoad.Component;
import type {PlanningMode} from '../../../core/v3/planning.ts';
const SmartListsLoad=deferredWorkspace(()=>import('./SmartLists.tsx').then(m=>({default:m.SmartLists}))),SmartLists=SmartListsLoad.Component;
const BusinessWorkspaceLoad=deferredWorkspace(()=>import('./BusinessWorkspace.tsx').then(m=>({default:m.BusinessWorkspace}))),BusinessWorkspace=BusinessWorkspaceLoad.Component;
import {moduleNames,planningNames,type ModuleKind} from './workspace-metadata.ts';
import {TaskExtensionsEditor} from './TaskExtensions.tsx';
import {TaskScheduleProperties} from './TaskScheduleProperties.tsx';
import {TaskTags} from './TaskTags.tsx';
import {TaskOrganizationEditor,TaskGroupEditor,browseQuery} from './TaskOrganization.tsx';
import type {BrowseQuery,TaskView} from '../../../core/v3/task-query.ts';
import {newEntityId,editTask,patchTask,civilEditorValue,civilEditorChange,civilDeadlineChange,organizeTask,taskFields,taskTiming,scheduleTask,moveTask,priorityFromInput,temporalLabel,taskEditFingerprint,completeSelected,reorderList,saveTaskTemplate,bulkPriority,duplicateTaskFromView} from './task-intents.ts';
import './task-workspace.css';

type CatalogDialog={kind:'list'|'folder'|'tag'|'section';listId?:EntityId;mode:'create'|'rename'|'move'|'appearance';row?:ListRow|CatalogRow;version:Cursor};
const OriginalDetail=TaskDetail as unknown as ComponentType<{source:Record<string,unknown>}>;
const OriginalDateTime=TaskDateTimeProperties as unknown as ComponentType<{date:string;time:string;locked:boolean;planLocked:boolean;dateLocked:boolean;timeLocked:boolean;dateLabel:string|null;timeLabel:string|null;onDate:(v:string)=>void;onTime:(v:string)=>void;showDate?:boolean;showTime?:boolean}>;
const OriginalDeadline=TaskDeadlineProperty as unknown as ComponentType<{task:{deadline:string;status:string;completedAt:string|null};locked:boolean;patch:(p:{deadline:string})=>void;label:string|null}>;
const OriginalDuration=TaskDurationProperty as unknown as ComponentType<{duration:number;locked:boolean;max:number;onChange:(v:number)=>void}>;
const OriginalPoints=TaskPointsProperty as unknown as ComponentType<{points:number;locked:boolean;onChange:(v:number)=>void}>;
const OriginalAdvancedPlan=TaskAdvancedPlan as unknown as ComponentType<{open:boolean;onToggle:(v:boolean)=>void;summary:string[];children:ReactNode;after:ReactNode}>;
type StatusOption=ReturnType<typeof statusOptions>[number];
const OriginalList=TaskListProperty as unknown as ComponentType<{list:ListRow;lists:ListRow[];locked:boolean;disabled:boolean;onChange:(value:string)=>void;label:string;controlLabel:string;className:string}>;
const OriginalProgress=TaskProgressProperty as unknown as ComponentType<{task:{title:string;status:string;manualProgress?:number};summary:{total:number;done:number}|null;locked:boolean;editable:boolean;onChange:(value:number|undefined,expected:number|undefined)=>void}>;
const OriginalStatus=TaskStatusProperty as unknown as ComponentType<{status:string;selected:StatusOption|null;options:StatusOption[];locked:boolean;disabled:boolean;onChange:(value:string)=>void}>;
const OriginalPriority=TaskPriorityProperty as unknown as ComponentType<{priority:Priority;locked:boolean;onChange:(value:Priority)=>void}>;
function EditCatalog({dialog,folders,busy,stale,onSave,onClose,open,onExited,onPresented}:DialogPresentation&{dialog:CatalogDialog;folders:CatalogRow[];busy:boolean;stale:boolean;onSave:(name:string,folder:EntityId|null,appearance?:ListAppearance|null,firstTask?:string)=>void;onClose:()=>void}){
 const [name,setName]=useState(dialog.row?.name??''),[folder,setFolder]=useState<EntityId|null>(dialog.row?.kind==='list'?dialog.row.folderId:null);
 const label={list:'清单',folder:'文件夹',tag:'标签',section:'分组'}[dialog.kind];
 const row=dialog.row;
 const baseAppearance=row&&row.kind!=='section'&&row.color!==undefined?{color:row.color,icon:row.kind==='list'?row.icon??'':''}:null;
 const [appearance,setAppearance]=useState<ListAppearance|null>(baseAppearance),[firstTask,setFirstTask]=useState(''),[appearanceOpen,setAppearanceOpen]=useState(dialog.mode==='appearance');
 const editAppearance=dialog.kind!=='section'&&(dialog.mode==='create'||dialog.mode==='appearance');
 const setColor=(color:string)=>setAppearance(v=>({color,icon:v?.icon??''}));
 const setIcon=(icon:string)=>setAppearance(v=>({color:v?.color??'#778396',icon}));
 const dirty=dialog.mode==='appearance'?canonical(appearance)!==canonical(baseAppearance):dialog.mode==='move'?dialog.row?.kind==='list'&&folder!==dialog.row.folderId:name!==(dialog.row?.name??'')||dialog.mode==='create'&&(!!firstTask||canonical(appearance)!==canonical(baseAppearance));
 const close=()=>{if(!busy&&(!dirty||window.confirm('放弃未保存的分类编辑？')))onClose()};
 return <Modal open={open} onClose={close} title={dialog.mode==='appearance'?label+'外观':(dialog.mode==='create'?'新建':dialog.mode==='move'?'移动':'重命名')+label} className="entity-dialog" description={undefined} onCloseAutoFocus={undefined} onExited={onExited} onPresented={onPresented}><form onSubmit={e=>{e.preventDefault();if(name.trim()&&!busy&&!stale&&dirty&&(!appearance||validListAppearance(appearance)))onSave(name.trim(),folder,editAppearance?appearance:undefined,firstTask.trim())}}>
  {stale&&<p role="alert">工作空间已变化，请关闭后重新打开此编辑。</p>}
  {dialog.mode==='move'?<label className="field"><span>文件夹</span><SharedSelect aria-label="所属文件夹" value={folder??''} disabled={busy||stale} onValueChange={v=>setFolder(v?folders.find(f=>f.id===v)?.id??null:null)}><Option value="">无</Option>{folder&&!folders.some(f=>f.id===folder)&&<Option value={folder}>当前文件夹</Option>}{folders.map(f=><Option key={f.id} value={f.id}>{f.name}</Option>)}</SharedSelect></label>:dialog.mode==='appearance'?<p className="muted small">{name}</p>:<label className="field"><span>名称</span><input className="dialog-input" aria-label={dialog.kind==='list'&&dialog.mode==='create'?'新清单名称':dialog.kind==='section'&&dialog.mode==='create'?'新分组名称':'分类名称'} autoFocus value={name} maxLength={200} disabled={busy||stale} onChange={e=>setName(e.target.value)} required/></label>}
  {dialog.kind==='list'&&dialog.mode==='create'&&<label className="field"><span>首个任务（可选）</span><input className="dialog-input" aria-label="清单首个任务（可选）" value={firstTask} maxLength={1000} disabled={busy||stale} onChange={e=>setFirstTask(e.target.value)}/></label>}
  {editAppearance&&dialog.mode==='create'&&<button type="button" className="text-link" aria-expanded={appearanceOpen} onClick={()=>setAppearanceOpen(v=>!v)}>图标与颜色</button>}
  {editAppearance&&appearanceOpen&&<fieldset disabled={busy||stale} className="v3-appearance-fields">{dialog.kind==='list'&&<div className="entity-list-icon"><span className="muted">清单图标</span><ListIconPicker value={appearance?.icon??''} onChange={setIcon} color={appearance?.color??'#778396'} listId={dialog.row?.id} allowCustom={false}/></div>}<label className="field"><span>颜色</span><ColorControl value={appearance?.color??'#778396'} onChange={setColor}/></label><Button type="button" disabled={!appearance||busy||stale} onClick={()=>setAppearance(null)}>恢复默认外观</Button><p className="muted small">{dialog.kind==='list'?'颜色与内置图标随清单同步。自定义 Emoji 暂不支持。':'颜色随分类同步。'}</p></fieldset>}
  <div className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>取消</button><button className="primary" disabled={busy||stale||!name.trim()||!dirty}>{dialog.kind==='list'&&dialog.mode==='create'?'创建清单':dialog.kind==='section'&&dialog.mode==='create'?'创建分组':'保存分类'}</button></div>
 </form></Modal>;
}
function OrderRow({row,index,count,disabled,move}:{row:TaskRow;index:number;count:number;disabled:boolean;move:(i:number,delta:number)=>void}){
 const sortable=useSortable({id:row.id,disabled});
 return <div ref={sortable.setNodeRef} className="v3-history-row task-row" style={{transform:CSS.Translate.toString(sortable.transform),transition:sortable.transition}}><button type="button" className="icon-button drag-handle" aria-label={'拖动 '+row.title} ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}><GripVertical size={15}/></button><span>{row.title}</span><Button compact disabled={disabled||index===0} aria-label={'上移 '+row.title} onClick={()=>move(index,-1)}>↑</Button><Button compact disabled={disabled||index===count-1} aria-label={'下移 '+row.title} onClick={()=>move(index,1)}>↓</Button></div>
}

type Workspace=Awaited<ReturnType<V3Application['taskWorkspace']>>;
type Detail=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type HistoryRows=Awaited<ReturnType<V3Application['history']>>;
const message=(e:unknown)=>e instanceof Error?e.message:String(e);
const PAGE_SIZE=50;
const FIRST_PAGE: (TaskPageToken|null)[]=[null];
type RowSelectionEvent={shiftKey?:boolean;ctrlKey?:boolean;metaKey?:boolean};
type RowProps={
 task:ReturnType<typeof rowPresentation>['task'];lists:ListRow[];tags:CatalogRow[];selected:boolean;checked:boolean;
 toggle:(range:boolean)=>void;select:()=>void;chooseRow:(e:RowSelectionEvent)=>void;onHold?:()=>void;
 saveTemplate?:()=>void;duplicate?:()=>void;move?:()=>void;finish:()=>void;reopen:()=>void;remove:()=>void;restore:()=>void;today:string;showCustomStatuses:boolean;onStatusChange:(value:string)=>void;
 manual:boolean;blockedTask:boolean;pinned:boolean;togglePin:()=>void;conflict:boolean;schedule:(date:string)=>void;updateFields:(patch:{priority?:Priority;date?:string;stage?:string})=>void;
 toggleTag:(id:EntityId)=>void;compactLayout:boolean;shortcuts:ReturnType<typeof shortcutDefaults>;navigate:(key:string,range:boolean)=>void;
 fields:string[];inlineEdit:boolean;beginInline:()=>void;endInline:(restoreFocus:boolean)=>void;saveInline:(title:string,previous:string,restoreFocus:boolean)=>void;
 source:ReturnType<typeof rowPresentation>['source']&{busy:boolean;completionDisabled:boolean;selectionDisabled:boolean;checklist:{total:number;done:number}|null;actionTags:CatalogRow[];openDate?:()=>void};
};
const SharedTaskRow=OriginalTaskRow as unknown as ComponentType<RowProps>;
const rowShortcuts=shortcutDefaults();
const OriginalSidebar=WorkspaceSidebar as unknown as ComponentType<Record<string,unknown>>;
const SharedHeading=WorkspaceHeading as unknown as ComponentType<Record<string,unknown>>;
const SharedCapture=TaskCaptureBar as unknown as ComponentType<Record<string,unknown>>;
const SharedListGroups=TaskListGroups as unknown as ComponentType<Record<string,unknown>>;
const SharedViewMenu=TaskViewMenu as unknown as ComponentType<Record<string,unknown>>;
const viewIcons={today:Sun,upcoming:CalendarRange,all:ListTodo,overdue:AlertCircle,recurring:Repeat,someday:Clock,completed:CheckCircle2};
const planningIcons={month:CalendarDays,week:CalendarRange,day:CalendarClock,timeline:ChartNoAxesGantt,board:Kanban,matrix:Grid2X2};
const moduleIcons={series:Repeat,habit:CheckCircle2,focus:Timer,reward:Gift,redemption:Receipt,calendar:CalendarPlus,template:Bookmark,stats:ChartNoAxesCombined,field:List};

const views:readonly [TaskView,string][]=[['today','今天'],['upcoming','最近七天'],['all','所有任务'],['overdue','已过期'],['recurring','重复任务'],['someday','随时'],['completed','已完成']];
const localDay=()=>{const now=new Date();return String(now.getFullYear()).padStart(4,'0')+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0')};
const reasons:Record<string,string>={'section-membership-conflict':'分组成员或任务版本已变化，请同步后重新预览','section-not-empty':'分组仍有任务引用（包括已完成和回收站），请先迁移任务','section-read-budget':'清单超过安全检查容量，暂不能删除分组','section-not-found':'分组已不存在','plan-locked':'计划已锁定，请先解锁','field-conflict':'其他设备修改了相同字段','revision-conflict':'任务版本已变化','predecessor-conflict':'前置操作存在冲突','dependency-blocked':'前置任务未完成','lifecycle-conflict':'任务状态已变化','batch participant locked':'任务正在等待批量操作确认','list-membership-conflict':'清单成员已变化','checklist-window-conflict':'检查清单或排序边界已变化，请重新操作','checklist-append-conflict':'其他设备已追加检查项，请同步后重试','view-changed':'本地数据已变化，请重新读取后操作','relationship-cycle':'任务关系不能形成循环'};
const explain=(s:string)=>s==='batch requires confirmed inputs'?'批量操作要求输入任务已同步确认，请先同步后重试':reasons[s]??s;

type Run=(work:()=>Promise<unknown>,success?:()=>void)=>Promise<boolean>;
const contentFirstOrder=['notes','checklist','plan','organization','children','relations','resources','activity'];
const foldedDetailSections=new Set(['plan','organization','children','relations','resources','activity']);
function TaskEditor({app,detail,lists,busy,closing,run,onClose,closeRequest,leaveRequest,onChecklistPage,onDirty,onFilterTag,compact,preferences,resizeHandle,onMotionTouch,attachments,onOpen,onTemplateSaved,onGroupCatalog}:{app:V3Application;detail:Detail;lists:ListRow[];busy:boolean;closing:boolean;run:Run;onClose:()=>void;closeRequest:React.RefObject<(()=>void)|null>;leaveRequest:React.RefObject<((next:()=>void)=>void)|null>;onChecklistPage:(id?:EntityId)=>void;onDirty:(dirty:boolean)=>void;onFilterTag:(id:EntityId)=>void;compact:boolean;preferences:UiPreferences;resizeHandle:ReactNode;onMotionTouch:(panel:HTMLElement)=>void;attachments?:AttachmentPort;onOpen:(id:EntityId)=>void;onTemplateSaved:()=>void;onGroupCatalog:(row?:CatalogRow)=>void}){
 const task=detail.task;
 const [organizationOpen,setOrganizationOpen]=useState(false),[extensionsOpen,setExtensionsOpen]=useState(false),[extensionsDirty,setExtensionsDirty]=useState(false),[notesExpanded,setNotesExpanded]=useState(false);
 const execute=(c:Command)=>app.executeFromView(c,detail.viewVersion);
 const [base,setBase]=useState(task),[fields,setFields]=useState<TaskFields>(()=>taskFields(task)),[timing,setTiming]=useState<TaskTiming>(()=>taskTiming(task)),[points,setPoints]=useState(String(task.points)),[progress,setProgress]=useState<number|null>(task.manualProgress??null),[item,setItem]=useState('');
 const fieldsDirty=canonical(fields)!==canonical(taskFields(base)),timingDirty=canonical(timing)!==canonical(taskTiming(base)),pointsDirty=points!==String(base.points),progressDirty=progress!==(base.manualProgress??null);
 const dirty=fieldsDirty||timingDirty||pointsDirty||progressDirty;
 const draftKey=canonical([base.revision,fields,timing,points,progress]);
 const [autoSave,setAutoSave]=useState(()=>{try{return preferences.getItem('todo-v3-detail-save-mode')!=='manual'}catch{return true}}),[failedDraft,setFailedDraft]=useState<string|null>(null),[composing,setComposing]=useState(false);
 const savingRef=useRef(false);
 const setSaveMode=()=>{const next=!autoSave;try{preferences.setItem('todo-v3-detail-save-mode',next?'auto':'manual')}catch{}setAutoSave(next)};
 const validDraft=!!fields.title.trim()&&/^-?[0-9]+$/.test(points)&&Number.isInteger(Number(points))&&Math.abs(Number(points))<=99999;
 const saveKind=()=>{const kinds=(['fields','timing','points','progress'] as const).filter((_,i)=>[fieldsDirty,timingDirty,pointsDirty,progressDirty][i]);return kinds.length===1?kinds[0]:'all' as const};
 const [awaitView,setAwaitView]=useState<Cursor|null>(null);
 const waiting=awaitView!==null&&BigInt(detail.viewVersion)<=BigInt(awaitView);
 const stale=!waiting&&taskEditFingerprint(task)!==taskEditFingerprint(base);
 const [planEdit,setPlanEdit]=useState<{task:TaskRow;version:Cursor}|null>(null);
 const planPresence=useRetainedDialog(planEdit);
 const unsaved=dirty||!!item.trim()||extensionsDirty||notesExpanded||!!planEdit;
 useEffect(()=>{onDirty(unsaved);return()=>onDirty(false)},[unsaved,onDirty]);
 const reset=(row:TaskRow)=>{setFailedDraft(null);setAwaitView(null);setBase(row);setFields(taskFields(row));setTiming(taskTiming(row));setPoints(String(row.points));setProgress(row.manualProgress??null)};
 useEffect(()=>{if(waiting)return;if(awaitView!==null)setAwaitView(null);if(!dirty&&stale)reset(task)},[task,dirty,stale,waiting,awaitView]);
 const blocked=busy||waiting||stale||task.status!=='pending';
 const civilStart=civilEditorValue(timing.start),civilDeadline=civilEditorValue(timing.deadline);
 const dateTimeProps={date:civilStart.date,time:civilStart.time,locked:blocked,planLocked:!!task.plan?.locked,dateLocked:civilStart.absolute,timeLocked:civilStart.absolute||!civilStart.date,dateLabel:civilStart.label,timeLabel:civilStart.absolute?'保留绝对时间':!civilStart.date?'请先设置日期':null,onDate:(date:string)=>setTiming(t=>({...t,start:civilEditorChange(t.start,'date',date)})),onTime:(time:string)=>setTiming(t=>({...t,start:civilEditorChange(t.start,'time',time)}))};

 const [advancedOpen,setAdvancedOpen]=useState(!!(task.taskPeriod||task.plan||task.points));
 // Forms can be saved individually without losing the other draft sections.
 const commit=async(kind:'fields'|'timing'|'points'|'progress'|'all')=>{
  if(blocked||closing||composing||notesExpanded||!validDraft||!dirty||savingRef.current)return false;
  savingRef.current=true;
  try{
  const ok=await run(async()=>{
   let command:Command|null=null;
   if(kind==='fields')command=editTask(base,fields);
   if(kind==='timing')command=scheduleTask(base,timing);
   if(kind==='points'){const n=Number(points);if(!/^-?[0-9]+$/.test(points)||!Number.isInteger(n)||Math.abs(n)>99999)throw Error('积分必须为 -99999 至 99999 的整数');if(n!==base.points)command={type:'task.points',id:base.id,baseRevision:base.revision,points:n}}
   if(kind==='progress'&&progress!==(base.manualProgress??null))command={type:'task.patch',id:base.id,baseRevision:base.revision,patch:{manualProgress:progress}};
   if(kind==='all'){
    const n=Number(points);
    if(!/^-?[0-9]+$/.test(points)||!Number.isInteger(n)||Math.abs(n)>99999)throw Error('积分必须为 -99999 至 99999 的整数');
    command=patchTask(base,fields,timing,n,progress);
   }
   if(!command)return;
   let savedAgainst=detail.viewVersion;
   try{await execute(command)}catch(e){
    // A different tab may have committed an unrelated task since this view
    // was read. Retry once only after an atomic fresh detail read confirms
    // this task's original revision and all editable domain fields.
    if(!(e instanceof Error)||e.message!=='view-changed')throw e;
    const latest=await app.taskDetail(base.id);
    if(!latest||taskEditFingerprint(latest.task)!==taskEditFingerprint(base))throw e;
    await app.executeFromView(command,latest.viewVersion);savedAgainst=latest.viewVersion;
   }
   // Only advance to our predicted revision. Do not silently rebase other
   // unsaved sections onto a newer remote row. The next read validates it.
   const expected={...base,revision:nextCounter(base.revision,'revision'),...(kind==='all'?{...fields,...timing,points:Number(points)}:kind==='fields'?fields:kind==='timing'?timing:kind==='points'?{points:Number(points)}:{})};
   if(kind==='progress'||kind==='all'){if(progress===null)delete expected.manualProgress;else expected.manualProgress=progress}
   setAwaitView(savedAgainst);setBase(expected);
   if(kind==='fields'||kind==='all')setFields(taskFields(expected));
   if(kind==='timing'||kind==='all')setTiming(taskTiming(expected));
   if(kind==='points'||kind==='all')setPoints(String(expected.points));
   if(kind==='progress'||kind==='all')setProgress(expected.manualProgress??null);
  });
  setFailedDraft(ok?null:draftKey);return ok;
  }finally{savingRef.current=false}
 };
 // Coalesce edits into one local transaction. Do not retry a rejected draft
 // in a loop, save during IME composition, or overwrite a changed revision.
 useEffect(()=>{
  if(!autoSave||!dirty||blocked||closing||composing||notesExpanded||extensionsDirty||planEdit||!validDraft||failedDraft===draftKey)return;
  const timer=setTimeout(()=>{void commit(saveKind())},900);
  return()=>clearTimeout(timer);
 },[autoSave,dirty,blocked,closing,composing,notesExpanded,extensionsDirty,planEdit,validDraft,failedDraft,draftKey,detail.viewVersion]);
 const guardLeave=(next:()=>void)=>{
  if(savingRef.current||waiting)return;
  if(autoSave&&dirty&&!blocked&&!composing&&!notesExpanded&&!extensionsDirty&&!item.trim()&&!planEdit&&validDraft&&failedDraft!==draftKey){void commit(saveKind()).then(ok=>{if(ok)next()});return}
  if(!unsaved||window.confirm('放弃尚未保存的任务编辑？'))next();
 };
 const guardClose=()=>guardLeave(onClose);
 useEffect(()=>{closeRequest.current=guardClose;leaveRequest.current=guardLeave;return()=>{if(closeRequest.current===guardClose)closeRequest.current=null;if(leaveRequest.current===guardLeave)leaveRequest.current=null}});
 const [densities,changeDensity,sectionOrder,reorderSection]=useDetailDensity(preferences,contentFirstOrder) as [Record<string,string>,(id:string,mode:string)=>void,string[],(id:string,over:string)=>void];
 const inspectorSensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
 const visibleSections=sectionOrder.filter((id:string)=>['plan','organization','notes','checklist','children','relations','resources','activity'].includes(id));
 const density=(id:string)=>densities[id]||(foldedDetailSections.has(id)?'title':'full');
 const moveSection=(id:string,delta:number)=>{const target=visibleSections[visibleSections.indexOf(id)+delta];if(target)reorderSection(id,target)};
 const Section=DetailSection as unknown as ComponentType<{id:string;title:string;icon:typeof ListTodo;children:ReactNode;meta?:ReactNode;summary?:ReactNode;density:string;onDensityChange:(mode:string)=>void;onMove:(delta:number)=>void}>;
 const detailRef=useRef<HTMLDivElement>(null);
 const lifecycleBlocked=busy||waiting||unsaved||stale;
 const act=(type:'task.complete'|'task.reopen'|'task.restore'|'task.delete')=>{if(!lifecycleBlocked&&(type==='task.delete'||type==='task.restore'||task.occurrence?.mode!=='completion')&&(type!=='task.complete'||!detail.blockers.length))void run(()=>execute({type,id:task.id,baseRevision:task.revision}))};
 const revealPlan=(action:string)=>{if(action==='date'){const trigger=detailRef.current?.querySelector<HTMLButtonElement>('.v3-detail-quick .date-trigger');if(trigger){trigger.focus();trigger.click();return}}changeDensity('plan','full');requestAnimationFrame(()=>{const section=detailRef.current?.querySelector('[data-detail-section=plan]');section?.scrollIntoView({block:'nearest',behavior:'instant'});section?.querySelector<HTMLButtonElement>('.detail-section-toggle')?.focus({preventScroll:true})})};
 const section=(id:string,title:string,icon:typeof ListTodo,body:ReactNode,summary?:ReactNode,meta?:ReactNode)=><Section key={id} id={id} title={title} icon={icon} density={density(id)} onDensityChange={mode=>changeDensity(id,mode)} onMove={delta=>moveSection(id,delta)} summary={summary} meta={meta}>{body}</Section>;

 return <DetailSurface compact={compact} closing={closing} onClose={guardClose} title="任务详情" className="v3-inspector" headerActions={!task.deletedAt&&<Menu trigger={<button type="button" className="icon-button" aria-label="详情操作" title="详情操作"><MoreHorizontal size={18}/></button>} items={[...(task.status==='pending'?[{label:'保存模板',icon:Copy,disabled:lifecycleBlocked,run:()=>void run(()=>saveTaskTemplate(app,task,detail.viewVersion,newEntityId()),onTemplateSaved)}]:[]),{label:'移入回收站',icon:Trash2,danger:true,disabled:lifecycleBlocked,run:()=>act('task.delete')}]} open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined}/>} resizeHandle={resizeHandle} onMotionTouch={onMotionTouch}>
  <OriginalDetail source={{task,locked:task.status!=='pending',compactLayout:compact,detailRef,sectionOrder:visibleSections,sensors:inspectorSensors,effectiveDensity:density,changeDensity,reorderSection,revealPlan,focusAvailable:false,quietActions:true,actionsDisabled:lifecycleBlocked,completeDisabled:task.occurrence?.mode==='completion'||task.status==='pending'&&detail.blockers.length>0,reopenDisabled:task.occurrence?.mode==='completion',finish:()=>act('task.complete'),reopen:()=>act('task.reopen'),restore:()=>act('task.restore'),remove:()=>act('task.delete'),saveTemplate:()=>void run(()=>saveTaskTemplate(app,task,detail.viewVersion,newEntityId()),onTemplateSaved),onClose:guardClose,
   onCompositionStartCapture:()=>setComposing(true),onCompositionEndCapture:()=>setComposing(false),
   notice:<>{stale&&<div className="v3-notice" role="alert">任务已更新。保留了你的草稿，请核对后重新编辑。<Button disabled={busy} onClick={()=>{if(window.confirm('放弃当前草稿并载入新版本？')){reset(task);setItem('')}}}>载入新版本</Button></div>}{task.status==='deleted'&&<p className="muted">已移入回收站</p>}</>,
   titleEditor:<TaskTitle maxLength={1000} value={fields.title} readOnly={blocked||task.status!=='pending'} onChange={(e:React.ChangeEvent<HTMLTextAreaElement>)=>setFields(f=>({...f,title:e.target.value}))}/>,
   editStatus:task.status==='pending'?<div className="v3-edit-status"><span role="status">{stale?'版本已变化':waiting||busy&&dirty?'正在保存…':failedDraft===draftKey?'保存失败，草稿已保留':dirty?(!validDraft?'请检查标题或积分':autoSave?'等待自动保存…':'有未保存的修改'):'已保存到本机'}</span><div className="v3-edit-status-actions">{dirty&&<button type="button" className="text-link" disabled={blocked||closing||composing||notesExpanded||!validDraft} onClick={()=>void commit(saveKind())}>{failedDraft===draftKey?'重试保存':'保存任务'}</button>}<button type="button" className="text-link" aria-pressed={autoSave} disabled={blocked||closing} onClick={setSaveMode}>{autoSave?'自动保存：开':'自动保存：关'}</button></div></div>:null,
   quickProperties:<div className="v3-detail-quick" role="group" aria-label="任务快捷属性"><OriginalDateTime showTime={false} {...dateTimeProps}/><OriginalPriority priority={fields.priority} locked={blocked||task.status!=='pending'} onChange={priority=>setFields(f=>({...f,priority}))}/><OriginalList className="v3-quick-list" label="所属清单" controlLabel="移动任务" list={detail.list} lists={lists.some(l=>l.id===task.listId)?lists:[detail.list,...lists]} locked={task.status!=='pending'} disabled={blocked||unsaved} onChange={value=>{if(blocked||unsaved)return;const target=lists.find(l=>l.id===value);if(target){const c=moveTask(task,target.id);if(c)void run(()=>execute(c))}}}/></div>,
   sectionCards:[
    section('plan','时间、提醒与计划',CalendarDays,<><PropertyGrid>
    <OriginalDateTime showDate={false} {...dateTimeProps}/>
    <OriginalDeadline task={{deadline:civilDeadline.date+(civilDeadline.time?'T'+civilDeadline.time:''),status:task.status,completedAt:task.completedAt}} label={civilDeadline.label} locked={blocked||civilDeadline.absolute} patch={({deadline})=>setTiming(t=>({...t,deadline:civilDeadlineChange(t.deadline,deadline)}))}/>
    <TaskScheduleProperties app={app} task={task} version={detail.viewVersion} visible={density('plan')==='full'} disabled={blocked||unsaved} run={run}/>
    <OriginalDuration duration={timing.durationMinutes} locked={blocked} max={10080} onChange={durationMinutes=>setTiming(t=>({...t,durationMinutes}))}/>
   </PropertyGrid>

   <TaskFocusDetails key={task.id} app={app} task={task} version={detail.viewVersion} visible={density('plan')==='full'}/>
   <OriginalAdvancedPlan open={advancedOpen} onToggle={setAdvancedOpen} summary={[...(task.taskPeriod?['已设周期']:[]),...(Number(points)?['积分 '+points+' 分']:[])]} after={<><div className="v3-actions"><Button disabled={blocked||unsaved} onClick={()=>setPlanEdit({task,version:detail.viewVersion})}>编辑规划时间块</Button></div>{planPresence.value&&<TaskPlanEditor key={planPresence.session} open={planPresence.open} onExited={planPresence.onExited} onPresented={planPresence.onPresented} app={app} task={planPresence.value.task} version={planPresence.value.version} currentVersion={detail.viewVersion} disabled={busy||waiting} run={run} onClose={()=>setPlanEdit(null)}/>}</>}>
    <div className="editable-property"><span className="property-label">任务周期</span><div className="property-value">{!blocked&&!unsaved?<TaskPeriod task={{taskPeriod:task.taskPeriod,date:dayProjector(Intl.DateTimeFormat().resolvedOptions().timeZone)(task.start)??'',deadline:dayProjector(Intl.DateTimeFormat().resolvedOptions().timeZone)(task.deadline)??''}} compact={compact} onChange={(period:import('../../../core/v3/contracts.ts').ExecutionPeriod|undefined,expected:import('../../../core/v3/contracts.ts').ExecutionPeriod|null)=>{if(canonical(task.taskPeriod??null)!==canonical(expected))return;void run(()=>execute({type:'task.patch',id:task.id,baseRevision:task.revision,patch:{taskPeriod:period??null}}))}}/>:<span>{task.taskPeriod?task.taskPeriod.start+' → '+task.taskPeriod.end:'未设置'}</span>}</div></div>
    <div className="editable-property"><span className="property-label">规划占位</span><div className="property-value">{task.plan?.minutes??task.durationMinutes} 分钟 · {task.plan?.segments.length??0} 个补充段{task.plan?.locked?' · 已锁定':''}</div></div>
    <OriginalPoints points={Number(points)} locked={blocked} onChange={v=>setPoints(String(v))}/>
   </OriginalAdvancedPlan>
</>,[civilStart.time?civilStart.time:'',task.deadline?'截止 '+temporalLabel(task.deadline):'',task.plan?.locked?'计划锁定':''].filter(Boolean).join(' · ')),
    section('organization','组织与状态',Layers,<>
   <PropertyGrid>
    <OriginalProgress task={{title:task.title,status:task.status,manualProgress:progress??undefined}} summary={detail.checklistSummary} editable locked={blocked} onChange={(value,expected)=>{if(!blocked&&(progress??undefined)===expected)setProgress(value??null)}}/>
    <OriginalStatus status={task.status==='deleted'?'trash':task.status==='completed'?'completed':task.stage??'todo'} selected={effectiveStatus(task,detail.list)} options={statusOptions(detail.list)} locked={task.status!=='pending'} disabled={blocked||unsaved} onChange={value=>{if(!blocked&&!unsaved)void run(()=>execute({type:'task.stage',id:task.id,baseRevision:task.revision,listRevision:detail.list.revision,value}))}}/>
    <TaskExecutionHold app={app} task={task} version={detail.viewVersion} disabled={blocked||unsaved} run={run}/>
   </PropertyGrid>
   <TaskGroupEditor app={app} task={task} version={detail.viewVersion} visible={density('organization')==='full'} disabled={blocked||unsaved} run={run} onCatalog={onGroupCatalog}/>
   {(task.occurrence||detail.blockers.length>0)&&<div className="v3-form">
    {task.occurrence&&<p className="muted">重复实例 · {task.occurrence.day}（在时间、提醒与计划中管理）</p>}
    {detail.blockers.length>0&&<p role="status" className="muted">还有 {detail.blockers.length} 个未完成前置任务</p>}
   </div>}
</>,task.manualProgress!=null?task.manualProgress+'%':undefined),
    section('notes','备注与标签',FileText,<><TaskTags app={app} task={task} version={detail.viewVersion} disabled={blocked||unsaved} run={run} tags={detail.assignedTags}/><div className="v3-form"><MarkdownNotes showHeading={false} label="备注" maxLength={100000} value={fields.notes} locked={blocked} storage={preferences} taskId={task.id} onExpandedChange={setNotesExpanded} onChange={(notes:string)=>setFields(f=>({...f,notes}))}/></div></>,[fields.notes?fields.notes.trim().slice(0,120):'点击展开添加备注',task.tagIds.length?task.tagIds.length+' 个标签':null].filter(Boolean).join(' · ')),
    section('checklist','检查清单',ListChecks,<><ChecklistSection app={app} task={task} rows={detail.checklist} version={detail.viewVersion} complete={detail.checklistSummary?.total===detail.checklist.length&&!detail.nextChecklist} orderReady={detail.checklistOrderReady} previous={detail.previousChecklist} following={detail.followingChecklist} disabled={blocked||dirty} run={run} item={item} onItem={setItem} onCreated={()=>setItem('')}/>
    {detail.nextChecklist&&<Button disabled={busy} onClick={()=>onChecklistPage(detail.nextChecklist!)}>下一页检查项</Button>}
    {detail.previousChecklist&&<Button compact disabled={busy} onClick={()=>onChecklistPage()}>回到首项</Button>}</>,detail.checklistSummary?detail.checklistSummary.done+'/'+detail.checklistSummary.total:'检查项数量超出读取预算',detail.checklistSummary?detail.checklistSummary.done+'/'+detail.checklistSummary.total:undefined),
    section('children','子任务',ListTree,<ChildSection visible={density('children')==='full'} app={app} task={task} version={detail.viewVersion} onOpen={onOpen} disabled={blocked||unsaved} run={run}/> ),
    section('relations','关联任务',Link2,<>   <Button disabled={busy} onClick={()=>setOrganizationOpen(v=>!v)} aria-expanded={organizationOpen}>组织关系</Button>
   {organizationOpen&&<TaskOrganizationEditor app={app} task={task} version={detail.viewVersion} disabled={blocked||unsaved} run={run} onFilterTag={onFilterTag}/>}
</>,[task.tagIds.length?task.tagIds.length+' 个标签':'',task.parentId?'已有父任务':'',task.dependsOn.length?task.dependsOn.length+' 项前置任务':''].filter(Boolean).join(' · ')),
    section('resources','链接与附件',Paperclip,<>   <Button disabled={busy} aria-expanded={extensionsOpen} onClick={()=>{if(!extensionsOpen||!extensionsDirty||window.confirm('放弃尚未保存的属性草稿？'))setExtensionsOpen(v=>!v)}}>高级任务属性</Button>
   {extensionsOpen&&<TaskExtensionsEditor attachments={attachments} app={app} task={task} version={detail.viewVersion} disabled={blocked||dirty||!!item.trim()} run={run} onDirty={setExtensionsDirty}/>}
</>),
    section('activity','活动与系列历史',History,<ActivitySection visible={density('activity')==='full'} app={app} task={task} version={detail.viewVersion}/>)
   ]}}/>
 </DetailSurface>;
}

type RowDialog={task:TaskRow;version:Cursor;kind:'date'|'move'};
function RowActionDialog({dialog,app,busy,stale,run,onClose,onSaved,open,onExited,onPresented}:DialogPresentation&{dialog:RowDialog;app:V3Application;busy:boolean;stale:boolean;run:Run;onClose:()=>void;onSaved:()=>void}){
 const {task,version,kind}=dialog;
 const [date,setDate]=useState(task.start?.kind==='date'?task.start.date:task.start?.kind==='floating'?task.start.dateTime.slice(0,10):''),[time,setTime]=useState(task.start?.kind==='floating'?task.start.dateTime.slice(11):'');
 const [listId,setListId]=useState(task.listId),[sectionId,setSectionId]=useState<EntityId|null>(task.sectionId);
 const [lists,setLists]=useState<ListRow[]>([]),[sections,setSections]=useState<CatalogRow[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(kind==='move');
 useEffect(()=>{if(kind!=='move')return;let live=true;
  async function readCatalog(){
   const {lists,sections}=await readMoveCatalog(app,version);
   if(live){setLists(lists);setSections(sections);setLoading(false)}
  }
  void readCatalog().catch(e=>{if(live){setError(message(e));setLoading(false)}});return()=>{live=false};
 },[app,kind,version]);
 const locked=busy||stale||loading||!!error;
 const submit=()=>{if(locked)return;void run(async()=>{
  let command:Command|null=null;
  if(kind==='date'){
   if(!canScheduleRow(task))throw Error('请在详情中调整此任务的计划时间');
   if(time&&!date)throw Error('请先设置计划日期');
   const start:TemporalValue|null=date?(time?{kind:'floating',dateTime:date+'T'+time}:{kind:'date',date}):null;
   command=scheduleTask(task,{start,deadline:task.deadline,durationMinutes:task.durationMinutes});
  }else{
   if(!lists.some(r=>r.id===listId)||sectionId&&!sections.some(r=>r.id===sectionId&&r.kind==='section'&&r.listId===listId))throw Error('目标清单或分组已变化');
   if(task.listId!==listId||task.sectionId!==sectionId)command={type:'task.organize',id:task.id,baseRevision:task.revision,listId,sectionId,parentId:task.parentId,tagIds:task.tagIds,dependsOn:task.dependsOn,sortKey:task.sortKey};
  }
  if(command)await app.executeFromView(command,version);
 },onSaved)};
 return <Modal open={open} onClose={()=>{if(!busy)onClose()}} title={kind==='date'?'选择日期':'移动任务'} className={kind==='date'?'task-date-dialog task-schedule-dialog':'entity-dialog'} description={undefined} onCloseAutoFocus={undefined} onExited={onExited} onPresented={onPresented}>
  {stale&&<p role="alert">工作空间已变化，请关闭后重新打开。</p>}{error&&<p role="alert">{error}</p>}
  {kind==='date'?<><fieldset disabled={locked}><DatePicker inline selectionOnly label="计划日期" value={date} onChange={(v:string)=>setDate(v)}/><TimeControl inline label="计划时间" value={time} onChange={(v:string)=>{if(!locked)setTime(v)}}/></fieldset><p className="muted small">仅修改计划日期和时间，保留独立提醒、截止及其他属性。</p><div className="date-confirm-actions"><Button disabled={locked} onClick={()=>{setDate('');setTime('')}}>清除</Button><Button variant="primary" disabled={locked||!!time&&!date} onClick={submit}>确定</Button></div></>:<><p className="muted small">移动保留任务内容、依赖及提醒，只改变所属清单和分组。</p>{loading?<p>读取目录…</p>:<><div className="field"><span>目标清单</span><SharedSelect aria-label="目标清单" value={listId} disabled={locked} onValueChange={v=>{setListId(v as EntityId);setSectionId(null)}}>{lists.map(r=><Option key={r.id} value={r.id}>{r.name}</Option>)}</SharedSelect></div><div className="field"><span>目标分组</span><SharedSelect aria-label="目标分组" value={sectionId??''} disabled={locked} onValueChange={v=>setSectionId(v?v as EntityId:null)}><Option value="">无分组</Option>{sections.filter(r=>r.kind==='section'&&r.listId===listId).map(r=><Option key={r.id} value={r.id}>{r.name}</Option>)}</SharedSelect></div></>}<div className="dialog-actions"><Button disabled={busy} onClick={onClose}>取消</Button><Button variant="primary" disabled={locked||task.listId===listId&&task.sectionId===sectionId} onClick={submit}>移动</Button></div></>}
 </Modal>;
}
type RailTool='capture'|'settings'|'notifications';
type SidebarPrefs={layoutVersion:2;hidden:boolean;collapsed:string[];order:Record<string,string[]>;favorites:string[];archived:string[]};
const quietSections=['sidebar-section:smart','sidebar-section:tags','sidebar-section:history','sidebar-section:planning','sidebar-section:business','sidebar-section:tools','sidebar-section:more-filters'];
const defaultSidebar=():SidebarPrefs=>({layoutVersion:2,hidden:false,collapsed:[...quietSections],order:{},favorites:[],archived:[]});
function readSidebar(p:UiPreferences):SidebarPrefs{
 try{const v=JSON.parse(p.getItem('todo-v3-sidebar-v1')??'null');
  if(!v||typeof v!=='object'||typeof v.hidden!=='boolean'||!Array.isArray(v.collapsed)||!v.order||typeof v.order!=='object'||Array.isArray(v.order))return defaultSidebar();
  const order:Record<string,string[]>={};for(const [k,items] of Object.entries(v.order).slice(0,30))if(Array.isArray(items)&&items.every(i=>typeof i==='string'&&i.length<=100))order[k]=[...new Set(items.slice(0,150))];
  const ids=(raw:unknown)=>Array.isArray(raw)?[...new Set<string>(raw.filter((id:unknown)=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id)))].slice(-300):[];
  return {layoutVersion:2,favorites:ids(v.favorites),archived:ids(v.archived),hidden:v.hidden,collapsed:[...new Set<string>([...(v.layoutVersion===2?[]:quietSections),...v.collapsed.filter((i:unknown)=>typeof i==='string').map((id:string)=>['filters','smart','lists','tags','history','planning','business','tools'].includes(id)?'sidebar-section:'+id:id)].slice(0,100))],order};
 }catch{return defaultSidebar()}
}
export function V3TaskWorkspace({app,preferences:providedPreferences,headerActions,hostTools,onRailTool,onSettings,attachments,shortcuts=rowShortcuts,activityScope,activityPort}:{app:V3Application;activityScope?:string;activityPort?:ActivityPort;preferences?:UiPreferences;headerActions?:ReactNode;hostTools?:ReactNode;onRailTool?:(tool:RailTool)=>void;onSettings?:()=>void;attachments?:AttachmentPort;shortcuts?:ReturnType<typeof shortcutDefaults>}){
 const preferences=useMemo(()=>providedPreferences??memoryPreferences(),[providedPreferences]);
 useFocusCycle(app);
 const [sidebarPrefs,setSidebarPrefs]=useState(()=>readSidebar(preferences));
 useEffect(()=>{try{preferences.setItem('todo-v3-sidebar-v1',JSON.stringify(sidebarPrefs))}catch{}},[sidebarPrefs,preferences]);
 const changeCollapsed=(update:(c:string[])=>string[])=>setSidebarPrefs(v=>({...v,collapsed:update(v.collapsed)}));
 const orderSection=(scope:string,order:string[])=>setSidebarPrefs(v=>({...v,order:{...v.order,[scope]:order}}));

 const compact=useCompactLayout();const contentRef=useRef<HTMLDivElement>(null);
 const [requestedQuery,setQuery]=useState<TaskPageQuery|null>(null),[requestedTokens,setTokens]=useState<(TaskPageToken|null)[]>([null]);

 const [catalogAnchors,setCatalogAnchors]=useState<(EntityId|undefined)[]>([undefined]),[folderAnchors,setFolderAnchors]=useState<(EntityId|undefined)[]>([undefined]),[tagAnchors,setTagAnchors]=useState<(EntityId|undefined)[]>([undefined]);
 const [catalogDialog,setCatalogDialog]=useState<CatalogDialog|null>(null);
 const reorderSensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}),useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}));

 const [published,setPublished]=useState<{app:V3Application;data:Workspace;tokens:(TaskPageToken|null)[];key:string}|null>(null),[selected,setSelected]=useState<EntityId|null>(null),[detailTarget,setDetailTarget]=useState<EntityId|null>(null),[detail,setDetail]=useState<Detail|null>(null),[checklistAfter,setChecklistAfter]=useState<EntityId>();
 const snapshot=published?.app===app?published.data:null,tokens=published?.app===app?published.tokens:FIRST_PAGE;
 const query=snapshot?.query??null;
 const [version,refresh]=useState(0),[loading,setReading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[readError,setReadError]=useState(''),[notice,setNotice]=useState(''),[title,setTitle]=useState('');
 // The requested address and the published image are separate. A view
 // never mixes a new filter/page token with rows from an earlier read.
 const requestKey=canonical([requestedQuery,requestedTokens,catalogAnchors.at(-1)??null,folderAnchors.at(-1)??null,tagAnchors.at(-1)??null,version]);
 const lastPublished=useRef<{app:V3Application;key:string}|null>(null),readEpoch=useRef(0);
 const viewChanging=!!snapshot&&(canonical(query)!==canonical(requestedQuery)||canonical(tokens)!==canonical(requestedTokens));
 const reading=loading||(published?.app!==app||requestKey!==published.key)&&!readError;
 const [scheduleUndo,setScheduleUndo]=useState<{app:V3Application;receipt:ReturnType<typeof scheduleUndoReceipt>}|null>(null);
 const [historyOpen,setHistoryOpen]=useState(false),[history,setHistory]=useState<HistoryRows>([]),[historyAfter,setHistoryAfter]=useState<Cursor>();
 const [conflictOpen,setConflictOpen]=useState(false),[conflicts,setConflicts]=useState<Awaited<ReturnType<V3Application['conflicts']>>>([]);
 const [smartCreateRequested,setSmartCreateRequested]=useState(false);
 const [mobileNav,setMobileNav]=useState(false),[module,setModule]=useState<ModuleKind|null>(null),[planning,setPlanning]=useState<PlanningMode|null>(null),[smart,setSmart]=useState(false),[goals,setGoals]=useState(false),[report,setReport]=useState(false),[workflow,setWorkflow]=useState(false),[activity,setActivity]=useState(false),[reportDate,setReportDate]=useState<string>();
 const navigationEpoch=useRef(0),[pendingModule,setPendingModule]=useState<string|null>(null);
 const cancelNavigation=()=>{navigationEpoch.current++;setPendingModule(null)};
 const [palette,setPalette]=useState(false),[palettePresent,setPalettePresent]=useState(false);
 const [search,setSearch]=useState(''),[priority,setPriority]=useState<Priority|null>(null),[filterOpen,setFilterOpen]=useState(false),[statusOpenSignal,setStatusOpenSignal]=useState(0);
 const paletteSource=useMemo(()=>(text:string,scope:SearchScope,recent:string[],version:string,signal:AbortSignal)=>app.searchCommands(text,scope,recent,version as Cursor,signal),[app]);
 const [selection,setSelection]=useState<{version:Cursor;rows:TaskRow[]}|null>(null);
 const selectedRows=selection?.rows??[],checked=selectedRows.map(r=>r.id);
 const clearSelection=()=>setSelection(null);
 const [reorder,setReorder]=useState<Awaited<ReturnType<V3Application['reorderContext']>>|null>(null);
 const [orderRows,setOrderRows]=useState<TaskRow[]>([]);

 const [detailUnavailable,setDetailUnavailable]=useState(false),[detailClosing,setDetailClosing]=useState(false);
 const closeTimer=useRef<ReturnType<typeof setTimeout>|null>(null),closeFocus=useRef<number|null>(null),closeRequest=useRef<(()=>void)|null>(null),leaveRequest=useRef<((next:()=>void)=>void)|null>(null);
 useEffect(()=>()=>{if(closeTimer.current!==null)clearTimeout(closeTimer.current);if(closeFocus.current!==null)cancelAnimationFrame(closeFocus.current)},[]);
 const cancelDetailClose=()=>{if(closeTimer.current!==null)clearTimeout(closeTimer.current);if(closeFocus.current!==null)cancelAnimationFrame(closeFocus.current);closeTimer.current=null;closeFocus.current=null;setDetailClosing(false)};
 const goalZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const goalSource=useMemo(()=>(dates:string[],version:string)=>app.goalProgress(dates,goalZone,version as Cursor),[app,goalZone]);
 const currentDetail=detail?.task.id===selected?detail:null,detailPending=detailTarget!==selected;
 const detailReadEpoch=useRef(0);
 const boundedReview=useMemo(()=>({app,zone:goalZone}),[app,goalZone]);
 const reviewSource=useMemo(()=>(q:{period:ReviewRange;previous:ReviewRange;today:string},version:string,signal?:AbortSignal)=>app.reviewModel(q.period,q.previous,q.today,goalZone,version as Cursor,signal),[app,goalZone]);
 const railModule=activity?'activity':workflow?'workflow':report?'report':goals?'goals':planning?'planning:'+planning:module?'module:'+module:smart?'smart':'tasks';
 const layout=usePanelLayout(preferences,{module:'tasks',detailVisible:!!currentDetail,sidebarVisible:!sidebarPrefs.hidden});
 const detailMotion=useDetailMotion(contentRef,{id:selected,visible:!!currentDetail,closing:detailClosing,compact,scope:canonical(query)});

 const gate=useRef(false),mounted=useRef(true),draftDirty=useRef(false),moduleDirty=useRef(false);
 const onDirty=useRef((dirty:boolean)=>{draftDirty.current=dirty}).current;
 const onModuleDirty=useRef((dirty:boolean)=>{moduleDirty.current=dirty}).current;
 const permitModuleExit=()=>!moduleDirty.current||window.confirm('放弃尚未保存的视图编辑？');
 const permitDiscard=()=>!draftDirty.current||window.confirm('放弃尚未保存的任务编辑？');
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(draftDirty.current||moduleDirty.current){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[]);
 const [capacity,setCapacity]=useState(()=>app.capacityStatus());
 useEffect(()=>{setCapacity(app.capacityStatus());return app.subscribeCapacity(()=>setCapacity(app.capacityStatus()))},[app]);
 useEffect(()=>{mounted.current=true;const off=app.subscribe(()=>{readEpoch.current++;setReading(true);setChecklistAfter(undefined);setCatalogAnchors([undefined]);setFolderAnchors([undefined]);setTagAnchors([undefined]);clearSelection();setReorder(null);refresh(v=>v+1)});return()=>{mounted.current=false;off()}},[app]);
 useEffect(()=>{
  if(lastPublished.current?.app===app&&lastPublished.current.key===requestKey){setReading(false);return}
  let active=true;const epoch=readEpoch.current;setReading(true);setReadError('');
  const current=()=>active&&epoch===readEpoch.current;
  app.taskWorkspace(requestedQuery,PAGE_SIZE,requestedTokens.at(-1)??null,catalogAnchors.at(-1),folderAnchors.at(-1),tagAnchors.at(-1)).then(data=>{
   if(!current())return;
   if(data.page?.status==='restart'){
    clearSelection();setTokens([null]);setNotice('任务已变化，正在重新加载第一页。');
    // A restart at the first page also needs a new request identity.
    if(requestedTokens.length===1&&requestedTokens[0]===null)throw Error('无法取得一致的任务分页，请重新读取');
    return;
   }
   const resolved=data.query;
   const key=canonical([resolved,requestedTokens,catalogAnchors.at(-1)??null,folderAnchors.at(-1)??null,tagAnchors.at(-1)??null,version]);
   lastPublished.current={app,key};
   setPublished({app,data,tokens:requestedTokens,key});
   if(requestedQuery===null&&resolved!==null)setQuery(resolved);
   if(canonical(query)!==canonical(resolved)){
    setFolded([]);selectionAnchor.current=null;
    setFilterOpen(resolved?.kind==='search'||resolved?.kind==='browse'&&!!(resolved.text||resolved.priority!==null||resolved.tagId));
    setSearch(resolved?.kind==='search'||resolved?.kind==='browse'?resolved.text:'');
    setPriority(resolved?.kind==='browse'?resolved.priority:null);
   }
  }).catch(e=>{if(current()){setReadError(message(e));clearSelection()}}).finally(()=>{if(current())setReading(false)});
  return()=>{active=false};
 },[app,requestKey]);
 useEffect(()=>{
  let active=true;const epoch=detailReadEpoch.current;
  if(!detailTarget)return;
  app.taskDetail(detailTarget,checklistAfter).then(d=>{
   if(!active||epoch!==detailReadEpoch.current)return;
   if(!d){if(detailTarget===selected)setDetailUnavailable(true);else{setDetailTarget(selected);setNotice('目标任务已不可用，保留当前详情')}return}
   if(detailTarget!==selected)detailMotion.prepare(currentDetail?'switch':'open',detailTarget,true);
   setDetailUnavailable(false);setDetail(d);setSelected(detailTarget);
  }).catch(e=>{if(active&&epoch===detailReadEpoch.current){setDetailTarget(selected);setReadError(message(e))}});
  return()=>{active=false};
 },[app,detailTarget,checklistAfter,version]);
 useEffect(()=>{
  if(!historyOpen)return;let active=true;
  app.history(50,historyAfter).then(h=>{if(active)setHistory(h)}).catch(e=>{if(active)setError(message(e))});
  return()=>{active=false};
 },[app,historyOpen,historyAfter,version]);
 useEffect(()=>{
  if(!conflictOpen)return;let active=true;
  app.conflicts().then(c=>{if(active)setConflicts(c)}).catch(e=>{if(active)setError(message(e))});
  return()=>{active=false};
 },[app,conflictOpen,version]);
 const run:Run=async(work,success)=>{
  if(gate.current||viewChanging||readError)return false;gate.current=true;setBusy(true);setError('');setNotice('');
  try{await work();if(mounted.current){success?.();refresh(v=>v+1)}return true}
  catch(e){if(mounted.current){setError(explain(message(e)));if(message(e)==='view-changed')refresh(v=>v+1)}return false}
  finally{gate.current=false;if(mounted.current)setBusy(false)}
 };
 const choose=(q:TaskPageQuery,approved=false)=>{
  if(gate.current&&!approved||!approved&&!permitModuleExit())return false;
  cancelNavigation();
  const same=canonical(q)===canonical(requestedQuery)&&requestedTokens.length===1&&requestedTokens[0]===null;
  setModule(null);setPlanning(null);setSmart(false);setSmartCreateRequested(false);setGoals(false);setReport(false);setWorkflow(false);setActivity(false);setMobileNav(false);
  if(same&&!readError)return true;
  readEpoch.current++;setReading(true);setReadError('');clearSelection();setReorder(null);setQuery(q);setTokens([null]);
  if(same)refresh(v=>v+1);
  return true;
 };
 const open=(id:EntityId,approved=false)=>{if(id===detailTarget&&!detailClosing||!approved&&(gate.current||viewChanging||!!readError))return;if(!approved&&!detailClosing&&draftDirty.current){if(leaveRequest.current){leaveRequest.current(()=>{if(mounted.current)open(id,true)});return}if(!permitDiscard())return}cancelDetailClose();if(id===detailTarget)return;detailReadEpoch.current++;setDetailTarget(id);if(id===selected)return;setDetailUnavailable(false);setChecklistAfter(undefined)};
 const captureInput=useRef<HTMLInputElement>(null),restoreCaptureFocus=useRef(false);
 useEffect(()=>{if(!busy&&!reading&&restoreCaptureFocus.current){restoreCaptureFocus.current=false;const node=captureInput.current,active=document.activeElement;if(node&&(active===document.body||active===document.documentElement||active===node))node.focus({preventScroll:true})}},[busy,reading]);
 const captureList=snapshot?.selectedList??(query?.kind==='browse'&&query.listId?snapshot?.rowLists.find(l=>l.id===query.listId):snapshot?.lists.find(l=>['inbox','收集箱'].includes(l.name.trim().toLowerCase())));
 const [literalCapture,setLiteralCapture]=useState<string|null>(null),[captureComposing,setCaptureComposing]=useState(false),[,refreshCapturePreview]=useState(0);
 const captureContext=query?.kind==='browse'?{today:query.view==='today',...(query.tagId?{tagId:query.tagId}:{}),...(query.priority===null?{}:{priority:query.priority})}:undefined;
 const captureDay=localDay(),literal=literalCapture===title;
 const preview=captureList&&title.trim()&&!captureComposing?singleCapturePreview(preferences,captureList.id,captureDay,title,Date.now(),captureContext):null;
 const captureDraft=(value:string)=>{setTitle(value);setLiteralCapture(null)};
 const submitCapture=(continuous:boolean)=>{
  const list=captureList;if(!list||!snapshot||!title.trim()||busy||reading||readError||captureComposing||!literal&&preview?.error)return;
  if(continuous?draftDirty.current:!permitDiscard()){if(continuous)setError('请先保存详情中的编辑');return}
  const id=newEntityId(),now=Date.now(),today=localDay();
  if(!literal&&canonical(preview)!==canonical(singleCapturePreview(preferences,list.id,today,title,now,captureContext))){refreshCapturePreview(v=>v+1);setNotice('录入日期或默认提醒已变化，请核对预览后再次创建');return}
  void run(()=>app.executeFromView(preview&&!literal?singleCaptureCommand(list.id,id,preview,newEntityId):captureTaskCommand(preferences,list.id,today,id,title.trim(),newEntityId,now,captureContext),snapshot.viewVersion),()=>{captureDraft('');setTokens([null]);if(continuous)restoreCaptureFocus.current=true;else open(id,true);setNotice('任务已保存到本机')})
 };
 const addTask=(e:FormEvent)=>{e.preventDefault();submitCapture(false)};
 const captureKeyDown=(e:React.KeyboardEvent<HTMLInputElement>)=>{if(e.key==='Escape'&&preview&&!literal&&!captureComposing){e.preventDefault();e.stopPropagation();setLiteralCapture(title);return}if(e.key!=='Enter')return;if(e.nativeEvent.isComposing||e.keyCode===229||captureComposing){e.preventDefault();return}e.preventDefault();submitCapture(true)};
 const openCatalog=(kind:CatalogDialog['kind'],mode:CatalogDialog['mode'],row?:CatalogDialog['row'])=>{if(snapshot&&!busy&&!reading)setCatalogDialog({kind,mode,row,version:snapshot.viewVersion})};
 const saveCatalog=(name:string,folder:EntityId|null,appearance?:ListAppearance|null,firstTask='')=>{
  if(!catalogDialog||!snapshot||reading||catalogDialog.kind==='section'&&draftDirty.current)return;const {kind,row,mode,version,listId}=catalogDialog;
  if(kind==='list'&&mode==='create'){
   if(!permitModuleExit()||firstTask&&!permitDiscard())return;
   const id=newEntityId(),taskId=newEntityId(),create:Command={type:'list.create',id,name,...(appearance?{appearance}:{})};
   void run(()=>firstTask?app.executeTransaction([create,{type:'task.create',id:taskId,listId:id,title:firstTask,notes:'',priority:0}],version):app.executeFromView(create,version),()=>{setCatalogDialog(null);choose({kind:'list',listId:id},true);if(firstTask)open(taskId,true)});return;
  }
  void run(async()=>{
   if(mode==='appearance'&&row?.kind==='list')await app.executeFromView({type:'list.appearance',id:row.id,baseRevision:row.revision,appearance:appearance??null},version);
   else if(mode==='appearance'&&(row?.kind==='folder'||row?.kind==='tag'))await app.executeFromView({type:'catalog.color',id:row.id,baseRevision:row.revision,color:appearance?.color??null},version);
   else if(mode==='move'&&row?.kind==='list')await app.executeFromView({type:'list.organize',id:row.id,baseRevision:row.revision,folderId:folder},version);
   else if(mode==='rename'&&row)await app.executeFromView({type:'catalog.rename',id:row.id,baseRevision:row.revision,name},version);
   else if(mode==='create'&&kind==='section'&&listId)await app.executeFromView({type:'section.create',id:newEntityId(),listId,name},version);
   else if(mode==='create'&&kind!=='section')await app.executeFromView(kind==='list'?{type:'list.create',id:newEntityId(),name,...(appearance?{appearance}:{})}:{type:kind==='folder'?'folder.create':'tag.create',id:newEntityId(),name,...(appearance?{color:appearance.color}:{})},version);
   else throw Error('invalid catalog action');
  },()=>setCatalogDialog(null));
 };
 const activePage=snapshot?.page?.status==='ok'?snapshot.page:null;
 const [sectionCatalog,setSectionCatalog]=useState<{listId:EntityId;version:Cursor;rows:CatalogRow[]}|null>(null),[sectionError,setSectionError]=useState('');
 const sectionListId=snapshot?.selectedList?.id,sectionVersion=snapshot?.viewVersion;
 useEffect(()=>{
  if(!sectionListId||!sectionVersion)return;
  const controller=new AbortController();setSectionError('');
  void readListSections(app,sectionListId,sectionVersion,controller.signal).then(rows=>{if(!controller.signal.aborted)setSectionCatalog({listId:sectionListId,version:sectionVersion,rows})}).catch(e=>{if(!controller.signal.aborted)setSectionError(message(e))});
  return()=>controller.abort();
 },[app,sectionListId,sectionVersion]);
 const sectionsReady=!!sectionCatalog&&sectionCatalog.listId===sectionListId&&sectionCatalog.version===sectionVersion;
 const viewSections=sectionsReady?sectionCatalog.rows:snapshot?.rowSections??[];
 const deleteEmptySection=(row:CatalogRow)=>{
  if(row.kind!=='section'||!snapshot||busy||reading||readError||draftDirty.current||inlineId)return;
  const version=snapshot.viewVersion;
  if(!window.confirm('永久删除空分组「'+row.name+'」？仅当待办、已完成及回收站均无任务引用时才会删除，任务不会被删除。'))return;
  void run(()=>app.executeFromView({type:'section.delete',id:row.id,baseRevision:row.revision},version),()=>setNotice('空分组已删除到本机，等待同步确认'));
 };
 const openSection=(row?:CatalogRow)=>{if(!sectionListId||!sectionVersion||busy||reading||readError||draftDirty.current)return;setCatalogDialog({kind:'section',mode:row?'rename':'create',row,listId:sectionListId,version:sectionVersion})};
 const [listLayouts,setListLayouts]=useState(()=>readListLayouts(preferences)),[folded,setFolded]=useState<string[]>([]),[pins,setPins]=useState(()=>readTaskPins(preferences));
 const [listPresets,setListPresets]=useState(()=>readListPresets(preferences));
 const layoutScope=listLayoutScope(query),listLayout=useMemo(()=>listLayouts[layoutScope]??{...defaultListLayout(),fields:layoutScope.startsWith('list:')?['date','deadline','progress']:['date','deadline','progress','list']},[listLayouts,layoutScope]);
 const pin=(id:EntityId)=>{if(busy||reading||readError)return;const next=toggleTaskPin(pins,id);setPins(next);try{preferences.setItem(TASK_PINS_KEY,JSON.stringify(next))}catch{}};

 const allLoaded=!!activePage&&tokens.length===1&&!activePage.next;
 const persistPresets=(next:ListPreset[])=>{try{preferences.setItem(LIST_PRESETS_KEY,JSON.stringify(next));setListPresets(next)}catch(e){setError('布局预设未保存：'+message(e))}};
 const saveLayoutPreset=(name:string)=>{try{persistPresets(saveListPreset(listPresets,name,listLayout))}catch(e){setError(message(e))}};
 const updateLayout=(patch:Partial<ListLayout>)=>{if(viewChanging||reading||readError)return;const next=saveListLayout(listLayouts,layoutScope,normalizeListLayout({...listLayout,...patch}));setListLayouts(next);try{preferences.setItem(LIST_LAYOUT_KEY,JSON.stringify(next))}catch{}clearSelection();setFolded([])};
 const buckets=useMemo(()=>layoutRows(activePage?.rows??[],snapshot?.rowLists??[],viewSections,snapshot?.rowChecklist??{},listLayout,allLoaded,snapshot?.selectedList??null,goalZone,pins),[activePage,snapshot,listLayout,allLoaded,goalZone,pins,viewSections]);
 const displayed=buckets.filter(b=>!folded.includes(b.id)).flatMap(b=>b.items);
 const toggleBucket=(b:TaskBucket)=>{setFolded(ids=>ids.includes(b.id)?ids.filter(x=>x!==b.id):[...ids,b.id]);selectionAnchor.current=null};

 const [inlineBase,setInlineBase]=useState<TaskRow|null>(null);
 const inlineId=inlineBase?.id??null;
 const [organizationDialog,setOrganizationDialog]=useState<{version:Cursor;day:string;timeZone:string}|null>(null);
 const organizationPresence=useRetainedDialog(organizationDialog),organizationPayload=organizationPresence.value;
 const openOrganization=()=>{if(!snapshot||busy||reading||readError||draftDirty.current||inlineId)return false;const {day,timeZone}=browseQuery();setOrganizationDialog({version:snapshot.viewVersion,day,timeZone});return true};
 const [bulkDialog,setBulkDialog]=useState<BulkSelection|null>(null);
 const [sectionMigration,setSectionMigration]=useState<{name:string;version:Cursor;preview:Awaited<ReturnType<V3Application['sectionMigration']>>}|null>(null);
 const openSectionMigration=(row:CatalogRow)=>{
  if(row.kind!=='section'||!snapshot||busy||reading||readError||draftDirty.current||inlineId)return;
  const version=snapshot.viewVersion;
  void run(async()=>{const preview=await app.sectionMigration(row.id,version);setSectionMigration({name:row.name,version,preview})});
 };
 const submitSectionMigration=()=>{
  if(!sectionMigration||busy||reading||readError||draftDirty.current||inlineId||snapshot?.viewVersion!==sectionMigration.version)return;
  void run(()=>app.executeFromView(sectionMigration.preview.command,sectionMigration.version),()=>{setSectionMigration(null);setNotice('分组已删除，任务保留在原清单未分组，等待同步确认')});
 };
 const [captureDialog,setCaptureDialog]=useState<{listId:EntityId;version:Cursor;day:string}|null>(null);
 const [rowDialog,setRowDialog]=useState<RowDialog|null>(null),[batchPriority,setBatchPriority]=useState<Priority>(0);
 const [savedSearch,setSavedSearch]=useState<{filter:SmartFilter;version:Cursor}|null>(null),[savedSearchName,setSavedSearchName]=useState('');
 const catalogView=useRetainedDialog(catalogDialog),rowView=useRetainedDialog(rowDialog),searchView=useRetainedDialog(savedSearch),migrationView=useRetainedDialog(sectionMigration),captureView=useRetainedDialog(captureDialog),bulkView=useRetainedDialog(bulkDialog);

 const openSaveSearch=()=>{if(!snapshot||query?.kind!=='browse'||busy||reading||readError||draftDirty.current||inlineId)return;
  const {view,text,priority,listId,tagId}=query;setSavedSearch({filter:{view,text,priority,listId,tagId},version:snapshot.viewVersion});setSavedSearchName([...text.trim()].slice(0,200).join(''))};
 const submitSaveSearch=()=>{if(!savedSearch||!savedSearchName.trim()||snapshot?.viewVersion!==savedSearch.version||draftDirty.current||inlineId)return;
  void run(()=>app.executeFromView({type:'smart-list.create',id:newEntityId(),name:savedSearchName.trim(),filter:savedSearch.filter},savedSearch.version),()=>{setSavedSearch(null);setNotice('智能清单已保存到本机')})};
 const openRowDialog=(task:TaskRow,kind:RowDialog['kind'])=>{
  if(!snapshot||busy||reading||readError||draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}
  setRowDialog({task,kind,version:snapshot.viewVersion});
 };
 const setInlineId=(id:EntityId|null)=>setInlineBase(id===null?null:activePage?.rows.find(r=>r.id===id)??null);
 const updateRow=async(t:TaskRow,c:Command)=>{
  if(busy||reading||readError||selected===t.id&&draftDirty.current){setError('请先保存草稿或等待当前操作完成');return false}
  return run(()=>execute(c),()=>setInlineId(null));
 };
 const selectionAnchor=useRef<EntityId|null>(null);
 const selectableIds=()=>displayed.filter(r=>r.status==='pending'&&r.occurrence?.mode!=='completion').map(r=>r.id);
 const selectionValid=!!selection&&selection.version===activePage?.viewVersion;
 const pageSelected=displayed.filter(r=>checked.includes(r.id)).length;
 const updateSelection=(ids:EntityId[])=>{
  if(!activePage||busy||reading||readError)return false;
  const unique=[...new Set(ids)];
  if(unique.length>100){setError('最多选择 100 项任务；批量属性编辑最多 50 项');return false}
  const rows=new Map((selectionValid?selectedRows:[]).map(r=>[r.id,r]));
  for(const r of displayed)if(r.status==='pending'&&r.occurrence?.mode!=='completion')rows.set(r.id,r);
  if(unique.some(id=>!rows.has(id))){clearSelection();setError('任务已变化，请重新选择');return false}
  setSelection(unique.length?{version:activePage.viewVersion,rows:unique.map(id=>rows.get(id)!)}:null);return true;
 };
 const togglePage=()=>{const ids=selectableIds(),visible=new Set(ids);updateSelection(ids.every(id=>checked.includes(id))?checked.filter(id=>!visible.has(id)):[...checked,...ids])};
 const chooseRow=(t:TaskRow,e:RowSelectionEvent)=>{
  if(busy||reading||readError)return;
  if(compact&&checked.length){toggleRow(t,!!e.shiftKey);return}
  if(!compact&&(e.shiftKey||e.ctrlKey||e.metaKey)){
   const ids=selectableIds();if(!ids.includes(t.id))return;
   const visible=new Set(ids),here=checked.filter(id=>visible.has(id)),elsewhere=checked.filter(id=>!visible.has(id));
   const result=desktopSelection({ids,checked:here,selected:checked.length?null:selected,anchor:selectionAnchor.current,clicked:t.id,range:!!e.shiftKey,toggle:!!(e.ctrlKey||e.metaKey)});
   if(updateSelection([...elsewhere,...result.checked]))selectionAnchor.current=result.anchor;return;
  }
  selectionAnchor.current=t.id;clearSelection();open(t.id);
 };
 function toggleRow(t:TaskRow,range=false){
  const ids=selectableIds();if(busy||reading||readError||!ids.includes(t.id))return;
  if(range&&selectionAnchor.current&&ids.includes(selectionAnchor.current)){const a=ids.indexOf(selectionAnchor.current),b=ids.indexOf(t.id);updateSelection([...checked,...ids.slice(Math.min(a,b),Math.max(a,b)+1)]);return}
  if(updateSelection(checked.includes(t.id)?checked.filter(id=>id!==t.id):[...checked,t.id]))selectionAnchor.current=t.id;
 }
 const focusRow=(id:EntityId)=>{const node=[...contentRef.current?.querySelectorAll<HTMLButtonElement>('.task-body[data-task-id]')??[]].find(n=>n.dataset.taskId===id);node?.focus({preventScroll:true});node?.scrollIntoView({block:'nearest'})};
 const endRowEdit=(id:EntityId,restoreFocus=true)=>{setInlineId(null);if(restoreFocus)requestAnimationFrame(()=>focusRow(id))};
 const navigateRow=(t:TaskRow,key:string,range=false)=>{
  const rows=displayed,index=rows.findIndex(r=>r.id===t.id),next=key==='Home'?0:key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,index+(key==='ArrowUp'?-1:1))),target=rows[next];if(!target)return;
  chooseRow(target,{shiftKey:range});focusRow(target.id);
 };
 const heading=query?.kind==='search'?'全局搜索':snapshot?.selectedSmart?.name??(snapshot?.query?.kind==='browse'?(views.find(([v])=>v===(snapshot.query as BrowseQuery).view)?.[1]??'搜索'):snapshot?.selectedList?.name??'任务');
 const filtered=query?.kind==='search'||!!(query?.kind==='browse'&&(query.text||query.priority!==null||query.tagId!==null||query.listId!==null));
 const searchTasks=(e:FormEvent)=>{e.preventDefault();if(trash)return;if(query?.kind==='search'){choose({kind:'search',text:search});return}const base=query?.kind==='browse'?query:browseQuery('all','',query?.kind==='list'?query.listId:null);choose({...base,text:search,priority})};
 const execute=(c:Command)=>{if(!snapshot||viewChanging||readError)throw Error('view-changed');return app.executeFromView(c,snapshot.viewVersion)};
 const scheduleFromRow=(task:TaskRow,day:string|null)=>{
  if(busy||reading||readError||viewChanging||draftDirty.current||inlineId){setError('请先保存草稿或等待当前操作完成');return}
  try{const command=rowScheduleCommand(task,day);if(command?.type==='task.schedule'){const receipt=scheduleUndoReceipt(task,command);void run(()=>execute(command),()=>{setScheduleUndo({app,receipt});setNotice('已调整计划日期')})}}catch(e){setError(message(e))}
 };
 const undoSchedule=()=>{
  if(!snapshot||busy||reading||readError||viewChanging||draftDirty.current||inlineId||!scheduleUndo||scheduleUndo.app!==app){setError('请先保存草稿或等待当前操作完成');return}
  const {receipt}=scheduleUndo;void run(async()=>{const detail=await app.taskDetail(receipt.before.id);if(!detail||detail.viewVersion!==snapshot.viewVersion)throw Error('view-changed');const command=undoRowSchedule(receipt,detail.task);if(command)await app.executeFromView(command,detail.viewVersion)},()=>{setScheduleUndo(null);setNotice('已恢复原计划日期')})
 };
 const bulk=()=>{if(!activePage||!selectionValid||!selectedRows.length||draftDirty.current||inlineId||busy||reading||readError){setError('请先保存草稿并重新选择任务');return}void run(()=>app.executeFromView(completeSelected(selectedRows),activePage.viewVersion),()=>clearSelection())};
 const openBulkProperties=()=>{if(!activePage||busy||reading||readError||draftDirty.current||inlineId||!selectionValid||!selectedRows.length||selectedRows.length>50){setError('请先保存草稿并重新选择最多50项待办');return}setBulkDialog({tasks:[...selectedRows],version:activePage.viewVersion})};
 const applyBulkPriority=()=>{if(!activePage||!selectionValid||!selectedRows.length||selectedRows.length>50||draftDirty.current||inlineId||busy||reading||readError){setError('请先保存草稿并重新选择任务');return}void run(async()=>{const c=bulkPriority(selectedRows,batchPriority);if(c)await app.executeFromView(c,activePage.viewVersion)},()=>{clearSelection();setNotice('批量优先级已保存到本机')})};
 const loadOrder=()=>{const l=snapshot?.selectedList;if(!l)return;void run(async()=>{const context=await app.reorderContext(l.id);if(!context.complete)throw Error('当前清单超过 100 个未删除任务，暂不支持整组重排');setReorder(context);setOrderRows(context.rows)})};
 const changeOrder=(i:number,delta:number)=>setOrderRows(rows=>{const n=i+delta;if(n<0||n>=rows.length)return rows;const next=[...rows];[next[i],next[n]]=[next[n],next[i]];return next});
 const submitOrder=()=>{if(!reorder||draftDirty.current){setError('请先保存或放弃详情草稿');return}void run(()=>app.executeFromView(reorderList(reorder.list,orderRows),reorder.viewVersion),()=>setReorder(null))};
 useEffect(()=>{setFolded([]);selectionAnchor.current=null},[tokens]);
 // Update relative-date views at midnight or local time-zone change.
 useEffect(()=>{if(requestedQuery?.kind!=='browse'&&requestedQuery?.kind!=='smart')return;const update=()=>{const current=browseQuery(requestedQuery.kind==='browse'?requestedQuery.view:'all');if(current.day!==requestedQuery.day||current.timeZone!==requestedQuery.timeZone){readEpoch.current++;setReading(true);setQuery({...requestedQuery,day:current.day,timeZone:current.timeZone});setTokens([null]);clearSelection()}};const timer=window.setInterval(update,60000);window.addEventListener('focus',update);return()=>{window.clearInterval(timer);window.removeEventListener('focus',update)}},[requestedQuery]);

 const rowIds=displayed.map(r=>r.id);
 const completeList=query?.kind==='list'&&tokens.length===1&&!!activePage&&!activePage.next;
 const sectionDrag=!!activePage&&listLayout.group==='section'&&sectionsReady&&viewSections.length>0&&canDragSectionRows(snapshot?.selectedList??null,activePage.rows,viewSections,completeList);
 const canDrag=!!activePage&&(sectionDrag||canReorderRows(snapshot?.selectedList??null,activePage.rows,completeList)&&(!viewSections.length||listLayout.group==='none'))&&listLayout.sort==='manual'&&['section','none'].includes(listLayout.group)&&folded.length===0&&!activePage.rows.some(r=>r.status==='pending'&&pins.includes(r.id))&&!reorder&&!busy&&!reading&&!readError;
 const dragFence=useRef<{version:Cursor;listId:EntityId;layout:string}|null>(null),[sortingRows,setSortingRows]=useState(false);
 const finishDrag=(activeId:string,overId:string|null)=>{
  const fence=dragFence.current;dragFence.current=null;setSortingRows(false);
  if(!overId||!fence||!canDrag||!activePage||!snapshot?.selectedList||draftDirty.current||snapshot.viewVersion!==fence.version||snapshot.selectedList.id!==fence.listId||canonical(listLayout)!==fence.layout)return;
  try{
   if(inlineId)return;
   const command=sectionDrag?sectionDropCommand(snapshot.selectedList,activePage.rows,viewSections,completeList,activeId,overId):rowReorderCommand(snapshot.selectedList,activePage.rows,completeList,activeId as EntityId,overId as EntityId);
   if(command)void run(()=>app.executeFromView(command,fence.version));
  }catch(e){setError(message(e))}
 };
 useTaskListMotion(contentRef,{scope:canonical([query,tokens.at(-1)??null,listLayout.group,folded]),order:canonical(rowIds),enabled:!!activePage&&!module&&!planning&&!smart&&!goals&&!report&&!workflow&&!activity&&!sortingRows,layoutKey:compact?'compact':'desktop',visibleIds:rowIds});
 const trash=snapshot?.query?.kind==='trash';
 const navigate=(key:string,date?:string,createSmart=false)=>{
  if(gate.current)return false;
  if(key==='tasks')return choose(query??browseQuery('all'));
  if(draftDirty.current){setError('请先保存或放弃详情草稿');return false}
  const hadDirty=moduleDirty.current;
  if(!permitModuleExit())return false;
  cancelNavigation();
  if(key===railModule&&!createSmart&&(key!=='report'||date===reportDate)){setMobileNav(false);return true}
  const commit=()=>{
   setPlanning(key.startsWith('planning:')?key.slice(9) as PlanningMode:null);
   setModule(key.startsWith('module:')?key.slice(7) as ModuleKind:null);setSmart(key==='smart');setSmartCreateRequested(createSmart);setGoals(key==='goals');setReport(key==='report');setWorkflow(key==='workflow');setActivity(key==='activity');if(key==='report')setReportDate(date);if(key==='goals'||key==='report'||key==='workflow')setTokens([null]);setMobileNav(false);clearSelection();setReorder(null);
  };
  const loader=key==='activity'?ActivityWorkspaceLoad:key==='workflow'?WorkflowWorkspaceLoad:key==='smart'?SmartListsLoad:key==='module:stats'?StatisticsWorkspaceLoad:key.startsWith('module:')?BusinessWorkspaceLoad:key==='planning:timeline'?TimelineWorkspaceLoad:key.startsWith('planning:')?PlanningWorkspaceLoad:null;
  // A cold code import must not remove the current surface. Dirty views
  // retain the existing confirmed-exit semantics rather than wait twice.
  if(loader&&!loader.settled&&!hadDirty){
   const request=navigationEpoch.current;
   const label=key.startsWith('planning:')?planningNames[key.slice(9) as PlanningMode]:key.startsWith('module:')?moduleNames[key.slice(7) as ModuleKind]:key==='smart'?'智能清单':key==='activity'?'活动分析':'自动化工作台';
   setPendingModule(label);setMobileNav(false);
   const complete=()=>{
    if(!mounted.current||navigationEpoch.current!==request)return;
    setPendingModule(null);
    if(gate.current||draftDirty.current||moduleDirty.current){setNotice('当前编辑已变化，请保存后重新切换');return}
    commit();
   };
   void loader.load().then(complete,complete);
  }else commit();
  return true;
 };
 const railModules=[['tasks','任务',ListTodo],['planning:month','日历',CalendarDays],['planning:board','看板',Kanban],['planning:matrix','四象限',Grid2X2],['planning:timeline','项目时间线',ChartNoAxesGantt],['planning:day','每日规划',Clock],['module:focus','专注',Timer],['module:habit','习惯',CheckCircle2],['module:stats','统计',ChartNoAxesCombined],['goals','目标',Target],['report','回顾',ChartNoAxesCombined],['activity','活动分析',ChartNoAxesCombined],['workflow','自动化工作台',Workflow]];
 const showPalette=()=>{if(!gate.current){setPalettePresent(true);setPalette(true)}};
 const searchAll=(text:string)=>{
  if(gate.current||!permitModuleExit())return false;
  setSearch(text);setPriority(null);return choose({kind:'search',text},true);
 };
 const selectPaletteHit=async(hit:SearchHit,fence:string)=>{
  if(gate.current||!permitModuleExit()||hit.kind==='task'&&hit.entityId!==selected&&!permitDiscard())return false;
  const row=await app.resolveSearchHit(hit.entityId,fence as Cursor);
  if(!mounted.current||gate.current)return false;
  if(!row||row.kind!==hit.kind)throw Error('搜索结果已变化，请重新搜索');
  setSearch('');setPriority(null);
  if(row.kind==='task'){
   choose(row.status==='completed'?browseQuery('completed'):{kind:'list',listId:row.listId},true);
   open(row.id,true);
  }else if(row.kind==='list')choose({kind:'list',listId:row.id},true);
  else if(row.kind==='tag')choose({...browseQuery('all'),tagId:row.id},true);
  else if(row.kind==='smart-list'){const {day,timeZone}=browseQuery();choose({kind:'smart',id:row.id,day,timeZone},true)}
  return true;
 };
 const commands=[...(onSettings&&!onRailTool?[{id:'settings',name:'打开 设置',run:()=>{onSettings();return true}}]:[]),...railModules.map(([key,label])=>({id:'module:'+key,name:'打开 '+label,run:()=>navigate(String(key))})),...views.map(([view,label])=>({id:'view:'+view,name:'打开 '+label,run:()=>choose(browseQuery(view))})),{id:'view:trash',name:'打开 回收站',run:()=>choose({kind:'trash'})},{id:'organization',name:'跨清单组织任务',run:openOrganization},{id:'history',name:'打开 操作历史',run:()=>{setHistoryOpen(true);setHistoryAfter(undefined);return true}},{id:'conflicts',name:'打开 冲突记录',run:()=>{setConflictOpen(true);return true}},...(onRailTool?[{id:'capture',name:'快捷录入',run:()=>{onRailTool('capture');return true}},{id:'settings',name:'打开 设置',run:()=>{onRailTool('settings');return true}}]:[])];
 useEffect(()=>{
  const handler=(e:KeyboardEvent)=>{
   if(e.defaultPrevented||e.isComposing||e.repeat||!(e.ctrlKey||e.metaKey)||document.querySelector(':is([role="dialog"],[data-anchored-popup][data-state=open]):not([data-state=closed]):not([aria-hidden=true]):not([inert])'))return;
   const action=shortcutAction(e,shortcuts,'global');
   if(action==='command'||action==='search'){if(gate.current)return;e.preventDefault();showPalette()}
   else if(action==='capture'&&onRailTool&&!gate.current){e.preventDefault();onRailTool('capture')}
  };
  window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);
 },[onRailTool,shortcuts]);
 const settingsAction=onSettings??(onRailTool?()=>onRailTool('settings'):undefined);
 const navArgs={directSettings:!!settingsAction,continuous:true,modules:railModules,pinned:['tasks','planning:month','module:focus','module:habit'],module:railModule,onModule:navigate,onDialog:(key:'command'|'settings'|'notifications')=>key==='command'?showPalette():key==='settings'?settingsAction?.():onRailTool?.(key),tools:!!onRailTool,commandAvailable:true};
 const folders=(snapshot?.folders??[]).filter((r):r is CatalogRow=>r.kind==='folder'),tags=(snapshot?.tags??[]).filter((r):r is CatalogRow=>r.kind==='tag');
 const rowTagMap=useMemo(()=>new Map((snapshot?.rowTags??[]).map(t=>[t.id,t])),[snapshot?.rowTags]);
 const activeTasks=!planning&&!smart&&!module&&!goals&&!report&&!workflow&&!activity;
 type NavIcon=typeof ListTodo;
 type NavAction={label:string;run:()=>void;danger?:boolean;disabled?:boolean};
 const nav=(key:string,label:string,Icon:NavIcon,_color?:string,iconList?:ListRow,items?:NavAction[],actionLabel?:string)=>{
  const active=activeTasks&&(key==='trash'?!!trash:key.startsWith('tag:')?query?.kind==='browse'&&query.tagId===key.slice(4):key.startsWith('smart:')?query?.kind==='smart'&&query.id===key.slice(6):query?.kind==='browse'&&query.view===key&&!filtered||snapshot?.selectedList?.id===key);
  const activate=()=>{if(key==='trash')choose({kind:'trash'});else if(key==='history'){setMobileNav(false);setHistoryOpen(v=>!v);setHistoryAfter(undefined)}else if(key==='conflicts'){setMobileNav(false);setConflictOpen(v=>!v)}else if(key.startsWith('tag:')){const tag=tags.find(t=>t.id===key.slice(4));if(tag)choose({...browseQuery('all'),tagId:tag.id})}else if(key.startsWith('smart:')){const row=snapshot?.sidebarSmart.find(r=>r.id===key.slice(6));if(row&&!row.archived){const {day,timeZone}=browseQuery();choose({kind:'smart',id:row.id,day,timeZone})}}else if(views.some(([v])=>v===key))choose(browseQuery(key as TaskView));else{const list=snapshot?.lists.find(l=>l.id===key);if(list)choose({kind:'list',listId:list.id})}};
  return <SidebarRow key={key} viewKey={key} label={label} icon={Icon} iconList={iconList} color={_color} active={active} pressed={active} disabled={busy} onClick={activate} items={items} actionLabel={actionLabel}/>;
 };
 const toggleFavorite=(id:string)=>{if(busy||sidebarPrefs.archived.includes(id))return;setSidebarPrefs(v=>({...v,favorites:v.favorites.includes(id)?v.favorites.filter(x=>x!==id):[...v.favorites,id].slice(-300)}))};
 const toggleArchive=(id:EntityId)=>{if(busy)return;const archived=sidebarPrefs.archived.includes(id);if(!archived&&activeTasks&&snapshot?.selectedList?.id===id&&!choose(browseQuery('all')))return;setSidebarPrefs(v=>({...v,archived:archived?v.archived.filter(x=>x!==id):[...v.archived,id].slice(-300)}))};
 const listRow=(l:ListRow)=>nav(l.id,l.name,List,undefined,l,[{label:sidebarPrefs.favorites.includes(l.id)?'取消收藏':'收藏清单',run:()=>toggleFavorite(l.id),disabled:busy||sidebarPrefs.archived.includes(l.id)},{label:sidebarPrefs.archived.includes(l.id)?'恢复清单导航':'本机归档清单',run:()=>toggleArchive(l.id),disabled:busy},{label:'重命名清单',run:()=>openCatalog('list','rename',l)},{label:'清单外观',run:()=>openCatalog('list','appearance',l)},{label:'移动到文件夹',run:()=>openCatalog('list','move',l)}],'清单操作 '+l.name);
 const smartItems=(snapshot?.sidebarSmart??[]).filter(r=>!r.archived).map(r=>({id:'smart:'+r.id,label:r.name,render:()=>nav('smart:'+r.id,r.name,Filter)}));
 const listFooter=<><div className="v3-actions v3-catalog-pages">{catalogAnchors.length>1&&<Button disabled={busy} onClick={()=>setCatalogAnchors(a=>a.slice(0,-1))}>上页清单</Button>}{snapshot?.nextList&&<Button disabled={busy} onClick={()=>setCatalogAnchors(a=>[...a,snapshot.nextList!])}>下页清单</Button>}{folderAnchors.length>1&&<Button compact onClick={()=>setFolderAnchors(a=>a.slice(0,-1))}>上页文件夹</Button>}{snapshot?.nextFolder&&<Button compact onClick={()=>setFolderAnchors(a=>[...a,snapshot.nextFolder!])}>下页文件夹</Button>}</div></>;
 const sourceSidebar={
  inboxPrimary:true,inboxId:(snapshot?.lists??[]).find(l=>!sidebarPrefs.archived.includes(l.id)&&['收集箱','inbox'].includes(l.name.trim().toLowerCase()))?.id??null,smartItems,smartFooter:<><SidebarRow label="管理智能清单" viewKey="smart" icon={Filter} active={smart} pressed={smart} disabled={busy} onClick={()=>navigate('smart')}/>{snapshot?.sidebarSmartMore&&<small className="muted">更多智能清单请在管理中查看</small>}</>,
  smartActions:<button className="icon-button" aria-label="新建智能清单" disabled={busy} onClick={()=>navigate('smart',undefined,true)}><Plus size={16}/></button>,
  createActions:[{label:'新建清单',run:()=>openCatalog('list','create')},{label:'新建文件夹',run:()=>openCatalog('folder','create')},{label:'新建标签',run:()=>openCatalog('tag','create')}],
  folderActions:(f:CatalogRow)=>[{label:'重命名文件夹',run:()=>openCatalog('folder','rename',f)},{label:'文件夹外观',run:()=>openCatalog('folder','appearance',f)}],
  tagActions:(t:CatalogRow)=>[{label:'重命名标签',run:()=>openCatalog('tag','rename',t)},{label:'标签外观',run:()=>openCatalog('tag','appearance',t)}],
  listFooter,tagFooter:<>{tagAnchors.length>1&&<Button compact onClick={()=>setTagAnchors(a=>a.slice(0,-1))}>上页标签</Button>}{snapshot?.nextTag&&<Button compact onClick={()=>setTagAnchors(a=>[...a,snapshot.nextTag!])}>下页标签</Button>}</>,
  moreFilters:views.slice(3).map(([key,label])=>[key,label,viewIcons[key]]),
  extraSections:[
   {id:'planning',title:'规划视图',content:<>{(Object.keys(planningNames) as PlanningMode[]).map(k=><SidebarRow key={k} viewKey={'planning:'+k} label={planningNames[k]} icon={planningIcons[k]} active={planning===k} pressed={planning===k} disabled={busy} onClick={()=>navigate('planning:'+k)}/>)}</>},
   {id:'business',title:'业务模块',content:<>{(Object.keys(moduleNames) as ModuleKind[]).filter(k=>k!=='template').map(k=><SidebarRow key={k} viewKey={'module:'+k} label={moduleNames[k]} icon={moduleIcons[k as keyof typeof moduleIcons]??List} active={module===k} pressed={module===k} disabled={busy} onClick={()=>navigate('module:'+k)}/>)}</>},
   {id:'tools',title:'工作台工具',content:<><SidebarRow viewKey="organization" label="跨清单组织任务" icon={FolderInput} active={!!organizationDialog} disabled={busy||reading||!!readError} onClick={openOrganization}/><SidebarRow viewKey="workflow" label="自动化工作台" icon={Workflow} active={workflow} pressed={workflow} disabled={busy} onClick={()=>navigate('workflow')}/><SidebarRow viewKey="goals" label="目标管理" icon={Target} active={goals} pressed={goals} disabled={busy} onClick={()=>navigate('goals')}/><SidebarRow viewKey="report" label="任务回顾" icon={ChartNoAxesCombined} active={report} pressed={report} disabled={busy} onClick={()=>navigate('report')}/><SidebarRow viewKey="activity" label="活动分析" icon={ChartNoAxesCombined} active={activity} pressed={activity} disabled={busy} onClick={()=>navigate('activity')}/></>}
  ],
  footer:<SidebarRow label="任务模板" viewKey="module:template" icon={Bookmark} active={module==='template'} disabled={busy} onClick={()=>navigate('module:template')}/>
 };
 const openBatchCapture=()=>{if(snapshot?.selectedList&&!busy&&!reading&&!readError&&!draftDirty.current&&!inlineId)setCaptureDialog({listId:snapshot.selectedList.id,version:snapshot.viewVersion,day:localDay()})};
 const layoutMenu=allLoaded&&!trash&&<SharedViewMenu onBatchCapture={snapshot?.selectedList?openBatchCapture:undefined} onAddGroup={snapshot?.selectedList?()=>openSection():undefined} presets={listPresets} savePreset={saveLayoutPreset} applyPreset={(preset:ListPreset)=>updateLayout(preset.layout)} deletePreset={(name:string)=>persistPresets(listPresets.filter(p=>p.name!==name))} sort={listLayout.sort} group={listLayout.group} order={listLayout.order} compact={compact} fields={listLayout.fields} completed={snapshot?.selectedList?listLayout.completed:undefined} inheritCompleted={false} onSort={(sort:ListLayout['sort'])=>updateLayout({sort,order:sort==='priority'||sort==='created'?'desc':'asc'})} onGroup={(group:ListLayout['group'])=>updateLayout({group})} onOrder={(order:ListLayout['order'])=>updateLayout({order})} onFields={(fields:string[])=>updateLayout({fields})} onCompleted={(completed:string)=>updateLayout({completed:completed==='hide'?'hide':'show'})}/>;
 const finishDetailClose=(approved=false)=>{
  if(!currentDetail||gate.current||closeTimer.current!==null||!approved&&!permitDiscard())return;
  const id=currentDetail.task.id;
  if(detailPending){detailReadEpoch.current++;setDetailTarget(selected)}
  const finish=()=>{closeTimer.current=null;setDetailClosing(false);detailReadEpoch.current++;setDetailTarget(null);setSelected(null);setDetailUnavailable(false);setDetail(null);
   closeFocus.current=requestAnimationFrame(()=>{closeFocus.current=null;const active=document.activeElement;if(document.querySelector('.dialog[data-state=open],.dropdown[data-state=open],.smart-select-content[data-state=open]')||active&&active!==document.body&&active!==document.documentElement&&!active.closest('.details'))return;
    ([...document.querySelectorAll<HTMLElement>('.task-body[data-task-id]')].find(n=>n.dataset.taskId===id)||document.querySelector<HTMLElement>('.global-search-trigger'))?.focus({preventScroll:true});
   });
  };
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
  detailMotion.prepare('close',id,false);setDetailClosing(true);closeTimer.current=setTimeout(finish,detailCloseDuration(compact));
 };
 const closeSelectedDetail=()=>{if(detailClosing&&selected){open(selected);return}if(closeRequest.current)closeRequest.current();else finishDetailClose()};
 const visualModule=planning?({month:'calendar',week:'calendar',day:'planner',timeline:'timeline',board:'board',matrix:'matrix'} as const)[planning]:module==='habit'?'habits':module??(goals?'goals':report?'report':workflow?'workflow':activity?'activity':smart?'smart':'tasks');
 const canFilter=!trash&&query?.kind!=='smart';
 const activeFilter=!!(query?.kind==='search'||query?.kind==='browse'&&(query.text||query.priority!==null||query.tagId));
 const headingActions=<>{!trash&&activePage&&!checked.length&&<button type="button" className="icon-button v3-view-tool" aria-label="选择本页待办" title="选择本页待办" disabled={busy||reading||selectableIds().length===0} onClick={togglePage}><ListChecks size={17}/></button>}{canFilter&&<button type="button" className="icon-button v3-view-tool" aria-label="筛选任务" title="筛选任务" aria-expanded={filterOpen} data-active={filterOpen||activeFilter||undefined} disabled={reading||!!readError} onClick={()=>setFilterOpen(v=>!v)}><Filter size={17}/></button>}{layoutMenu}{snapshot?.selectedList&&<Menu trigger={<button type="button" className="icon-button v3-view-tool" aria-label="清单管理" title="清单管理"><MoreHorizontal size={19}/></button>} items={[...(!allLoaded?[{label:'批量创建',run:openBatchCapture},{label:'新建分组',run:()=>openSection()}]:[]),{label:'清单排序',run:loadOrder,disabled:busy||reading},{label:'编辑清单状态',run:()=>setStatusOpenSignal(v=>v+1),disabled:busy||reading||!!readError}]} open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined}/>}</>;
 const toolbarTitle=activity?'活动分析':workflow?'自动化工作台':report?'任务回顾':goals?'目标管理':planning?planningNames[planning]:smart?'智能清单':module?moduleNames[module]:trash?'回收站':heading;
 const {value:searchViewPayload}=searchView,{value:migrationViewPayload}=migrationView,{value:captureViewPayload}=captureView,{value:rowViewPayload}=rowView,{value:catalogViewPayload}=catalogView,{value:bulkViewPayload}=bulkView;
 return <WorkspaceFrame rootClass={'app v3-shell v3-workspace '+(compact?'compact-mobile ':'')+(currentDetail?'has-detail':'')} style={layout.style as React.CSSProperties} compact={compact} sidebarHidden={sidebarPrefs.hidden} detailVisible={!!currentDetail} mobileNav={mobileNav} closeNav={()=>setMobileNav(false)}
  navigation={compact?<MobileNav {...navArgs}/>:<DesktopNav {...navArgs}/>}
  sidebarContent={<OriginalSidebar favorites={(snapshot?.lists??[]).filter(l=>sidebarPrefs.favorites.includes(l.id)&&!sidebarPrefs.archived.includes(l.id)&&l.id!==sourceSidebar.inboxId)} archivedIds={sidebarPrefs.archived} source={sourceSidebar} sidebarOrder={sidebarPrefs.order} setSidebarOrder={orderSection} hiddenDesktop={!compact&&sidebarPrefs.hidden} collapsed={sidebarPrefs.collapsed} setCollapsed={changeCollapsed} sidebar={mobileNav} setSidebar={setMobileNav} layout={layout} data={{lists:snapshot?.lists??[],folders,tags}} views={views.slice(0,3).map(([key,label])=>[key,label,viewIcons[key]])} history={[["trash","回收站",Trash2],["history","操作历史",History],["conflicts","冲突记录",AlertCircle]]} nav={nav} listRow={listRow} editEntity={(kind:'tag')=>openCatalog(kind,'create')}/>}
  workspace={<>
   <WorkspaceToolbar compact={compact} sidebarHidden={sidebarPrefs.hidden} toggleSidebar={()=>setSidebarPrefs(v=>({...v,hidden:!v.hidden}))} toggleMobileNav={()=>setMobileNav(v=>!v)} title={toolbarTitle} quiet={activeTasks||module==='focus'||module==='habit'||module==='stats'||module==='template'||module==='series'||module==='reward'||smart||activity||report||goals||workflow||!!planning&&planning!=='timeline'} module={railModule} quickAdd={onRailTool?()=>onRailTool('capture'):undefined} detailVisible={!!currentDetail} detailClosing={detailClosing} toggleDetail={currentDetail?closeSelectedDetail:undefined} openSearch={showPalette} searchDisabled={busy} extras={<>{headerActions}<button type="button" className="icon-button" aria-label="同步" title="同步" disabled={busy} onClick={()=>void run(()=>app.sync(),()=>setNotice('同步请求已完成，检查待处理状态'))}><RefreshCw size={17}/></button></>}/>
   <div className={'task-content '+(railModule!=='tasks'?'module-content':'')} data-workspace-module={visualModule} data-view-changing={viewChanging||undefined} ref={contentRef}>{hostTools}
    {capacity.mode!=='normal'&&<div role="status" className="v3-notice">本机存储容量紧张，部分统计、预测及回顾索引暂停重建。已有数据未删除；建议释放存储空间或先导出备份，容量恢复后自动继续。请勿直接清除站点数据。</div>}
    {detailUnavailable&&<div role="alert" className="v3-notice">所选任务已不可用（可能已永久删除）。详情仅供核对未提交草稿，禁止继续写入。</div>}
    {readError&&<div role="alert" className="v3-notice">读取失败：{explain(readError)}{snapshot?'（保留上次读取结果，暂不可编辑）':''}<Button disabled={busy} onClick={()=>{setReading(true);setTokens([null]);setChecklistAfter(undefined);refresh(v=>v+1)}}>重新读取</Button></div>}
    {error&&<div role="alert" className="v3-notice">{error}</div>}

    {snapshot?.rejection&&<div role="alert" className="v3-notice">同步冲突：{explain(snapshot.rejection.reason??'未知原因')}。待处理操作仍保留。<Button disabled={busy} onClick={()=>{if(window.confirm('将当前待同步队列全部移入冲突记录？原始操作和预测内容将保留。'))void run(()=>app.discardRejected(),()=>setConflictOpen(true))}}>保留冲突并恢复权威数据</Button></div>}
    {(module||planning||smart||goals||report||workflow||activity)&&<WorkspaceLoadBoundary key={visualModule} title={toolbarTitle} onBack={()=>navigate('tasks')}>
    <Suspense fallback={<WorkspaceState kind="loading" title={'正在加载'+toolbarTitle}/>}>
    {activity&&<ActivityWorkspace scope={activityScope} port={activityPort} today={localDay()} onOpenReview={date=>navigate('report',date)}/>}
    {module==='stats'&&snapshot&&<StatisticsWorkspace app={app} lists={snapshot.lists} version={snapshot.viewVersion} today={localDay()} zone={goalZone} busy={busy||reading||!!readError} onOpen={open} navigate={navigate}/>}
    {module&&module!=='stats'&&snapshot&&<BusinessWorkspace key={module} kind={module} app={app} preferences={preferences} version={snapshot.viewVersion} busy={busy||reading||!!readError} run={(work,done)=>run(()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');return work()},done)} onDirty={onModuleDirty} onOpen={open} taskId={currentDetail?.task.status!=='deleted'?currentDetail?.task.id??null:null}/>}
    {planning==='timeline'&&snapshot&&<TimelineWorkspace app={app} version={snapshot.viewVersion} today={localDay()} zone={goalZone} lists={snapshot.lists} busy={busy||reading||!!readError} onOpen={open} preferences={preferences} run={(work,done)=>run(()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');return work()},done)}/>}
    {planning&&planning!=='timeline'&&snapshot&&<PlanningWorkspace key={planning} app={app} mode={planning} preferences={preferences} version={snapshot.viewVersion} lists={snapshot.lists} busy={busy||reading||!!readError} run={(work,done)=>run(()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');return work()},done)} onOpen={open} onDirty={onModuleDirty}/>}
    {smart&&snapshot&&<SmartLists createRequested={smartCreateRequested} onCreateConsumed={()=>setSmartCreateRequested(false)} app={app} version={snapshot.viewVersion} busy={busy||reading||!!readError} run={(work,done)=>run(()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');return work()},done)} onDirty={onModuleDirty} onChoose={row=>{const {day,timeZone}=browseQuery();choose({kind:'smart',id:row.id,day,timeZone})}}/>}
    {goals&&<GoalsWorkspace app={app} version={reading||readError?undefined:snapshot?.viewVersion} zone={goalZone} lists={snapshot?.lists??[]} select={open} data={undefined} today={localDay()} storage={preferences} onClose={()=>navigate("tasks")} onOpenReport={(date:string)=>navigate("report",date)} onEditingChange={onModuleDirty} progressSource={goalSource} progressVersion={reading||readError?undefined:snapshot?.viewVersion}/> }
    {report&&<TaskReview key={reportDate??"today"} storage={preferences} open page data={undefined} today={localDay()} initialDate={reportDate} onClose={()=>navigate("tasks")} select={open} schedule={undefined} closeout={undefined} blocked={busy||reading||!!readError} onEditingChange={onModuleDirty} reviewSource={reviewSource} boundedSource={boundedReview} progressSource={goalSource} progressVersion={reading||readError?undefined:snapshot?.viewVersion} onFreezePlan={(date:string,viewVersion:Cursor)=>run(()=>{if(draftDirty.current||inlineId)throw Error('请先保存或放弃任务草稿');return app.freezePlanBaseline(date,goalZone,viewVersion)},()=>setNotice('已冻结当天计划基线'))} onApplyCommands={(commands:ReviewModel['commands'],viewVersion:Cursor)=>run(()=>{if(draftDirty.current)throw Error('请先保存或放弃任务详情草稿');return commands.length===1?app.executeFromView(commands[0],viewVersion):app.executeTransaction(commands,viewVersion)})}/>}
    {workflow&&<WorkflowWorkspace app={app} version={reading||readError?undefined:snapshot?.viewVersion} busy={busy||!!readError} run={(work,done)=>run(()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');return work()},done)} onDirty={onModuleDirty} onClose={()=>navigate('tasks')} today={localDay()} timeZone={goalZone}/>}
    </Suspense></WorkspaceLoadBoundary>}
    {!module&&!planning&&!smart&&!goals&&!report&&!workflow&&!activity&&<>
    <SharedHeading title={trash?'回收站':heading} today={localDay()} query={query?.kind==='search'?query.text:''} summary={(activePage?' · '+(allLoaded?'':'本页 ')+displayed.length+' 项':'')+(activeFilter&&!filterOpen?' · 已筛选':'')} actions={headingActions}/>
    {canFilter&&filterOpen&&<form className="v3-filter-bar" aria-label="任务筛选" onSubmit={searchTasks}><SearchField inputRef={undefined} aria-label="搜索任务" maxLength={200} value={search} onValueChange={setSearch} placeholder={query?.kind==="search"?"标题、备注、标签或清单":"标题或备注"}/>{query?.kind!=='search'&&<SharedSelect aria-label="优先级筛选" value={priority===null?'':String(priority)} onValueChange={value=>setPriority(value===''?null:priorityFromInput(value))}><Option value="">所有优先级</Option>{['无优先级','低优先级','中优先级','高优先级'].map((n,i)=><Option key={i} value={String(i)}>{n}</Option>)}</SharedSelect>}<Button type="submit" disabled={busy||reading}>搜索</Button>{query?.kind==='browse'&&<Button type="button" disabled={busy||reading||!!readError||!!draftDirty.current||!!inlineId} onClick={openSaveSearch}>保存当前筛选为智能清单</Button>}{query?.kind==='browse'&&query.tagId&&<small>已按标签筛选</small>}{filtered&&<Button disabled={busy} onClick={()=>{setSearch('');setPriority(null);choose(query?.kind==='browse'&&query.listId?{kind:'list',listId:query.listId}:browseQuery(query?.kind==='browse'?query.view:'all'))}}>清除筛选</Button>}</form>}
    {captureList&&!trash&&query?.kind!=='smart'&&!(query?.kind==='browse'&&query.view==='completed')&&<><SharedCapture draft={title} onDraft={captureDraft} onSubmit={addTask} inputRef={captureInput} onKeyDown={captureKeyDown} onCompositionStart={()=>setCaptureComposing(true)} onCompositionEnd={()=>setCaptureComposing(false)} describedBy={preview?'v3-capture-preview':undefined} compact={compact} inputDisabled={busy||reading||!!readError} maxLength={1000} disabled={busy||reading||!!readError||!title.trim()||captureComposing||!literal&&!!preview?.error} placeholder={snapshot?.selectedList?'添加任务，例如：阅读 明天 09:00 !2':'添加任务到 '+captureList?.name+'…'} submitLabel="创建任务" menu={undefined}/>
    {preview&&<div className="v3-capture-preview" id="v3-capture-preview" aria-label="智能录入预览">
     <div className="v3-capture-preview-main" role="status" aria-live="polite">{literal?<span>将按原文创建，不提取日期或属性</span>:preview.error?<span className="task-warning">{preview.error}</span>:<><span className="v3-capture-preview-title">{preview.parsed.title}</span><span className="v3-capture-chips">{preview.parsed.date&&<span><CalendarDays size={13}/>{preview.parsed.date}{preview.parsed.time?' '+preview.parsed.time:''}</span>}{preview.parsed.priority>0&&<span><Flag size={13}/>{['','低优先级','中优先级','高优先级'][preview.parsed.priority]}</span>}{preview.parsed.points!==undefined&&<span><Gift size={13}/>{preview.parsed.points} 积分</span>}{preview.reminder&&<span>含默认提醒</span>}</span></>}</div>
     <button type="button" className="text-link" disabled={busy||reading} onClick={()=>{setLiteralCapture(literal?null:title);captureInput.current?.focus({preventScroll:true})}}>{literal?'恢复识别':'保留原文'}</button>
    </div>}</>}
    {snapshot&&query?.kind==='browse'&&query.view==='today'&&!filtered&&<NextActionPanel app={app} version={snapshot.viewVersion} day={query.day} zone={query.timeZone} disabled={busy||reading||!!readError||viewChanging||!!inlineId} onOpen={id=>open(id)} onRelease={task=>{if(draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}void run(()=>execute({type:'task.patch',id:task.id,baseRevision:task.revision,patch:{executionHold:null}}),()=>setNotice('已恢复执行'))}} undoTitle={scheduleUndo?.app===app?scheduleUndo.receipt.before.title:undefined} onUndo={undoSchedule} onSchedule={scheduleFromRow}/>}
    {sectionListId&&sectionError&&<p role="status">分组目录未完整读取：{sectionError}。跨分组拖拽暂不可用。</p>}
    {activePage&&!allLoaded&&<p className="v3-page-hint muted small">分页浏览 · 完整排序需加载全部任务</p>}
    {snapshot?.selectedSmart?.archived&&<p role="status">此智能清单已归档。</p>}

    {snapshot?.selectedList&&<TaskStatusSettings openSignal={statusOpenSignal} hideTrigger key={snapshot.selectedList.id} data={{lists:[snapshot.selectedList]}} update={undefined} disabled={busy||reading||!!readError} v3={{version:reading||readError?undefined:snapshot.viewVersion,save:(listId:string,config:StatusConfig,version:string)=>run(async()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');const command=await app.statusMigration(listId as EntityId,config,version as Cursor);if(command.members.length&&!window.confirm('将 '+command.members.length+' 项任务回退到基础阶段？任务本身不会删除。'))throw Error('已取消状态迁移');await app.executeFromView(command,version as Cursor)})}}/>}
    {reorder&&<section className="v3-form" aria-label="清单排序"><h3>完整清单排序</h3><DndContext sensors={reorderSensors} collisionDetection={closestCenter} onDragEnd={({active,over})=>{if(!over||busy||draftDirty.current)return;setOrderRows(rows=>{const from=rows.findIndex(r=>r.id===active.id),to=rows.findIndex(r=>r.id===over.id);return from<0||to<0||from===to?rows:arrayMove(rows,from,to)})}}><SortableContext items={orderRows.map(r=>r.id)} strategy={verticalListSortingStrategy}>{orderRows.map((r,i)=><OrderRow key={r.id} row={r} index={i} count={orderRows.length} disabled={busy} move={changeOrder}/>)}</SortableContext></DndContext><div className="v3-actions"><Button variant="primary" disabled={busy||orderRows.length===0} onClick={submitOrder}>保存排序</Button><Button disabled={busy} onClick={()=>setReorder(null)}>取消排序</Button></div></section>}
    {!trash&&activePage&&checked.length>0&&<div className="bulk-bar v3-bulk-bar" data-has-selection={checked.length>0||undefined}><button type="button" className="text-link" disabled={busy||reading||selectableIds().length===0} onClick={togglePage}>{selectableIds().length>0&&selectableIds().every(id=>checked.includes(id))?'取消选择本页':'选择本页待办'}</button>{checked.length>0&&<><button type="button" className="text-link" disabled={busy} onClick={()=>clearSelection()}>清除选择</button><span role="status">已选 {checked.length} 项{checked.length>pageSelected?'（其他页或折叠分组 '+ (checked.length-pageSelected)+' 项）':''}</span><Button compact disabled={busy||reading} onClick={bulk}>批量完成（{checked.length}）</Button><SharedSelect aria-label="批量优先级" value={String(batchPriority)} disabled={busy||reading} onValueChange={v=>setBatchPriority(priorityFromInput(v))}>{['无优先级','低优先级','中优先级','高优先级'].map((n,i)=><Option key={i} value={String(i)}>{n}</Option>)}</SharedSelect><Button disabled={busy||reading||checked.length>50} onClick={applyBulkPriority}>应用批量优先级</Button><Button disabled={busy||reading||!!readError||checked.length>50} onClick={openBulkProperties}>批量属性编辑</Button></>}</div>}
    {!snapshot&&!readError&&<WorkspaceState kind="loading" title="正在读取任务"/>}
    {trash&&activePage&&displayed.length>0&&<p className="v3-trash-hint">已删除的任务可以通过任务操作菜单恢复。当前为本页记录。</p>}
    {activePage&&!reading&&!readError&&buckets.length===0&&<WorkspaceState kind="empty" icon={trash?Trash2:query?.kind==='smart'?Filter:ListTodo} title={trash?'回收站为空':activePage.next?'本批无匹配，请继续搜索':query?.kind==='browse'||query?.kind==='smart'||query?.kind==='search'?'本页暂无匹配任务':'暂无任务'} hint={trash?'已删除任务将在这里显示。':activePage.next?'使用下一页继续查找。':query?.kind==='smart'||query?.kind==='search'||activeFilter?'可以调整筛选条件后重试。':'添加一项任务开始吧。'}/>}
    {activePage&&<SharedListGroups preferRowDrop={sectionDrag} sensors={reorderSensors} ids={rowIds} buckets={buckets} collapsedBucket={(b:TaskBucket)=>folded.includes(b.id)} toggleBucket={toggleBucket} groupEnabled={(b:TaskBucket)=>canDrag&&sectionDrag&&!b.completed&&(b.id==='unassigned'||!!b.section)} groupMenu={(b:TaskBucket)=>{const section=viewSections.find(r=>r.kind==='section'&&r.id===b.id);return section&&<Menu trigger={<button type="button" className="icon-button" aria-label={'分组操作 '+b.name}><MoreHorizontal size={16}/></button>} items={[{label:'编辑分组',run:()=>openSection(section)},{label:'删除空分组',danger:true,run:()=>deleteEmptySection(section)},{label:'迁移任务并删除分组',danger:true,run:()=>openSectionMigration(section)}]} open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined}/>}} query="" large={false}
     onDragStart={()=>{if(canDrag&&snapshot?.selectedList){dragFence.current={version:snapshot.viewVersion,listId:snapshot.selectedList.id,layout:canonical(listLayout)};setSortingRows(true)}}} onDragCancel={()=>{dragFence.current=null;setSortingRows(false)}} onDragEnd={({active,over}:{active:{id:string};over:{id:string}|null})=>finishDrag(String(active.id),over?String(over.id):null)} renderTask={(t:TaskRow)=>{
     const rowBusy=busy||reading||!!readError,selectable=t.status==='pending'&&t.occurrence?.mode!=='completion';
     const list=snapshot?.rowLists.find(l=>l.id===t.listId),presentation=rowPresentation(t,localDay());
     const actionTags=[...new Map([...tags,...t.tagIds.flatMap(id=>{const tag=rowTagMap.get(id);return tag?[tag]:[]})].map(tag=>[tag.id,tag])).values()];
     const changeStatus=(value:string)=>{if(list)updateRow(t,{type:'task.stage',id:t.id,baseRevision:t.revision,listRevision:list.revision,value})};
     const setSchedule=(date:string|null)=>scheduleFromRow(t,date);
     return <SharedTaskRow key={t.id} task={presentation.task} lists={snapshot?.rowLists??[]} tags={actionTags} selected={selected===t.id} checked={checked.includes(t.id)}
      toggle={(range:boolean)=>toggleRow(t,range)} select={()=>open(t.id)} chooseRow={(e:RowSelectionEvent)=>chooseRow(t,e)} onHold={selectable?()=>{if(updateSelection([...checked,t.id]))selectionAnchor.current=t.id}:undefined}
      move={t.status==='pending'?()=>openRowDialog(t,'move'):undefined}
      duplicate={t.status==='pending'&&snapshot?()=>{if(draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}const id=newEntityId();void run(()=>duplicateTaskFromView(app,t,snapshot.viewVersion,id,newEntityId),()=>{setTokens([null]);open(id,true);setNotice('已复制任务内容，不复制重复规则、提醒、依赖或附件')})}:undefined}
      saveTemplate={t.status==='pending'&&snapshot?()=>{if(draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}void run(()=>saveTaskTemplate(app,t,snapshot.viewVersion,newEntityId()),()=>setNotice('模板已保存到本机'))}:undefined}
      finish={()=>updateRow(t,{type:'task.complete',id:t.id,baseRevision:t.revision})} reopen={()=>updateRow(t,{type:'task.reopen',id:t.id,baseRevision:t.revision})}
      remove={()=>updateRow(t,{type:'task.delete',id:t.id,baseRevision:t.revision})} restore={()=>updateRow(t,{type:'task.restore',id:t.id,baseRevision:t.revision})}
      today={localDay()} showCustomStatuses={!!list} onStatusChange={changeStatus} manual={canDrag} blockedTask={t.status==='pending'&&!!snapshot?.rowBlocked[t.id]} pinned={pins.includes(t.id)} togglePin={()=>pin(t.id)} conflict={false}
      schedule={(date:string)=>setSchedule(date)} updateFields={(patch:{priority?:Priority;date?:string;stage?:string})=>{if(patch.priority!==undefined)updateRow(t,{type:'task.edit',id:t.id,baseRevision:t.revision,patch:{priority:patch.priority}});else if(patch.date==='')setSchedule(null);else if(patch.stage)changeStatus(patch.stage)}}
      toggleTag={(id:EntityId)=>{try{const command=organizeTask(t,{tagIds:t.tagIds.includes(id)?t.tagIds.filter(x=>x!==id):[...t.tagIds,id]});if(command)updateRow(t,command)}catch(e){setError(message(e))}}}
      compactLayout={compact} shortcuts={shortcuts} navigate={(key:string,range:boolean)=>navigateRow(t,key,range)} inlineEdit={inlineId===t.id}
      beginInline={()=>{if(!rowBusy&&(selected!==t.id||!draftDirty.current))setInlineId(t.id);else setError('请先保存详情草稿')}}
      endInline={(restoreFocus:boolean)=>endRowEdit(t.id,restoreFocus)}
      saveInline={(title:string,previous:string,restoreFocus:boolean)=>{if(!inlineBase||taskEditFingerprint(inlineBase)!==taskEditFingerprint(t)||t.title!==previous){setError('任务已变化，请重新打开标题编辑');endRowEdit(t.id,restoreFocus);return}if(title.trim()&&title!==t.title)void updateRow(t,{type:'task.edit',id:t.id,baseRevision:t.revision,patch:{title:title.trim()}}).then(()=>endRowEdit(t.id,restoreFocus));else endRowEdit(t.id,restoreFocus)}}
      fields={listLayout.fields} source={{...presentation.source,busy:rowBusy,completionDisabled:t.occurrence?.mode==='completion',selectionDisabled:!selectable,checklist:snapshot?.rowChecklist[t.id]??null,actionTags,openDate:canScheduleRow(t)?()=>openRowDialog(t,'date'):undefined}}/>;
    }}/>}
    {activePage&&(tokens.length>1||activePage.next)&&<div className="v3-pagination"><Button compact disabled={busy||reading||tokens.length===1} onClick={()=>setTokens(t=>t.slice(0,-1))}><ChevronLeft size={14}/>上一页</Button><small>第 {tokens.length} 页{(query?.kind==='browse'||query?.kind==='smart'||query?.kind==='search')?' · 检查 '+activePage.examined+' 条':''}</small><Button compact disabled={busy||reading||!activePage.next} onClick={()=>setTokens(t=>[...t,activePage.next!])}>下一页<ChevronRight size={14}/></Button></div>}
    </>}
    {<Modal open={historyOpen} onClose={()=>setHistoryOpen(false)} title="操作历史" description={undefined} onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}><section className="v3-form" aria-label="操作历史">{history.map(h=><div className="v3-history-row" key={h.sequence}><span>{h.operation.command.type} · {h.outcome==='confirmed'?'已确认':'冲突'}</span><small>{h.at}</small>{h.outcome==='confirmed'&&h.beforeEdit&&<Button compact disabled={busy} onClick={()=>void run(()=>app.undoEdit(h.sequence))}><Undo2 size={14}/>撤销编辑</Button>}</div>)}<div className="v3-actions"><Button disabled={busy||historyAfter===undefined} onClick={()=>setHistoryAfter(undefined)}>首页</Button><Button disabled={busy||history.length<50} onClick={()=>setHistoryAfter(history.at(-1)?.sequence)}>下一页历史</Button></div></section></Modal>}
    {<Modal open={conflictOpen} onClose={()=>setConflictOpen(false)} title="冲突记录" description={undefined} onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}><section className="v3-form" aria-label="冲突记录">{conflicts.length===0&&<p className="muted">暂无已归档冲突</p>}{conflicts.map(c=><details key={c.operation.operationId}><summary>{c.operation.command.type} · {explain(c.receipt?.reason??c.blocked??'队列保留')}</summary><pre>{JSON.stringify(c.operation.command,null,2)}</pre><pre>{JSON.stringify(c.predicted,null,2)}</pre></details>)}</section></Modal>}
   </div>
   <footer className="v3-statusbar" aria-label="同步状态"><span title={snapshot?'同步游标 '+snapshot.cursor:undefined}>{snapshot?'待同步 '+snapshot.pendingCount+' 项':'正在读取'}{snapshot?.rejection?' · 有冲突':''}{busy?' · 正在处理':viewChanging&&reading?' · 正在切换':readError?' · 读取失败':''}</span>{scheduleUndo?.app===app&&<button type="button" className="text-link" disabled={busy||reading||!!readError||viewChanging||!!inlineId} title={scheduleUndo.receipt.before.title} onClick={undoSchedule}>撤销改期</button>}{pendingModule?<span role="status" className="v3-status-notice">正在加载{pendingModule}</span>:detailPending?<span role="status" className="v3-status-notice">正在读取任务详情</span>:notice&&<span role="status" className="v3-status-notice">{notice}</span>}</footer>
  </>}>
  {palettePresent&&<CommandPalette open={palette} onClose={()=>setPalette(false)} onExited={()=>setPalettePresent(false)} entries={commands} storage={preferences} onSearchAll={searchAll} initialQuery={query?.kind==='search'?query.text:""} searchSource={paletteSource} searchVersion={reading||readError?undefined:snapshot?.viewVersion} onSelectHit={selectPaletteHit}/>}
  {searchViewPayload&&<Modal key={searchView.session} open={searchView.open} title="保存智能清单" className="entity-dialog" description="保存已应用的筛选条件，不保存搜索框中尚未执行的修改。" onClose={()=>{if(!busy)setSavedSearch(null)}} onCloseAutoFocus={undefined} onExited={searchView.onExited} onPresented={searchView.onPresented}><form onSubmit={e=>{e.preventDefault();submitSaveSearch()}}><label className="field"><span>名称</span><input aria-label="保存筛选名称" value={savedSearchName} maxLength={200} disabled={busy} onChange={e=>setSavedSearchName(e.target.value)}/></label>{snapshot?.viewVersion!==searchViewPayload.version&&<p role="alert">工作空间已变化，请重新打开。</p>}<div className="dialog-actions"><Button type="button" disabled={busy} onClick={()=>setSavedSearch(null)}>取消</Button><Button type="submit" variant="primary" disabled={busy||reading||!!readError||!savedSearchName.trim()||snapshot?.viewVersion!==searchViewPayload.version}>保存智能清单</Button></div></form></Modal>}
  {organizationPayload&&<OrganizationDialog key={organizationPresence.session} open={organizationPresence.open} onExited={organizationPresence.onExited} onPresented={organizationPresence.onPresented} app={app} {...organizationPayload} blocked={!organizationPresence.open||busy||reading||!!readError||snapshot?.viewVersion!==organizationPayload.version} onClose={()=>{if(!busy)setOrganizationDialog(null)}} run={(work,done)=>run(()=>{if(draftDirty.current||inlineId||!organizationPresence.open||snapshot?.viewVersion!==organizationPayload.version)throw Error('view-changed');return work()},done)} onSaved={()=>{setOrganizationDialog(null);clearSelection();setNotice('跨清单组织已保存到本机，等待同步确认')}}/>}
  {migrationViewPayload&&<Modal key={migrationView.session} open={migrationView.open} title="迁移任务并删除分组" className="entity-dialog" description="删除分组，不删除任务。所有引用该分组的任务将移到原清单的未分组。" onClose={()=>{if(!busy)setSectionMigration(null)}} onCloseAutoFocus={undefined} onExited={migrationView.onExited} onPresented={migrationView.onPresented}>
    <p><strong>{migrationViewPayload.name}</strong></p>
    <p>待办 {migrationViewPayload.preview.counts.pending} 项 · 已完成 {migrationViewPayload.preview.counts.completed} 项 · 回收站 {migrationViewPayload.preview.counts.deleted} 项</p>
    <p className="muted small">保留任务身份、排序键、时间、关联、标签与历史状态。分组删除不可撤销；如果成员或版本变化，整批操作将拒绝。</p>
    {snapshot?.viewVersion!==migrationViewPayload.version&&<p role="alert">工作空间已变化，请重新打开预览。</p>}
    <div className="dialog-actions"><Button disabled={busy} onClick={()=>setSectionMigration(null)}>取消</Button><Button variant="primary" disabled={busy||reading||!!readError||snapshot?.viewVersion!==migrationViewPayload.version} onClick={submitSectionMigration}>确认迁移并删除</Button></div>
  </Modal>}
  {bulkViewPayload&&<BulkPropertiesDialog key={bulkView.session} open={bulkView.open} onExited={bulkView.onExited} onPresented={bulkView.onPresented} app={app} selection={bulkViewPayload} blocked={!bulkView.open||busy||reading||!!readError||snapshot?.viewVersion!==bulkViewPayload.version} onClose={()=>{if(!busy)setBulkDialog(null)}} run={(work,done)=>run(()=>{if(draftDirty.current||inlineId||snapshot?.viewVersion!==bulkViewPayload.version)throw Error('view-changed');return work()},done)} onSaved={()=>{setBulkDialog(null);clearSelection();setNotice('批量属性已保存到本机')}}/>}
  {captureViewPayload&&<BatchCapture key={captureView.session} open={captureView.open} data={{lists:snapshot?.lists??[],tasks:[]}} today={captureViewPayload.day} defaultList={captureViewPayload.listId} blocked={!captureView.open||busy||reading||!!readError||snapshot?.viewVersion!==captureViewPayload.version} onClose={()=>{if(!busy)setCaptureDialog(null)}} onApply={undefined} onExited={captureView.onExited} onPresented={captureView.onPresented} defaults={undefined} v3={{preview:(text:string,listId:EntityId)=>parsedCapturePreview(preferences,listId,captureViewPayload.day,text),apply:async(text:string,listId:EntityId)=>run(()=>{if(draftDirty.current||inlineId||snapshot?.viewVersion!==captureViewPayload.version)throw Error('view-changed');return app.executeFromView(parsedCaptureCommand(preferences,listId,captureViewPayload.day,text,newEntityId),captureViewPayload.version)},()=>{setCaptureDialog(null);setTokens([null]);setNotice('批量任务已保存到本机')})}}/>}
  {rowViewPayload&&<RowActionDialog key={rowView.session} open={rowView.open} onExited={rowView.onExited} onPresented={rowView.onPresented} dialog={rowViewPayload} app={app} busy={!rowView.open||busy} stale={reading||!!readError||snapshot?.viewVersion!==rowViewPayload.version} run={(work,done)=>run(()=>{if(draftDirty.current||inlineId)throw Error('请先保存任务草稿');return work()},done)} onClose={()=>setRowDialog(null)} onSaved={()=>{setRowDialog(null);setNotice('任务已保存到本机')}}/>}
  {catalogViewPayload&&<EditCatalog key={catalogView.session} open={catalogView.open} onExited={catalogView.onExited} onPresented={catalogView.onPresented} dialog={catalogViewPayload} folders={folders} busy={!catalogView.open||busy||reading} stale={snapshot?.viewVersion!==catalogViewPayload.version} onSave={saveCatalog} onClose={()=>setCatalogDialog(null)}/>}
  {currentDetail&&<TaskEditor key={currentDetail.task.id} app={app} detail={currentDetail} closing={detailClosing} onOpen={open} compact={compact} preferences={preferences} attachments={attachments} resizeHandle={<PanelHandle kind="detail" value={layout.size.detail} onChange={(v:number)=>layout.change("detail",v)}/>} onMotionTouch={detailMotion.interruptTouch} lists={snapshot?.lists??[]} busy={busy||reading||!!readError||detailUnavailable||detailPending} run={run} onTemplateSaved={()=>setNotice('模板已保存到本机')} onGroupCatalog={row=>{if(busy||reading||readError||draftDirty.current||inlineId||snapshot?.viewVersion!==currentDetail.viewVersion)return;if(row&&(row.kind!=='section'||row.listId!==currentDetail.task.listId))return;setCatalogDialog({kind:'section',mode:row?'rename':'create',row,listId:currentDetail.task.listId,version:currentDetail.viewVersion})}} onClose={()=>finishDetailClose(true)} closeRequest={closeRequest} leaveRequest={leaveRequest} onChecklistPage={setChecklistAfter} onDirty={onDirty} onFilterTag={id=>{setSearch('');setPriority(null);choose({...browseQuery('all'),tagId:id})}}/>}
 </WorkspaceFrame>;
}
