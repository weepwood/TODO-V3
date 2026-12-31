import {SharedDateControl as SharedDate} from '../../../components/TypedControls.ts';
import {AGENDA_DRAG_TYPE,useAgendaPlacement} from './useAgendaPlacement.ts';
import {readPlannerPreferences,plannerVisibleHours,writePlannerPreferences} from '../../../core/planner-preferences.js';
import {PlannerHoursDialog} from './PlannerPreferences.tsx';
import type {PlannerPreferences} from './PlannerPreferences.tsx';
import {PlannerPage,PlannerPanes} from '../../workspaces/PlannerSurface.jsx';
import {PlanningAgenda} from './PlanningAgenda.tsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {TodayOverview} from './TaskEditorialHeader.tsx';
import {useSidebarCounts} from './sidebar-counts.ts';
import {TaskCompletionButton} from '../TaskRowParts.jsx';
import {usePlanningCheck} from './usePlanningCheck.ts';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {PlannedHabits} from './PlannedHabits.tsx';
import {CalendarWorkspace} from './CalendarWorkspace.tsx';
import {BoardEmpty} from './WorkspaceState.tsx';
import {BoardWorkspace} from './BoardWorkspace.tsx';
import {SmartPlanningDialog} from './SmartPlanningDialog.tsx';
import WeeklyPlanner from '../../../components/WeeklyPlanner.jsx';
import type {WeeklyQuery,Move} from '../../../core/v3/weekly-planning.ts';
import type {UiPreferences} from './ui-preferences.ts';
import TimeBlocks from '../../../time-blocks.jsx';
import {blockProjection,blockCommand} from '../../../core/v3/plan-blocks.ts';
import type {GestureSnapshot} from '../../../core/v3/plan-blocks.ts';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Plus} from 'lucide-react';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import type {ComponentType} from 'react';
import {canonical} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {PlanningToken} from '../../../services/v3/repository.ts';
import type {PlanningMode,PlanningQuery} from '../../../core/v3/planning.ts';
import {planningDays,shiftDay} from '../../../core/v3/planning.ts';
import {planningDay} from './planning-day.ts';
import type {CalendarRow,Cursor,EntityId,ListRow,TaskRow} from '../../../core/v3/contracts.ts';
import {newEntityId,temporalLabel} from './task-intents.ts';
import {browseQuery} from './browse-query.ts';
import type {Run} from './TaskOrganization.tsx';

import {useDialogPresence} from '../../../design-system/useDialogPresence.js';
import {useRetainedDialog,type DialogPresentation} from './useRetainedDialog.ts';
import {planningNames} from './workspace-metadata.ts';
const OriginalPlanner=PlannerPage as unknown as ComponentType<{source:Record<string,unknown>}>;
const SharedPanes=PlannerPanes as unknown as ComponentType<Record<string,unknown>>;
type Sidebar={day:string;zone:string;count:ReturnType<typeof useSidebarCounts>};

// The day page includes deadlines and multiple segments but misses earlier
// pending tasks. Use the same bounded population as Today, independent of paging.
function DayOverview({app,version,query,sidebar}:{app:V3Application;version:Cursor;query:PlanningQuery;sidebar?:Sidebar}){
 const {day,timeZone,listId}=query;
 const shared=!listId&&sidebar?.day===day&&sidebar.zone===timeZone;
 const scoped=useSidebarCounts(app,shared?undefined:version,timeZone,day,listId);
 const count=shared?sidebar.count:scoped;
 return count?<TodayOverview count={count} label="每日规划概览"/>:null;
}

