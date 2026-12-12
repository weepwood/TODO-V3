import {TaskEditorialCapture,TaskEditorialHeader} from './TaskEditorialHeader.tsx';
import {useStudioProfile} from '../../../design-system/useStudioProfile.js';
import {SharedAction as Button} from '../../../components/TypedControls.ts';
import {V3Select as SharedSelect,V3Option as Option} from '../../../components/TypedSelect.ts';
import {deferredWorkspace} from './deferred-workspace.ts';
import {WorkspaceLoadBoundary} from './WorkspaceLoadBoundary.tsx';
import {WorkspaceState} from './WorkspaceState.tsx';
import {NextActionPanel} from './NextActionPanel.tsx';
import {useRetainedDialog,type DialogPresentation} from './useRetainedDialog.ts';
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
import {CapturePreview} from './CapturePreview.tsx';
import {captureIntent,makeCaptureRequest,parsedCapturePreview,parsedCaptureCommand} from './task-defaults.ts';
const StatisticsWorkspaceLoad=deferredWorkspace(()=>import('./StatisticsWorkspace.tsx').then(m=>({default:m.StatisticsWorkspace}))),StatisticsWorkspace=StatisticsWorkspaceLoad.Component;
import type {ActivityPort} from './ActivityWorkspace.tsx';
const ActivityWorkspaceLoad=deferredWorkspace(()=>import('./ActivityWorkspace.tsx').then(m=>({default:m.ActivityWorkspace}))),ActivityWorkspace=ActivityWorkspaceLoad.Component;
const TimelineWorkspaceLoad=deferredWorkspace(()=>import('./TimelineWorkspace.tsx').then(m=>({default:m.TimelineWorkspace}))),TimelineWorkspace=TimelineWorkspaceLoad.Component;
import {TaskStatusSettings} from '../../../components/TaskStatusSettings.jsx';
import type {StatusConfig} from '../../../core/v3/contracts.ts';
import {useEffect,useMemo,useRef,useState,Suspense} from 'react';
import type {ComponentType,ReactNode,FormEvent} from 'react';
import {ListTodo,List,Trash2,Plus,RefreshCw,History,ChevronLeft,ChevronRight,Undo2,CalendarDays,CalendarRange,CalendarClock,ChartNoAxesGantt,Kanban,Grid2X2,Filter,Repeat,Timer,Gift,Receipt,CalendarPlus,Bookmark,AlertCircle,Sun,Clock,CheckCircle2,Target,ChartNoAxesCombined,Workflow,MoreHorizontal,FolderInput,GripVertical,ListChecks} from 'lucide-react';
import {Menu} from '../../../ui.jsx';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';
import {SidebarRow} from '../../../components/SidebarRow.jsx';
import {DetailSurface,LoadingTaskDetail} from '../../../components/DetailSurface.jsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {useTaskListMotion} from '../../../components/useTaskListMotion.js';
import {TaskRow as OriginalTaskRow} from '../TaskRow.jsx';
import {desktopSelection} from '../../../core/task-list-interaction.js';
import {defaults as shortcutDefaults,shortcutAction} from '../../../core/shortcuts.js';
import {rowPresentation,rowScheduleCommand,scheduleUndoReceipt,undoRowSchedule,canScheduleRow,canReorderRows,rowReorderCommand,canDragSectionRows,sectionDropCommand} from './row-presentation.ts';
const TaskEditorLoad=deferredWorkspace(()=>import('./TaskEditor.tsx').then(m=>({default:m.TaskEditor}))),TaskEditor=TaskEditorLoad.Component;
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
import {DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,closestCenter} from '@dnd-kit/core';
import {SortableContext,useSortable,verticalListSortingStrategy,sortableKeyboardCoordinates,arrayMove} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {usePanelLayout,PanelHandle} from '../../../panel-layout.jsx';
import {detailCloseDuration,useDetailMotion} from '../../../components/useDetailMotion.js';
import {memoryPreferences} from './ui-preferences.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {AttachmentPort} from '../../../services/v3/attachment-service.ts';
import {SharedSearch as SearchField} from '../../../components/TypedControls.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import type {Command,EntityId,TaskRow,ListRow,Cursor,Priority,CatalogRow,SmartFilter} from '../../../core/v3/contracts.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import type {TaskPageQuery,TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
const PlanningWorkspaceLoad=deferredWorkspace(()=>import('./PlanningWorkspace.tsx').then(m=>({default:m.PlanningWorkspace}))),PlanningWorkspace=PlanningWorkspaceLoad.Component;
import type {PlanningMode} from '../../../core/v3/planning.ts';
const SmartListsLoad=deferredWorkspace(()=>import('./SmartLists.tsx').then(m=>({default:m.SmartLists}))),SmartLists=SmartListsLoad.Component;
const BusinessWorkspaceLoad=deferredWorkspace(()=>import('./BusinessWorkspace.tsx').then(m=>({default:m.BusinessWorkspace}))),BusinessWorkspace=BusinessWorkspaceLoad.Component;
import {moduleNames,planningNames,type ModuleKind} from './workspace-metadata.ts';
import {resolveWorkspaceRoute,tasksRoute} from './workspace-route.ts';
const workspaceLoaders={
 activity:ActivityWorkspaceLoad,workflow:WorkflowWorkspaceLoad,smart:SmartListsLoad,statistics:StatisticsWorkspaceLoad,
 business:BusinessWorkspaceLoad,timeline:TimelineWorkspaceLoad,planning:PlanningWorkspaceLoad
};
import {browseQuery} from './browse-query.ts';
import type {BrowseQuery,TaskView} from '../../../core/v3/task-query.ts';
import {newEntityId,organizeTask,scheduleTask,priorityFromInput,taskEditFingerprint,completeSelected,reorderList,saveTaskTemplate,bulkPriority,duplicateTaskFromView} from './task-intents.ts';
import './task-workspace.css';

type CatalogDialog={kind:'list'|'folder'|'tag'|'section';listId?:EntityId;mode:'create'|'rename'|'move'|'appearance';row?:ListRow|CatalogRow;version:Cursor};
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
 task:ReturnType<typeof rowPresentation>['task'];lists:ListRow[];tags:CatalogRow[];selected:boolean;checked:boolean;picking?:boolean;studioSelection?:boolean;
 toggle:(range:boolean)=>void;select:()=>void;chooseRow:(e:RowSelectionEvent)=>void;onHold?:()=>void;
 saveTemplate?:()=>void;duplicate?:()=>void;move?:()=>void;finish:(event?:{detail:number;currentTarget:HTMLButtonElement})=>void;reopen:()=>void;remove:()=>void;restore:()=>void;today:string;showCustomStatuses:boolean;onStatusChange:(value:string)=>void;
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
 const [indexVersion,refreshIndexes]=useState(0);
 const [version,refresh]=useState(0),[loading,setReading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[readError,setReadError]=useState(''),[notice,setNotice]=useState(''),[title,setTitle]=useState('');
 // The requested address and the published image are separate. A view
 // never mixes a new filter/page token with rows from an earlier read.
 const requestKey=canonical([requestedQuery,requestedTokens,catalogAnchors.at(-1)??null,folderAnchors.at(-1)??null,tagAnchors.at(-1)??null,version]);
 const lastPublished=useRef<{app:V3Application;key:string;indexVersion:number}|null>(null),readEpoch=useRef(0);
 const viewChanging=!!snapshot&&(canonical(query)!==canonical(requestedQuery)||canonical(tokens)!==canonical(requestedTokens));
 const reading=loading||(published?.app!==app||requestKey!==published.key)&&!readError;
 const [scheduleUndo,setScheduleUndo]=useState<{app:V3Application;receipt:ReturnType<typeof scheduleUndoReceipt>}|null>(null);
 const [historyOpen,setHistoryOpen]=useState(false),[history,setHistory]=useState<HistoryRows>([]),[historyAfter,setHistoryAfter]=useState<Cursor>();
 const [historyFeedback,setHistoryFeedback]=useState<{kind:'status'|'alert';text:string}|null>(null),[historyReadError,setHistoryReadError]=useState(''),[historyLoading,setHistoryLoading]=useState(false);
 const [conflictOpen,setConflictOpen]=useState(false),[conflicts,setConflicts]=useState<Awaited<ReturnType<V3Application['conflicts']>>>([]);
 const [smartCreateRequested,setSmartCreateRequested]=useState(false);
 const [mobileNav,setMobileNav]=useState(false),[reportDate,setReportDate]=useState<string>();
 // Pending imports do not change the committed selection, title or mounted page.
 const [route,setRoute]=useState(tasksRoute);
 const {key:railModule,planning,module,visualModule}=route;
 const activeTasks=railModule==='tasks',smart=railModule==='smart',goals=railModule==='goals';
 const report=railModule==='report',workflow=railModule==='workflow',activity=railModule==='activity';
 const navigationEpoch=useRef(0),[pendingModule,setPendingModule]=useState<string|null>(null);
 const cancelNavigation=()=>{navigationEpoch.current++;setPendingModule(null)};
 const [palette,setPalette]=useState(false),[palettePresent,setPalettePresent]=useState(false);
 const [search,setSearch]=useState(''),[priority,setPriority]=useState<Priority|null>(null),[filterOpen,setFilterOpen]=useState(false),[statusOpenSignal,setStatusOpenSignal]=useState(0);
 const paletteSource=useMemo(()=>(text:string,scope:SearchScope,recent:string[],version:string,signal:AbortSignal)=>app.searchCommands(text,scope,recent,version as Cursor,signal),[app]);
 const studioTools=useStudioProfile(true);
 const [picking,setPicking]=useState(false);
 const selectionTrigger=useRef<HTMLButtonElement>(null),selectionReturnRow=useRef<EntityId|null>(null);
 const [selection,setSelection]=useState<{version:Cursor;rows:TaskRow[]}|null>(null);
 const selectedRows=selection?.rows??[],checked=selectedRows.map(r=>r.id);
 const studioPicking=studioTools&&(picking||checked.length>0);
 const clearSelection=()=>{setSelection(null);setPicking(false);selectionReturnRow.current=null};
 const exitPicking=()=>{
  const id=selectionReturnRow.current;
  clearSelection();
  if(!id){selectionTrigger.current?.focus({preventScroll:true});return}
  requestAnimationFrame(()=>{
   const rows=contentRef.current?.querySelectorAll<HTMLElement>('.task-row[data-row-id]')??[];
   const node=[...rows].find(row=>row.dataset.rowId===id)?.querySelector<HTMLButtonElement>('.task-check');
   (node&&!node.disabled?node:selectionTrigger.current)?.focus({preventScroll:true});
  });
 };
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
 const invalidateAuthority=()=>{readEpoch.current++;setReading(true);setChecklistAfter(undefined);setCatalogAnchors([undefined]);setFolderAnchors([undefined]);setTagAnchors([undefined]);clearSelection();setReorder(null);refresh(v=>v+1)};
 useEffect(()=>{mounted.current=true;const off=app.subscribe(kind=>{if(kind==='indexes')refreshIndexes(v=>v+1);else invalidateAuthority()});return()=>{mounted.current=false;off()}},[app]);
 useEffect(()=>{
  const same=lastPublished.current?.app===app&&lastPublished.current.key===requestKey;
  if(same&&lastPublished.current?.indexVersion===indexVersion){setReading(false);return}
  // Same authority/address: derived readiness may change the query path but
  // must not revoke input ownership or discard selection and pagination.
  const soft=!!same&&!!snapshot&&!loading&&!readError;
  let active=true;const epoch=readEpoch.current;if(!soft){setReading(true);setReadError('')}
  const current=()=>active&&epoch===readEpoch.current;
  app.taskWorkspace(requestedQuery,PAGE_SIZE,requestedTokens.at(-1)??null,catalogAnchors.at(-1),folderAnchors.at(-1),tagAnchors.at(-1)).then(data=>{
   if(!current())return;
   if(soft&&(data.viewVersion!==snapshot?.viewVersion||data.page?.status==='restart')){invalidateAuthority();return}
   if(data.page?.status==='restart'){
    clearSelection();setTokens([null]);setNotice('任务已变化，正在重新加载第一页。');
    // A restart at the first page also needs a new request identity.
    if(requestedTokens.length===1&&requestedTokens[0]===null)throw Error('无法取得一致的任务分页，请重新读取');
    return;
   }
   const resolved=data.query;
   const key=canonical([resolved,requestedTokens,catalogAnchors.at(-1)??null,folderAnchors.at(-1)??null,tagAnchors.at(-1)??null,version]);
   lastPublished.current={app,key,indexVersion};
   setPublished({app,data,tokens:requestedTokens,key});
   if(requestedQuery===null&&resolved!==null)setQuery(resolved);
   if(canonical(query)!==canonical(resolved)){
    setFolded([]);selectionAnchor.current=null;
    setFilterOpen(resolved?.kind==='search'||resolved?.kind==='browse'&&!!(resolved.text||resolved.priority!==null||resolved.tagId));
    setSearch(resolved?.kind==='search'||resolved?.kind==='browse'?resolved.text:'');
    setPriority(resolved?.kind==='browse'?resolved.priority:null);
   }
  }).catch(e=>{if(current()){if(soft)invalidateAuthority();else{setReadError(message(e));clearSelection()}}}).finally(()=>{if(current()&&!soft)setReading(false)});
  return()=>{active=false};
 },[app,requestKey,indexVersion]);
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
 },[app,detailTarget,checklistAfter,version,indexVersion]);
 useEffect(()=>{
  if(!historyOpen){setHistoryFeedback(null);return}let active=true;setHistoryLoading(true);setHistoryReadError('');
  app.history(50,historyAfter).then(h=>{if(active)setHistory(h)}).catch(e=>{if(active)setHistoryReadError(message(e))}).finally(()=>{if(active)setHistoryLoading(false)});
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
 const undoHistory=(sequence:Cursor)=>{
  if(gate.current||reading||readError||historyLoading||historyReadError||draftDirty.current||inlineId||moduleDirty.current){setHistoryFeedback({kind:'alert',text:'请先保存草稿或等待当前操作完成'});return}
  setHistoryFeedback(null);
  void run(async()=>{try{await app.undoEdit(sequence)}catch(e){const reason=message(e);setHistoryFeedback({kind:'alert',text:reason==='undo requires unchanged confirmed task'?'任务已变化或存在待同步操作，不能撤销此编辑。':reason==='edit cannot be undone'||reason==='history not found'?'该历史编辑已不可撤销。':explain(reason)});throw e}},()=>{setHistoryFeedback({kind:'status',text:'撤销已保存到本机，等待同步确认。'});setNotice('撤销已保存到本机，等待同步确认。')});
 };
 const choose=(q:TaskPageQuery,approved=false)=>{
  if(gate.current&&!approved||!approved&&!permitModuleExit())return false;
  cancelNavigation();
  const same=canonical(q)===canonical(requestedQuery)&&requestedTokens.length===1&&requestedTokens[0]===null;
  setRoute(tasksRoute);setSmartCreateRequested(false);setMobileNav(false);
  if(same&&!readError)return true;
  readEpoch.current++;setReading(true);setReadError('');clearSelection();setReorder(null);setQuery(q);setTokens([null]);
  if(same)refresh(v=>v+1);
  return true;
 };
 const open=(id:EntityId,approved=false)=>{if(id===detailTarget&&!detailClosing||!approved&&(gate.current||viewChanging||!!readError))return;if(!approved&&!detailClosing&&draftDirty.current){if(leaveRequest.current){leaveRequest.current(()=>{if(mounted.current)open(id,true)});return}if(!permitDiscard())return}cancelDetailClose();if(id===detailTarget)return;void TaskEditorLoad.load().catch(()=>{});detailReadEpoch.current++;setDetailTarget(id);if(id===selected)return;setDetailUnavailable(false);setChecklistAfter(undefined)};
 const captureInput=useRef<HTMLInputElement>(null),restoreCaptureFocus=useRef(false);
 useEffect(()=>{if(!busy&&!reading&&restoreCaptureFocus.current){restoreCaptureFocus.current=false;const node=captureInput.current,active=document.activeElement;if(node&&(active===document.body||active===document.documentElement||active===node))node.focus({preventScroll:true})}},[busy,reading]);
 const captureList=snapshot?.selectedList??(query?.kind==='browse'&&query.listId?snapshot?.rowLists.find(l=>l.id===query.listId):snapshot?.lists.find(l=>['inbox','收集箱'].includes(l.name.trim().toLowerCase())));
 const [literalCapture,setLiteralCapture]=useState<string|null>(null),[captureComposing,setCaptureComposing]=useState(false),[,refreshCapturePreview]=useState(0);
 const captureContext=query?.kind==='browse'?{today:query.view==='today',...(query.tagId?{tagId:query.tagId}:{}),...(query.priority===null?{}:{priority:query.priority})}:undefined;
 const captureDay=localDay(),literal=literalCapture===title;
 const compositionRef=useRef(false),captureRequest=useRef<{request:ReturnType<typeof makeCaptureRequest>;listId:EntityId}|null>(null);
 const [captureRetry,setCaptureRetry]=useState(false);
 const intent=captureList&&title.trim()&&!captureComposing?captureIntent(preferences,captureList.id,captureDay,title,literal,Date.now(),captureContext):null;
 const preview=intent?.preview??null;
 const captureDraft=(value:string)=>{setTitle(value);setLiteralCapture(null)};
 const submitCapture=(continuous:boolean)=>{
  const list=captureList;if(!list||!snapshot||!title.trim()||busy||reading||readError||compositionRef.current||captureComposing||(!captureRetry&&intent?.error))return;
  if(continuous?draftDirty.current:!permitDiscard()){if(continuous)setError('请先保存详情中的编辑');return}
  const now=Date.now(),today=localDay();
  if(!captureRequest.current){
   const latest=captureIntent(preferences,list.id,today,title,literal,now,captureContext);
   if(intent?.fingerprint!==latest.fingerprint){refreshCapturePreview(v=>v+1);setNotice('录入日期或默认提醒已变化，请核对预览后再次创建');return}
   captureRequest.current={request:makeCaptureRequest(latest),listId:list.id};
  }
  if(captureRequest.current.listId!==list.id){setError('请返回原录入清单重试，或放弃本次请求');return}
  const r=captureRequest.current.request;
  void run(async()=>{await app.capture(r.command,r.operationId,snapshot.viewVersion)},()=>{captureRequest.current=null;setCaptureRetry(false);captureDraft('');setTokens([null]);if(continuous)restoreCaptureFocus.current=true;else open(r.id,true);setNotice('任务已保存到本机')}).then(ok=>{if(!ok&&captureRequest.current?.request===r)setCaptureRetry(true)});
 };
 const addTask=(e:FormEvent)=>{e.preventDefault();submitCapture(false)};
 const captureKeyDown=(e:React.KeyboardEvent<HTMLInputElement>)=>{if(e.key==='Escape'&&preview&&!literal&&!captureComposing&&!captureRetry){e.preventDefault();e.stopPropagation();setLiteralCapture(title);return}if(e.key!=='Enter')return;if(e.nativeEvent.isComposing||e.keyCode===229||compositionRef.current||captureComposing){e.preventDefault();return}e.preventDefault();submitCapture(true)};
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
 const updateRow=async(t:TaskRow,c:Command,origin?:HTMLButtonElement)=>{
  if(busy||reading||readError||selected===t.id&&draftDirty.current){setError('请先保存草稿或等待当前操作完成');return false}
  const index=origin?displayed.filter(r=>r.status==='pending').findIndex(r=>r.id===t.id):-1;
  return run(()=>execute(c),()=>{
   setInlineId(null);
   if(origin&&index>=0)completionFocus.current={app,query:requestedQuery,tokens:requestedTokens,origin,id:t.id,index};
  });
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
  if(studioPicking||compact&&checked.length){toggleRow(t,!!e.shiftKey);return}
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
  if(!studioPicking||range)chooseRow(target,{shiftKey:range});focusRow(target.id);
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
 const canDrag=!studioPicking&&!!activePage&&(sectionDrag||canReorderRows(snapshot?.selectedList??null,activePage.rows,completeList)&&(!viewSections.length||listLayout.group==='none'))&&listLayout.sort==='manual'&&['section','none'].includes(listLayout.group)&&folded.length===0&&!activePage.rows.some(r=>r.status==='pending'&&pins.includes(r.id))&&!reorder&&!busy&&!reading&&!readError;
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
 useTaskListMotion(contentRef,{scope:canonical([query,tokens.at(-1)??null,listLayout.group,folded]),order:canonical(rowIds),enabled:!!activePage&&activeTasks&&!sortingRows,layoutKey:compact?'compact':'desktop',visibleIds:rowIds});
 const trash=snapshot?.query?.kind==='trash';
 const navigate=(key:string,date?:string,createSmart=false)=>{
  if(gate.current)return false;
  const destination=resolveWorkspaceRoute(key);
  if(!destination)return false;
  if(key==='tasks')return choose(query??browseQuery('all'));
  if(draftDirty.current){setError('请先保存或放弃详情草稿');return false}
  const hadDirty=moduleDirty.current;
  if(!permitModuleExit())return false;
  cancelNavigation();
  if(key===railModule&&!createSmart&&(key!=='report'||date===reportDate)){setMobileNav(false);return true}
  const commit=()=>{
   setRoute(destination);
   setSmartCreateRequested(createSmart);if(key==='report')setReportDate(date);if(key==='goals'||key==='report'||key==='workflow')setTokens([null]);setMobileNav(false);clearSelection();setReorder(null);
  };
  const loader=destination.loader?workspaceLoaders[destination.loader]:null;
  // A cold code import must not remove the current surface. Dirty views
  // retain the existing confirmed-exit semantics rather than wait twice.
  if(loader&&!loader.settled&&!hadDirty){
   const request=navigationEpoch.current;

   setPendingModule(destination.title);setMobileNav(false);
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
 const layoutMenu=allLoaded&&!trash&&<SharedViewMenu triggerLabel={studioTools?'视图':undefined} onBatchCapture={snapshot?.selectedList?openBatchCapture:undefined} onAddGroup={snapshot?.selectedList?()=>openSection():undefined} presets={listPresets} savePreset={saveLayoutPreset} applyPreset={(preset:ListPreset)=>updateLayout(preset.layout)} deletePreset={(name:string)=>persistPresets(listPresets.filter(p=>p.name!==name))} sort={listLayout.sort} group={listLayout.group} order={listLayout.order} compact={compact} fields={listLayout.fields} completed={snapshot?.selectedList?listLayout.completed:undefined} inheritCompleted={false} onSort={(sort:ListLayout['sort'])=>updateLayout({sort,order:sort==='priority'||sort==='created'?'desc':'asc'})} onGroup={(group:ListLayout['group'])=>updateLayout({group})} onOrder={(order:ListLayout['order'])=>updateLayout({order})} onFields={(fields:string[])=>updateLayout({fields})} onCompleted={(completed:string)=>updateLayout({completed:completed==='hide'?'hide':'show'})}/>;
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

 const filterTrigger=useRef<HTMLButtonElement>(null);
 const filterField=useRef<HTMLInputElement>(null);
 const focusFilter=useRef(false);
 useEffect(()=>{
   if(filterOpen&&focusFilter.current)filterField.current?.focus({preventScroll:true});
   focusFilter.current=false;
 },[filterOpen]);
 const canFilter=!trash&&query?.kind!=='smart';
 const activeFilter=!!(query?.kind==='search'||query?.kind==='browse'&&(query.text||query.priority!==null||query.tagId));
 // A keyboard completion can unmount its button or move it into a different
 // group. Return to a title, never to another destructive toggle or its undo.
 const completionFocus=useRef<{
  app:V3Application;query:typeof requestedQuery;tokens:typeof requestedTokens;
  origin:HTMLButtonElement;id:EntityId;index:number;
 }|null>(null);
 useEffect(()=>{
  const pending=completionFocus.current;
  if(!pending)return;
  if(pending.app!==app||pending.query!==requestedQuery||pending.tokens!==requestedTokens||readError||!activeTasks){
   completionFocus.current=null;return;
  }
  if(busy||reading)return;
  completionFocus.current=null;
  const active=document.activeElement;
  if((active&&active!==pending.origin&&active!==document.body&&active!==document.documentElement)||
   document.querySelector('[role="dialog"][data-state="open"],[role="menu"][data-state="open"]'))return;
  const rows=displayed.filter(r=>r.status==='pending');
  if(rows.some(r=>r.id===pending.id))return;
  const target=rows[Math.min(pending.index,rows.length-1)];
  if(target)focusRow(target.id);
  else captureInput.current?.focus();
 },[app,requestedQuery,requestedTokens,readError,activeTasks,busy,reading,displayed]);
 const selectPageTool=!trash&&activePage&&!checked.length&&<button type="button" className="icon-button v3-view-tool" aria-label="选择本页待办" title="选择本页待办" disabled={busy||reading||selectableIds().length===0} onClick={togglePage}><ListChecks size={17}/>{studioTools&&<span>选本页</span>}</button>;
 const offerSelection=studioTools&&!trash&&!!activePage&&(studioPicking||selectableIds().length>0);
 const menuItems=[
  ...(offerSelection?[{label:studioPicking?'退出选择':'选择任务',icon:ListChecks,disabled:busy||reading||!!readError,run:()=>studioPicking?exitPicking():setPicking(true)}]:[]),
  ...(snapshot?.selectedList?[
   ...(!allLoaded?[{label:'批量创建',run:openBatchCapture},{label:'新建分组',run:()=>openSection()}]:[]),
   {label:'清单排序',run:loadOrder,disabled:busy||reading},
   {label:'编辑清单状态',run:()=>setStatusOpenSignal(v=>v+1),disabled:busy||reading||!!readError}
  ]:[]),
 ];
 const bulkPriorityControls=<><SharedSelect aria-label="批量优先级" value={String(batchPriority)} disabled={busy||reading} onValueChange={v=>setBatchPriority(priorityFromInput(v))}>{['无优先级','低优先级','中优先级','高优先级'].map((n,i)=><Option key={i} value={String(i)}>{n}</Option>)}</SharedSelect><Button disabled={busy||reading||checked.length>50} onClick={applyBulkPriority}>应用批量优先级</Button></>;
 const headingActions=<>
   {!studioTools&&selectPageTool}
   {canFilter&&<button type="button" ref={filterTrigger} className={'v3-view-tool '+(studioTools?'v3-filter-trigger':'icon-button')}
     aria-label="筛选任务" title="筛选任务" aria-expanded={filterOpen} aria-controls={filterOpen?'v3-task-filters':undefined}
     data-active={filterOpen||activeFilter||undefined} disabled={reading||!!readError}
     onClick={()=>{focusFilter.current=!filterOpen;setFilterOpen(!filterOpen)}}>
     <Filter size={studioTools?16:17} aria-hidden="true"/>{studioTools&&<span>{activeFilter?'已筛选':'筛选'}</span>}
   </button>}
   {layoutMenu}
   {menuItems.length>0&&<Menu trigger={<button ref={studioTools?selectionTrigger:undefined} type="button" className="icon-button v3-view-tool" aria-label="清单管理" title="清单管理" aria-controls={studioPicking?'v3-selection-actions':undefined}><MoreHorizontal size={19}/>{studioTools&&<span>管理</span>}</button>} items={menuItems} open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined}/>}</>;

 const filterForm=canFilter&&filterOpen&&<form id="v3-task-filters" className="v3-filter-bar" aria-label="任务筛选" onSubmit={searchTasks}>
      <SearchField inputRef={filterField} onKeyDown={e=>{
        if(e.key!=='Escape'||e.nativeEvent.isComposing||e.keyCode===229)return;
        e.preventDefault();e.stopPropagation();
        setFilterOpen(false);
        filterTrigger.current?.focus({preventScroll:true});
      }} aria-label="搜索任务" maxLength={200} value={search} onValueChange={setSearch} placeholder={query?.kind==="search"?"标题、备注、标签或清单":"标题或备注"}/>{query?.kind!=='search'&&<SharedSelect aria-label="优先级筛选" value={priority===null?'':String(priority)} onValueChange={value=>setPriority(value===''?null:priorityFromInput(value))}><Option value="">所有优先级</Option>{['无优先级','低优先级','中优先级','高优先级'].map((n,i)=><Option key={i} value={String(i)}>{n}</Option>)}</SharedSelect>}<Button type="submit" disabled={busy||reading}>搜索</Button>{query?.kind==='browse'&&<Button type="button" disabled={busy||reading||!!readError||!!draftDirty.current||!!inlineId} onClick={openSaveSearch}>保存当前筛选为智能清单</Button>}{query?.kind==='browse'&&query.tagId&&<small>已按标签筛选</small>}{filtered&&<Button type="button" disabled={busy} onClick={()=>{setSearch('');setPriority(null);choose(query?.kind==='browse'&&query.listId?{kind:'list',listId:query.listId}:browseQuery(query?.kind==='browse'?query.view:'all'))}}>清除筛选</Button>}</form>;
 const captureBar=captureList&&!trash&&query?.kind!=='smart'&&!(query?.kind==='browse'&&query.view==='completed')&&<><SharedCapture draft={title} onDraft={captureDraft} onSubmit={addTask} inputRef={captureInput} onKeyDown={captureKeyDown} onCompositionStart={()=>{compositionRef.current=true;setCaptureComposing(true)}} onCompositionEnd={()=>{compositionRef.current=false;setCaptureComposing(false)}} describedBy={preview?'v3-capture-preview':undefined} compact={compact} inputDisabled={busy||reading||!!readError||captureRetry} maxLength={1000} disabled={busy||reading||!!readError||!title.trim()||captureComposing||!captureRetry&&!!intent?.error} placeholder={snapshot?.selectedList?(studioTools?'添加任务':'添加任务，例如：阅读 明天 09:00 !2'):'添加任务到 '+captureList?.name+'…'} submitLabel={captureRetry?"重试创建":"创建任务"} menu={undefined}/>
    <CapturePreview preview={preview} literal={literal} id="v3-capture-preview" disabled={busy||reading||captureRetry} onToggle={()=>{setLiteralCapture(literal?null:title);captureInput.current?.focus({preventScroll:true})}}/>
    {captureRetry&&<p role="status">本次请求已保留，重试不会重复创建。<button type="button" className="text-link" disabled={busy} onClick={()=>{if(window.confirm('放弃本次请求？若此前已保存，放弃不会删除任务。')){captureRequest.current=null;setCaptureRetry(false);captureDraft('')}}}>放弃本次请求</button></p>}</>;
 const toolbarTitle=activeTasks?(trash?'回收站':heading):route.title;
 const {value:searchViewPayload}=searchView,{value:migrationViewPayload}=migrationView,{value:captureViewPayload}=captureView,{value:rowViewPayload}=rowView,{value:catalogViewPayload}=catalogView,{value:bulkViewPayload}=bulkView;
 return <WorkspaceFrame rootClass={'app v3-shell v3-workspace '+(compact?'compact-mobile ':'')+(currentDetail?'has-detail':'')} style={layout.style as React.CSSProperties} compact={compact} sidebarHidden={sidebarPrefs.hidden} detailVisible={!!currentDetail} mobileNav={mobileNav} closeNav={()=>setMobileNav(false)}
  navigation={compact?<MobileNav {...navArgs} quickAdd={onRailTool?()=>onRailTool('capture'):undefined}/>:<DesktopNav {...navArgs}/>}
  sidebarContent={<OriginalSidebar favorites={(snapshot?.lists??[]).filter(l=>sidebarPrefs.favorites.includes(l.id)&&!sidebarPrefs.archived.includes(l.id)&&l.id!==sourceSidebar.inboxId)} archivedIds={sidebarPrefs.archived} source={sourceSidebar} sidebarOrder={sidebarPrefs.order} setSidebarOrder={orderSection} hiddenDesktop={!compact&&sidebarPrefs.hidden} collapsed={sidebarPrefs.collapsed} setCollapsed={changeCollapsed} sidebar={mobileNav} setSidebar={setMobileNav} layout={layout} data={{lists:snapshot?.lists??[],folders,tags}} views={views.slice(0,3).map(([key,label])=>[key,label,viewIcons[key]])} history={[["trash","回收站",Trash2],["history","操作历史",History],["conflicts","冲突记录",AlertCircle]]} nav={nav} listRow={listRow} editEntity={(kind:'tag')=>openCatalog(kind,'create')}/>}
  workspace={<>
   <WorkspaceToolbar surface="v3" compact={compact} sidebarHidden={sidebarPrefs.hidden} toggleSidebar={()=>setSidebarPrefs(v=>({...v,hidden:!v.hidden}))} toggleMobileNav={()=>setMobileNav(v=>!v)} title={toolbarTitle} quiet={route.quiet} module={railModule} quickAdd={onRailTool?()=>onRailTool('capture'):undefined} detailVisible={!!currentDetail} detailClosing={detailClosing} toggleDetail={currentDetail?closeSelectedDetail:undefined} openSearch={showPalette} searchDisabled={busy} extras={<>{headerActions}<button type="button" className="icon-button" aria-label="同步" title="同步" disabled={busy} onClick={()=>void run(()=>app.sync(),()=>setNotice('同步请求已完成，检查待处理状态'))}><RefreshCw size={17}/></button></>}/>
   <div className={'task-content '+(railModule!=='tasks'?'module-content':'')} data-workspace-module={visualModule} data-task-canvas={studioTools&&activeTasks?'editorial':undefined} data-view-changing={viewChanging||undefined} ref={contentRef} onKeyDown={e=>{
    if(studioPicking&&!busy&&!e.defaultPrevented&&!e.nativeEvent.isComposing&&e.key==='Escape'&&(e.target as HTMLElement).closest('[data-picking], .v3-bulk-bar, [data-editorial-heading=true]')){
     e.preventDefault();e.stopPropagation();exitPicking();
    }
   }}>{hostTools}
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
    {activeTasks&&<>
    {studioTools?<TaskEditorialHeader title={trash?'回收站':heading} day={localDay()}
     query={query?.kind==='search'?query.text:''}
     countLabel={activePage?(allLoaded?'':'本页 ')+displayed.length+' 项':undefined}
     actions={headingActions} filters={filterForm}/>:<SharedHeading title={trash?'回收站':heading} today={localDay()} query={query?.kind==='search'?query.text:''} summary={(activePage?' · '+(allLoaded?'':'本页 ')+displayed.length+' 项':'')+(!studioTools&&activeFilter&&!filterOpen?' · 已筛选':'')} actions={headingActions}/>}
    {!studioTools&&filterForm}
    {!studioPicking&&(studioTools&&captureBar?<TaskEditorialCapture>{captureBar}</TaskEditorialCapture>:captureBar)}
    {snapshot&&query?.kind==='browse'&&query.view==='today'&&!filtered&&<NextActionPanel app={app} version={snapshot.viewVersion} day={query.day} zone={query.timeZone} disabled={busy||reading||!!readError||viewChanging||!!inlineId} onOpen={id=>open(id)} onRelease={task=>{if(draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}void run(()=>execute({type:'task.patch',id:task.id,baseRevision:task.revision,patch:{executionHold:null}}),()=>setNotice('已恢复执行'))}} undoTitle={scheduleUndo?.app===app?scheduleUndo.receipt.before.title:undefined} onUndo={undoSchedule} onSchedule={scheduleFromRow}/>}
    {sectionListId&&sectionError&&<p role="status">分组目录未完整读取：{sectionError}。跨分组拖拽暂不可用。</p>}
    {activePage&&!allLoaded&&<p className="v3-page-hint muted small">分页浏览 · 完整排序需加载全部任务</p>}
    {snapshot?.selectedSmart?.archived&&<p role="status">此智能清单已归档。</p>}

    {snapshot?.selectedList&&<TaskStatusSettings openSignal={statusOpenSignal} hideTrigger key={snapshot.selectedList.id} data={{lists:[snapshot.selectedList]}} update={undefined} disabled={busy||reading||!!readError} v3={{version:reading||readError?undefined:snapshot.viewVersion,save:(listId:string,config:StatusConfig,version:string)=>run(async()=>{if(draftDirty.current)throw Error('请先保存或放弃详情草稿');const command=await app.statusMigration(listId as EntityId,config,version as Cursor);if(command.members.length&&!window.confirm('将 '+command.members.length+' 项任务回退到基础阶段？任务本身不会删除。'))throw Error('已取消状态迁移');await app.executeFromView(command,version as Cursor)})}}/>}
    {reorder&&<section className="v3-form" aria-label="清单排序"><h3>完整清单排序</h3><DndContext sensors={reorderSensors} collisionDetection={closestCenter} onDragEnd={({active,over})=>{if(!over||busy||draftDirty.current)return;setOrderRows(rows=>{const from=rows.findIndex(r=>r.id===active.id),to=rows.findIndex(r=>r.id===over.id);return from<0||to<0||from===to?rows:arrayMove(rows,from,to)})}}><SortableContext items={orderRows.map(r=>r.id)} strategy={verticalListSortingStrategy}>{orderRows.map((r,i)=><OrderRow key={r.id} row={r} index={i} count={orderRows.length} disabled={busy} move={changeOrder}/>)}</SortableContext></DndContext><div className="v3-actions"><Button variant="primary" disabled={busy||orderRows.length===0} onClick={submitOrder}>保存排序</Button><Button disabled={busy} onClick={()=>setReorder(null)}>取消排序</Button></div></section>}
    {!trash&&activePage&&(studioPicking||checked.length>0)&&<div id={studioPicking?"v3-selection-actions":undefined} role={studioPicking?"group":undefined} aria-label={studioPicking?"任务选择":undefined} className="bulk-bar v3-bulk-bar" data-pick-mode={studioPicking||undefined} data-has-selection={checked.length>0||undefined}><button type="button" className="text-link" disabled={busy||reading||selectableIds().length===0} onClick={togglePage}>{selectableIds().length>0&&selectableIds().every(id=>checked.includes(id))?'取消选择本页':'选择本页待办'}</button>{studioPicking&&<button type="button" className="text-link" disabled={busy} onClick={exitPicking}>退出选择</button>}{studioPicking&&checked.length===0&&<span role="status">未选择任务</span>}{checked.length>0&&<>{!studioPicking&&<button type="button" className="text-link" disabled={busy} onClick={()=>clearSelection()}>清除选择</button>}<span role="status">已选 {checked.length} 项{checked.length>pageSelected?'（其他页或折叠分组 '+ (checked.length-pageSelected)+' 项）':''}</span><Button compact disabled={busy||reading} onClick={bulk}>批量完成（{checked.length}）</Button>{studioPicking&&compact?<details className="v3-bulk-priority"><summary>改优先级</summary><div>{bulkPriorityControls}</div></details>:bulkPriorityControls}<Button disabled={busy||reading||!!readError||checked.length>50} onClick={openBulkProperties}>批量属性编辑</Button></>}</div>}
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
     return <SharedTaskRow key={t.id} task={presentation.task} lists={snapshot?.rowLists??[]} tags={actionTags} selected={selected===t.id} checked={checked.includes(t.id)} picking={studioPicking} studioSelection={studioTools}
      toggle={(range:boolean)=>toggleRow(t,range)} select={()=>open(t.id)} chooseRow={(e:RowSelectionEvent)=>chooseRow(t,e)} onHold={selectable?()=>{if(updateSelection([...checked,t.id])){
       selectionAnchor.current=t.id;
       if(studioTools){selectionReturnRow.current=t.id;requestAnimationFrame(()=>{
        const rows=contentRef.current?.querySelectorAll<HTMLElement>('.task-row[data-row-id]')??[];
        [...rows].find(row=>row.dataset.rowId===t.id)?.querySelector<HTMLButtonElement>('.multi-toggle')?.focus({preventScroll:true});
       })}
      }}:undefined}
      move={t.status==='pending'?()=>openRowDialog(t,'move'):undefined}
      duplicate={t.status==='pending'&&snapshot?()=>{if(draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}const id=newEntityId();void run(()=>duplicateTaskFromView(app,t,snapshot.viewVersion,id,newEntityId),()=>{setTokens([null]);open(id,true);setNotice('已复制任务内容，不复制重复规则、提醒、依赖或附件')})}:undefined}
      saveTemplate={t.status==='pending'&&snapshot?()=>{if(draftDirty.current||inlineId){setError('请先保存或放弃任务草稿');return}void run(()=>saveTaskTemplate(app,t,snapshot.viewVersion,newEntityId()),()=>setNotice('模板已保存到本机'))}:undefined}
      finish={event=>updateRow(t,{type:'task.complete',id:t.id,baseRevision:t.revision},
       event?.detail===0&&event.currentTarget===document.activeElement&&event.currentTarget.classList.contains('task-check')?event.currentTarget:undefined)} reopen={()=>updateRow(t,{type:'task.reopen',id:t.id,baseRevision:t.revision})}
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
    {<Modal open={historyOpen} onClose={()=>setHistoryOpen(false)} title="操作历史" description="仅支持仍未变化的已确认任务编辑；撤销会生成新的待同步操作，不是全局撤销重做。" onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}><section className="v3-form" aria-label="操作历史" aria-busy={historyLoading||busy}>{historyFeedback&&<p role={historyFeedback.kind}>{historyFeedback.text}</p>}{historyReadError&&<p role="alert">历史读取失败：{historyReadError}<button type="button" className="text-link" onClick={()=>refresh(v=>v+1)}>重新读取历史</button></p>}{historyLoading&&<small role="status">正在读取历史…</small>}{history.map(h=><div className="v3-history-row" key={h.sequence}><span>{h.operation.command.type} · {h.outcome==='confirmed'?'已确认':'冲突'}</span><small>{h.at}</small>{h.outcome==='confirmed'&&h.beforeEdit&&<Button compact disabled={busy||reading||!!readError||historyLoading||!!historyReadError} onClick={()=>undoHistory(h.sequence)}><Undo2 size={14}/>撤销编辑</Button>}</div>)}<div className="v3-actions"><Button disabled={busy||historyLoading||historyAfter===undefined} onClick={()=>{setHistoryFeedback(null);setHistoryAfter(undefined)}}>首页</Button><Button disabled={busy||historyLoading||!!historyReadError||history.length<50} onClick={()=>{setHistoryFeedback(null);setHistoryAfter(history.at(-1)?.sequence)}}>下一页历史</Button></div></section></Modal>}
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
  {currentDetail&&<WorkspaceLoadBoundary key={currentDetail.task.id} title="任务详情" onBack={()=>finishDetailClose(true)} fallback={<DetailSurface compact={compact} closing={detailClosing} onClose={()=>finishDetailClose(true)} onMotionTouch={detailMotion.interruptTouch} resizeHandle={<PanelHandle kind="detail" value={layout.size.detail} onChange={(v:number)=>layout.change("detail",v)}/>} className="v3-inspector"><WorkspaceState kind="error" title="任务详情暂不可用" hint="可关闭详情继续使用任务列表。请先保存其他编辑，再刷新页面重新加载。"/></DetailSurface>}><Suspense fallback={<DetailSurface compact={compact} closing={detailClosing} onClose={()=>finishDetailClose(true)} onMotionTouch={detailMotion.interruptTouch} resizeHandle={<PanelHandle kind="detail" value={layout.size.detail} onChange={(v:number)=>layout.change("detail",v)}/>} className="v3-inspector"><LoadingTaskDetail task={currentDetail.task}/></DetailSurface>}><TaskEditor app={app} detail={currentDetail} closing={detailClosing} onOpen={open} compact={compact} preferences={preferences} attachments={attachments} resizeHandle={<PanelHandle kind="detail" value={layout.size.detail} onChange={(v:number)=>layout.change("detail",v)}/>} onMotionTouch={detailMotion.interruptTouch} lists={snapshot?.lists??[]} busy={busy||reading||!!readError||detailUnavailable||detailPending} run={run} onTemplateSaved={()=>setNotice('模板已保存到本机')} onGroupCatalog={row=>{if(busy||reading||readError||draftDirty.current||inlineId||snapshot?.viewVersion!==currentDetail.viewVersion)return;if(row&&(row.kind!=='section'||row.listId!==currentDetail.task.listId))return;setCatalogDialog({kind:'section',mode:row?'rename':'create',row,listId:currentDetail.task.listId,version:currentDetail.viewVersion})}} onClose={()=>finishDetailClose(true)} closeRequest={closeRequest} leaveRequest={leaveRequest} onChecklistPage={setChecklistAfter} onDirty={onDirty} onFilterTag={id=>{setSearch('');setPriority(null);choose({...browseQuery('all'),tagId:id})}}/></Suspense></WorkspaceLoadBoundary>}
 </WorkspaceFrame>;
}