const FIRST_BATCH:(PlanningToken|null)[]=[null];
type Page=Extract<Awaited<ReturnType<V3Application['planningPage']>>,{status:'ok'}>;
type EventDraft={title:string;start:string;end:string};
function CreateEventDialog({day,busy,disabled,save,onClose,open,onExited,onPresented}:DialogPresentation&{day:string;busy:boolean;disabled:boolean;save:(draft:EventDraft)=>void;onClose:()=>void}){
 const [title,setTitle]=useState(''),[start,setStart]=useState(day),[end,setEnd]=useState(()=>shiftDay(day,1));
 const blocked=!open||disabled,valid=!!title.trim()&&!!start&&end>start;
 const close=()=>{if(open&&!busy&&(!title.trim()&&start===day&&end===shiftDay(day,1)||window.confirm('放弃尚未保存的事件？')))onClose()};
 return <SharedDialog open={open} onExited={onExited} onPresented={onPresented} title="新建全天事件" className="v3-calendar-event-dialog form-layout-dialog" onClose={close}>
  <form className="v3-form" onSubmit={e=>{e.preventDefault();if(!blocked&&valid)save({title:title.trim(),start,end})}}>
   <div className="dialog-body"><label>标题<input aria-label="规划事件标题" value={title} onChange={e=>setTitle(e.target.value)} maxLength={1000} autoFocus disabled={!open||busy}/></label>
   <label>开始<input type="date" aria-label="规划事件开始" value={start} onChange={e=>setStart(e.target.value)} disabled={!open||busy}/></label>
   <label>结束（不含当天）<input type="date" aria-label="规划事件结束" value={end} onChange={e=>setEnd(e.target.value)} disabled={!open||busy}/></label>
   </div><div className="dialog-actions"><button type="button" className="secondary" disabled={!open||busy} onClick={close}>取消</button><button className="primary" disabled={blocked||!valid}>创建规划事件</button></div>
  </form>
 </SharedDialog>;
}
function EditEventDialog({row,busy,disabled,stale,save,onClose,open,onExited,onPresented}:DialogPresentation&{row:CalendarRow;busy:boolean;disabled:boolean;stale:boolean;save:(title:string)=>void;onClose:()=>void}){
 const [title,setTitle]=useState(row.title);
 const blocked=!open||disabled||stale,valid=!!title.trim()&&title.trim()!==row.title;
 const close=()=>{if(open&&!busy&&(title===row.title||window.confirm('放弃尚未保存的事件编辑？')))onClose()};
 return <SharedDialog open={open} onExited={onExited} onPresented={onPresented} title="编辑日历事件" className="v3-calendar-event-dialog form-layout-dialog" onClose={close}>
  <form className="v3-form" onSubmit={e=>{e.preventDefault();if(!blocked&&valid)save(title.trim())}}>
   <div className="dialog-body"><label>事件标题<input aria-label="编辑事件标题" value={title} onChange={e=>setTitle(e.target.value)} maxLength={1000} disabled={!open||busy}/></label>
   <small>{temporalLabel(row.start)} → {temporalLabel(row.end)}</small>
   {open&&stale&&<p role="alert">事件已变化，请取消并重新选择；原草稿未覆盖。</p>}
   </div><div className="dialog-actions"><button type="button" className="secondary" disabled={!open||busy} onClick={()=>{if(open&&!busy)onClose()}}>取消</button><button type="submit" className="primary" disabled={blocked||!valid}>保存事件标题</button></div>
  </form>
 </SharedDialog>;
}
export function PlanningWorkspace({app,onBrowse,mode,version,lists,busy,run,onOpen,onDirty,preferences,sidebar}:{onBrowse:(id:EntityId|null)=>void;sidebar?:Sidebar;app:V3Application;mode:Exclude<PlanningMode,'timeline'>;version:Cursor;lists:ListRow[];busy:boolean;run:Run;onOpen:(id:EntityId)=>void;onDirty:(dirty:boolean)=>void;preferences:UiPreferences}){
 const compact=useCompactLayout(),[pane,setPane]=useState('timeline'),[plannerPrefs,setPlannerPrefs]=useState(()=>readPlannerPreferences(preferences)),[prefError,setPrefError]=useState(''),[hoursOpen,setHoursOpen]=useState(false);
 const {hourHeight,visual,allHours}=plannerPrefs;
 const hoursPresence=useDialogPresence(hoursOpen,{requireMount:true});
 const changePrefs=(patch:Partial<PlannerPreferences>)=>{try{setPlannerPrefs(writePlannerPreferences(preferences,{...plannerPrefs,...patch}));setPrefError('')}catch(e){setPrefError(String(e))}};

 const gridRef=useRef<HTMLDivElement|null>(null);
 const [anchor,setAnchor]=useState(()=>browseQuery().day),[listId,setListId]=useState<EntityId|null>(null);
 const [timeZone,setZone]=useState(()=>browseQuery().timeZone);
 const [tokens,setTokens]=useState<(PlanningToken|null)[]>(FIRST_BATCH),[published,setPublished]=useState<{app:V3Application;query:PlanningQuery;tokens:(PlanningToken|null)[];data:Page;key:string}|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,retryRead]=useState(0);
 const epoch=useRef(0);
 const data=published?.app===app?published.data:null;
 const [editEvent,setEditEvent]=useState<CalendarRow|null>(null),[createEvent,setCreateEvent]=useState<{day:string}|null>(null);
 const createView=useRetainedDialog(createEvent),editView=useRetainedDialog(editEvent);
 const [weekly,setWeekly]=useState(false),[smartPlan,setSmartPlan]=useState(false),[habitDirty,setHabitDirty]=useState(false);
 const weeklyPresence=useDialogPresence(weekly,{requireMount:true}),smartPresence=useDialogPresence(smartPlan,{requireMount:true});
 const weeklyLoad=useMemo(()=>(q:WeeklyQuery,v:string,now:number,signal:AbortSignal)=>app.weeklyPlanning(q,v as Cursor,now,signal),[app]);
 const dirty=habitDirty||weekly||smartPlan||hoursOpen||!!editEvent||!!createEvent;
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty]);
 const query=useMemo<PlanningQuery>(()=>({mode,day:anchor,timeZone,listId}),[mode,anchor,timeZone,listId]);
 const shown=published?.app===app?published.query:query,shownTokens=published?.app===app?published.tokens:FIRST_BATCH;
 const days=useMemo(()=>planningDays(shown),[shown]);
 const dayView=useMemo(()=>data&&mode==='day'?planningDay(data.tasks,data.events,shown.day,shown.timeZone):null,[data,mode,shown.day,shown.timeZone]);
 const requestKey=canonical([query,tokens,version,retry]),pending=loading||published?.app!==app||published.key!==requestKey;
 const changing=!!data&&canonical([query,tokens])!==canonical([shown,shownTokens]);
 useEffect(()=>{
  const update=()=>{const zone=browseQuery().timeZone;if(zone!==timeZone){epoch.current++;setLoading(true);setError('');setZone(zone);setTokens(FIRST_BATCH)}};
  window.addEventListener('focus',update);return()=>window.removeEventListener('focus',update)
 },[timeZone]);
 useEffect(()=>{
  let active=true;const controller=new AbortController(),generation=epoch.current;setLoading(true);setError('');
  const current=()=>active&&generation===epoch.current;
  const request=['board','matrix','month','week'].includes(mode)&&tokens.length===1?app.boardWindow(query,version,controller.signal):app.planningPage(query,tokens.at(-1)??null,controller.signal);
  request.then(p=>{
   if(!current())return;
   if(p.status==='restart'||p.viewVersion!==version){
    if(p.status==='restart'&&tokens.length>1)setTokens(FIRST_BATCH);
    else setError('规划已更新，请重新读取');
    return;
   }
   setPublished({app,query,tokens,data:p,key:requestKey})
  }).catch(e=>{if(current())setError(String(e))}).finally(()=>{if(current())setLoading(false)});
  return()=>{active=false;controller.abort()}
 },[app,requestKey]);
 const locked=busy||pending||!!error||data?.viewVersion!==version;
 const placement=useAgendaPlacement({app,version,zone:shown.timeZone,busy:locked||dirty||!visual||mode!=='day',run});
 const permitEvent=()=>!editEvent||window.confirm('放弃尚未保存的事件编辑？');
 const jump=(next:string)=>{
  if(habitDirty||busy)return '请先完成当前操作';
  if(!next)return '请选择有效日期';
  if(next===anchor&&!error)return;
  if(dirty&&!window.confirm('放弃尚未保存的规划编辑？'))return '已取消切换日期';
  try{planningDays({...query,day:next});epoch.current++;setLoading(true);setError('');setEditEvent(null);setCreateEvent(null);setAnchor(next);setTokens(FIRST_BATCH);if(next===anchor)retryRead(v=>v+1)}catch(e){return String(e)}
 };
 const changeList=(next:EntityId|null)=>{
  if(busy||habitDirty||next===listId||dirty&&!window.confirm('放弃尚未保存的规划编辑？'))return;
  epoch.current++;setLoading(true);setError('');setEditEvent(null);setCreateEvent(null);setListId(next);setTokens(FIRST_BATCH);
 };
 const adjacent=(n:number)=>{
  const [y,m]=anchor.split('-').map(Number);
  const next=mode==='month'?new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,10):shiftDay(anchor,n*(mode==='week'?7:1));
  try{planningDays({...query,day:next});return next}catch{return null}
 };
 const previousDay=adjacent(-1),nextDay=adjacent(1);
 const check=usePlanningCheck(app,version,locked||dirty,run);
 const taskButton=(t:TaskRow,extra:string,key=extra)=><div className="v3-plan-row" key={t.id+key}>
  <TaskCompletionButton {...check(t)}/>
  <button className="v3-plan-task" type="button" disabled={locked} onClick={()=>onOpen(t.id)}>
   <span>{t.title}</span><small>{extra}</small>
  </button>
 </div>;
 const eventButton=(r:CalendarRow)=><button className="v3-plan-event" type="button" key={r.id} disabled={locked} onClick={()=>{if(permitEvent())setEditEvent(r)}}>{r.title}</button>;
 const staleEvent=editEvent!==null&&(!data?.events.some(r=>r.id===editEvent.id&&r.revision===editEvent.revision)||data.viewVersion!==version);
 const blocks=useMemo(()=>data&&mode==='day'?blockProjection(data.tasks,shown.day,shown.timeZone):null,[data,mode,shown.day,shown.timeZone]);
 const range=plannerVisibleHours(plannerPrefs,blocks?.segments??[]);
 const first=days[0],last=days.at(-1)!;
 const heading=<header className="v3-planning-heading"><div><h1>{planningNames[mode]}</h1>{mode!=='board'&&<small>{mode==='month'?shown.day.slice(0,7).replace('-',' 年 ')+' 月':mode==='week'?first+' 至 '+last:shown.day}</small>}</div>
   {!['board','matrix'].includes(mode)&&<button type="button" className="primary" disabled={locked||dirty} onClick={()=>setCreateEvent({day:shown.day})}><Plus size={16}/>新建事件</button>}
  </header>;
 const toolbar=<div className="v3-planning-toolbar">
   {mode!=='board'&&<div className="v3-planning-date-nav"><button type="button" className="icon-button" disabled={habitDirty||busy||!previousDay} onClick={()=>{if(previousDay)jump(previousDay)}} aria-label="上一时间范围"><ChevronLeft size={18}/></button><SharedDate label="规划日期" disabled={habitDirty||busy} value={anchor} onChange={jump}/><button type="button" className="icon-button" disabled={habitDirty||busy||!nextDay} onClick={()=>{if(nextDay)jump(nextDay)}} aria-label="下一时间范围"><ChevronRight size={18}/></button><button type="button" className="secondary compact" disabled={habitDirty||busy} onClick={()=>jump(browseQuery().day)}>回到今天</button></div>}
   <V3Select aria-label="规划清单" value={listId??''} disabled={busy||habitDirty} onValueChange={value=>changeList((value||null) as EntityId|null)}><V3Option value="">所有清单</V3Option>{listId&&!lists.some(l=>l.id===listId)&&<V3Option value={listId}>当前清单</V3Option>}{lists.map(l=><V3Option value={l.id} key={l.id}>{l.name}</V3Option>)}</V3Select>
   {['day','week'].includes(mode)&&<div className="v3-planning-tools"><button className="secondary compact" disabled={locked||dirty} onClick={()=>setWeekly(true)}>工作周与多日重排</button><button className="secondary compact" disabled={locked||dirty} onClick={()=>setSmartPlan(true)}>智能时间安排</button></div>}
   {data&&<div className="v3-planning-state" role="status">{error?'读取失败':changing&&pending?'正在切换 · 显示上次结果':pending?'正在更新':mode==='board'||mode==='matrix'?'':shown.timeZone+(mode==='day'?' · 待办统计至所选日，逾期按今天计算':' · 清单筛选仅影响任务')}</div>}
  </div>;
 const notice=<>
  {prefError&&<p role="alert" className="task-warning">规划偏好保存失败：{prefError}</p>}

  {smartPresence.present&&<SmartPlanningDialog key={smartPresence.session} open={smartPlan} onExited={smartPresence.onExited} onPresented={smartPresence.onPresented} app={app} preferences={preferences} date={anchor} zone={timeZone} listId={listId} version={version} busy={busy||loading} run={run} onClose={()=>setSmartPlan(false)}/>}
  {weeklyPresence.present&&<WeeklyPlanner key={weeklyPresence.session} open={weekly} onExited={weeklyPresence.onExited} onPresented={weeklyPresence.onPresented} storage={preferences} data={undefined} date={anchor} update={undefined} onClose={()=>setWeekly(false)} v3={{version:busy?undefined:version,busy,zone:timeZone,load:weeklyLoad,apply:(q:WeeklyQuery,moves:Move[],v:string)=>run(()=>app.executeWeeklyReflow(q,moves,v as Cursor))}}/>}
  {error&&<p role="alert" className="v3-planning-read-error">{error}{data?' · 保留上次读取结果，暂不可编辑':''}<button className="secondary compact" onClick={()=>{epoch.current++;setError('');setLoading(true);setTokens(FIRST_BATCH);retryRead(v=>v+1)}}>重新读取</button></p>}
  {!data&&!error&&<p role="status">正在读取规划…</p>}
 </>;
 const habits=mode==='day'&&data&&<PlannedHabits key={shown.day} app={app} day={shown.day} version={data.viewVersion} busy={locked} run={run} onDirty={setHabitDirty}/>;
 const timeline=blocks&&data&&dayView&&<section aria-label="每日时间块">
    {blocks.omitted>0&&<p role="status">有 {blocks.omitted} 个时间块无法在时间轴上显示，请在任务详情中查看。</p>}
    <div className="workspace-actions v3-timeline-tools"><button type="button" className="secondary compact" aria-pressed={visual} onClick={()=>changePrefs({visual:!visual})}>{visual?"列表模式":"时间块模式"}</button><button type="button" className="secondary compact" aria-pressed={allHours} onClick={()=>changePrefs({allHours:!allHours})}>{allHours?"仅工作时段":"显示全天"}</button><button type="button" className="secondary compact" disabled={busy||dirty} onClick={()=>setHoursOpen(true)}>工作时段</button><V3Select aria-label="时间轴密度" value={String(hourHeight)} onValueChange={v=>changePrefs({hourHeight:Number(v)})}><V3Option value="56">紧凑</V3Option><V3Option value="80">标准</V3Option><V3Option value="112">展开</V3Option></V3Select></div>
    {visual?<TimeBlocks hourHeight={hourHeight} segments={locked||dirty?blocks.segments.map(t=>({...t,planLocked:true})):blocks.segments} start={range.start} end={range.end} workStart={plannerPrefs.workStart} workEnd={plannerPrefs.workEnd} date={shown.day} tasks={blocks.tasks} busy={blocks.tasks} lists={lists} preferListColor conflicts={blocks.conflicts} patch={undefined} select={(id:string)=>{if(!locked)onOpen(id as EntityId)}} changeBlock={(expected:GestureSnapshot,fields:{date?:string;time?:string;planMinutes?:number})=>void run(async()=>{if(locked||dirty||!data)throw Error('view-changed');const row=dayView.byId.get(expected.id);if(!row)throw Error('任务已变化');const command=blockCommand(row,expected,fields,data.viewVersion);if(command)await app.executeFromView(command,data.viewVersion)})} snapshotFence={(id:string)=>data.viewVersion+':'+(dayView.byId.get(id)?.revision??'missing')} capacityPreview={false} externalDrop={(transfer:DataTransfer,date:string,time:string)=>{if(!transfer.types.includes(AGENDA_DRAG_TYPE))return false;placement.drop(transfer.getData(AGENDA_DRAG_TYPE),date,time);return true}} today={browseQuery().day} onDateChange={undefined}/>:<div className="v3-timeline-list">{[...blocks.segments].sort((a,b)=>a.time.localeCompare(b.time)).map(t=><div key={t.id} className="record-row"><small>{t.time}–{t.endTime}</small><button type="button" className="text-link" disabled={locked} onClick={()=>onOpen((t.ownerId||t.id) as EntityId)}>{dayView.byId.get(t.ownerId||t.id)?.title??t.id}</button></div>)}{!blocks.segments.length&&<small className="muted">暂无时间块。</small>}</div>}
   </section>;
 const surface=data&&(mode==='board'||mode==='matrix'?<BoardWorkspace app={app}
  renderEmpty={id=><BoardEmpty disabled={locked} scoped={!!id} open={()=>onBrowse(id)}/>} rows={data.tasks} owners={data.boardLists} tags={data.boardTags} lists={lists} listId={shown.listId} version={data.viewVersion} busy={locked} partial={shownTokens.length>1||!!data.next} run={run} onOpen={onOpen} preferences={preferences} mode={mode} today={shown.day} zone={shown.timeZone}/>:mode==='month'||mode==='week'?<CalendarWorkspace app={app} key={mode} mode={mode} owners={data.boardLists} anchor={shown.day} zone={shown.timeZone} version={data.viewVersion} rows={data.tasks} events={data.events} busy={locked||dirty} partial={shownTokens.length>1||!!data.next} run={run} onOpen={onOpen} onEvent={row=>{if(permitEvent())setEditEvent(row)}} onDay={d=>{if(!locked)jump(d)}} preferences={preferences} lists={lists} listId={shown.listId}/>:dayView&&<div className="v3-calendar-grid single" role="group" aria-label="当日任务与事件">
    <section className="v3-day" aria-label={shown.day}><strong>{shown.day}</strong>
     {dayView.markers.map(({row,label,key})=>taskButton(row,label,key))}
     {dayView.events.map(eventButton)}
    </section>
   </div>);
 const footer=data&&<>
   {(shownTokens.length>1||data.next)&&<div className="v3-actions v3-planning-pagination"><button className="secondary" disabled={locked||dirty||shownTokens.length===1} onClick={()=>{epoch.current++;setLoading(true);setTokens(t=>t.slice(0,-1))}}>上一页规划</button><small>第 {shownTokens.length} 页 · {data.tasks.length} 个任务{mode!=='board'&&mode!=='matrix'&&'、'+data.events.length+' 个事件'}</small><button className="secondary" disabled={locked||dirty||!data.next} onClick={()=>{epoch.current++;setLoading(true);setTokens(t=>[...t,data.next!])}}>下一页规划</button></div>}
   {data.next&&<p className="muted small">可继续翻页查找其他安排。</p>}
 </>;
 const dialogs=data&&<>
   {hoursPresence.present&&<PlannerHoursDialog key={hoursPresence.session} open={hoursOpen} onExited={hoursPresence.onExited} onPresented={hoursPresence.onPresented} storage={preferences} value={plannerPrefs} day={shown.day} onSave={v=>{setPlannerPrefs(v);setPrefError('')}} onClose={()=>setHoursOpen(false)}/>}

   {createView.value&&<CreateEventDialog key={createView.session} day={createView.value.day} open={createView.open} onExited={createView.onExited} onPresented={createView.onPresented} busy={busy} disabled={locked} onClose={()=>setCreateEvent(null)} save={draft=>void run(()=>app.executeFromView({type:'calendar.create',id:newEntityId(),title:draft.title,start:{kind:'date',date:draft.start},end:{kind:'date',date:draft.end}},data.viewVersion),()=>setCreateEvent(null))}/>}
   {editView.value&&<EditEventDialog key={editView.session} row={editView.value} open={editView.open} onExited={editView.onExited} onPresented={editView.onPresented} busy={busy} disabled={locked} stale={staleEvent} onClose={()=>setEditEvent(null)} save={title=>{const row=editEvent;if(row)void run(()=>app.executeFromView({type:'calendar.edit',id:row.id,baseRevision:row.revision,title,start:row.start,end:row.end,archived:row.archived},data.viewVersion),()=>setEditEvent(null))}}/>}
 </>;
 if(mode==='day'){
  const overview=data&&!pending&&!error&&data.viewVersion===version&&<DayOverview app={app} version={version} query={shown} sidebar={sidebar}/>;
  const panes=data&&<SharedPanes compactLayout={compact} pane={pane} onPane={(v:string)=>{setPane(v);requestAnimationFrame(()=>gridRef.current?.scrollIntoView({block:'start',behavior:'instant'}))}} timelineCount={blocks?.segments.length} gridRef={gridRef} timeline={<>{timeline}{surface}</>} backlog={<PlanningAgenda app={app} day={shown.day} zone={shown.timeZone} listId={shown.listId} lists={lists} version={data.viewVersion} busy={locked||dirty} run={run} onOpen={onOpen} placement={visual&&!compact?placement:undefined}/>}/>;
  return <OriginalPlanner source={{label:planningNames[mode],heading,toolbar,notice,overview,habits,panes,footer,dialogs}}/>;
 }
 return <section className="v3-planning" aria-label={planningNames[mode]}>{heading}{toolbar}{notice}{surface}{footer}{dialogs}</section>;
}
