import {BoardWorkspace} from './BoardWorkspace.tsx';
import {SmartPlanningDialog} from './SmartPlanningDialog.tsx';
import WeeklyPlanner from '../../../components/WeeklyPlanner.jsx';
import type {WeeklyQuery,Move} from '../../../core/v3/weekly-planning.ts';
import type {UiPreferences} from './ui-preferences.ts';
import TimeBlocks from '../../../time-blocks.jsx';
import {blockProjection,blockCommand} from '../../../core/v3/plan-blocks.ts';
import type {GestureSnapshot} from '../../../core/v3/plan-blocks.ts';
import {useEffect,useMemo,useState} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {PlanningToken} from '../../../services/v3/repository.ts';
import type {PlanningMode,PlanningQuery} from '../../../core/v3/planning.ts';
import {calendarSpan,dayProjector,matrixGroup,planningDays,taskSpan,shiftDay,planSegments,blockSpan} from '../../../core/v3/planning.ts';
import type {CalendarRow,Cursor,EntityId,ListRow,TaskRow} from '../../../core/v3/contracts.ts';
import {newEntityId,temporalLabel} from './task-intents.ts';
import {browseQuery} from './TaskOrganization.tsx';
import type {Run} from './TaskOrganization.tsx';

export const planningNames={month:'月历',week:'周历',day:'每日规划',timeline:'项目时间线',board:'看板',matrix:'四象限'} as const;
type Page=Extract<Awaited<ReturnType<V3Application['planningPage']>>,{status:'ok'}>;
function EventEditor({row,disabled,save,cancel}:{row:CalendarRow;disabled:boolean;save:(title:string)=>void;cancel:()=>void}){
 const [title,setTitle]=useState(row.title);
 return <form className="v3-form" onSubmit={e=>{e.preventDefault();save(title.trim())}}>
  <label>事件标题<input aria-label="编辑事件标题" value={title} onChange={e=>setTitle(e.target.value)} maxLength={1000}/></label>
  <small>{temporalLabel(row.start)} → {temporalLabel(row.end)}</small>
  <div className="v3-actions"><button className="primary" disabled={disabled||!title.trim()||title.trim()===row.title}>保存事件标题</button><button type="button" className="secondary" onClick={cancel}>取消</button></div>
 </form>;
}
export function PlanningWorkspace({app,mode,version,lists,busy,run,onOpen,onDirty,preferences}:{app:V3Application;mode:PlanningMode;version:Cursor;lists:ListRow[];busy:boolean;run:Run;onOpen:(id:EntityId)=>void;onDirty:(dirty:boolean)=>void;preferences:UiPreferences}){
 const [anchor,setAnchor]=useState(()=>browseQuery().day),[listId,setListId]=useState<EntityId|null>(null);
 const [timeZone,setZone]=useState(()=>browseQuery().timeZone);
 const [tokens,setTokens]=useState<(PlanningToken|null)[]>([null]),[data,setPageResult]=useState<Page|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [editEvent,setEditEvent]=useState<CalendarRow|null>(null),[eventTitle,setEventTitle]=useState(''),[eventStart,setEventStart]=useState(anchor),[eventEnd,setEventEnd]=useState(()=>shiftDay(anchor,1));
 const [weekly,setWeekly]=useState(false),[smartPlan,setSmartPlan]=useState(false);
 const weeklyLoad=useMemo(()=>(q:WeeklyQuery,v:string,now:number,signal:AbortSignal)=>app.weeklyPlanning(q,v as Cursor,now,signal),[app]);
 const dirty=weekly||smartPlan||!!editEvent||!!eventTitle.trim()||eventStart!==anchor||eventEnd!==shiftDay(anchor,1);
 useEffect(()=>{onDirty(dirty);return()=>onDirty(false)},[dirty,onDirty]);
 const query=useMemo<PlanningQuery>(()=>({mode,day:anchor,timeZone,listId}),[mode,anchor,timeZone,listId]);
 const days=useMemo(()=>planningDays(query),[query]),day=useMemo(()=>dayProjector(timeZone),[timeZone]);
 useEffect(()=>{
  const update=()=>{const zone=browseQuery().timeZone;if(zone!==timeZone){setPageResult(null);setZone(zone);setTokens([null])}};
  window.addEventListener('focus',update);return()=>window.removeEventListener('focus',update)
 },[timeZone]);
 useEffect(()=>{
  let active=true;const controller=new AbortController();setLoading(true);setError('');
  const request=mode==='board'&&tokens.length===1?app.boardWindow(query,version,controller.signal):app.planningPage(query,tokens.at(-1)??null);
  request.then(p=>{
   if(!active)return;if(p.status==='restart'){setPageResult(null);if(mode!=='board'||tokens.length>1)setTokens([null]);return}setPageResult(p)
  }).catch(e=>{if(active){setPageResult(null);setError(String(e))}}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false;controller.abort()}
 },[app,query,tokens,version,mode]);
 const locked=busy||loading||!!error||data?.viewVersion!==version;
 const permitEvent=()=>!editEvent||window.confirm('放弃尚未保存的事件编辑？');
 const jump=(next:string)=>{if(!next||dirty&&!window.confirm('放弃尚未保存的规划编辑？'))return;try{planningDays({...query,day:next});setEditEvent(null);setEventTitle('');setPageResult(null);setAnchor(next);setTokens([null]);setEventStart(next);setEventEnd(shiftDay(next,1))}catch(e){setError(String(e))}};
 const move=(n:number)=>{
  if(mode==='month'){
   const [y,m]=anchor.split('-').map(Number),next=new Date(Date.UTC(y,m-1+n,1));jump(next.toISOString().slice(0,10));
  }else jump(shiftDay(anchor,n*(mode==='week'?7:mode==='timeline'?14:1)));
 };
 const taskButton=(t:TaskRow,extra='',key=extra)=><button className="v3-plan-task" type="button" key={t.id+key} disabled={locked} onClick={()=>onOpen(t.id)}><span className={'v3-plan-dot p'+t.priority}/><span>{t.status==='completed'?'✓ ':''}{t.title}{extra}</span></button>;
 const eventButton=(r:CalendarRow)=><button className="v3-plan-event" type="button" key={r.id} disabled={locked} onClick={()=>{if(permitEvent())setEditEvent(r)}}>{r.title}</button>;
 const action=(t:TaskRow)=>void run(()=>{if(!data)throw Error('view-changed');return app.executeFromView({type:t.status==='completed'?'task.reopen':'task.complete',id:t.id,baseRevision:t.revision},data.viewVersion)});
 const card=(t:TaskRow)=><div className="v3-plan-card" key={t.id}>{taskButton(t)}<small>{temporalLabel(t.start)} · 截止 {temporalLabel(t.deadline)}</small><button className="secondary" disabled={locked||t.occurrence?.mode==='completion'} onClick={()=>action(t)}>{t.status==='completed'?'取消完成':'完成'} {t.title}</button></div>;
 const staleEvent=editEvent!==null&&(!data?.events.some(r=>r.id===editEvent.id&&r.revision===editEvent.revision)||data.viewVersion!==version);
 const blocks=useMemo(()=>data&&mode==='day'?blockProjection(data.tasks,anchor,timeZone):null,[data,mode,anchor,timeZone]);
 const groups=mode==='board'?[['pending','待办'],['completed','已完成']]:[['important-urgent','重要且紧急'],['important-later','重要不紧急'],['other-urgent','紧急不重要'],['other-later','不紧急不重要']];
 const first=days[0],last=days.at(-1)!;
 return <section className="v3-planning" aria-label={planningNames[mode]}>
  <h1>{planningNames[mode]}</h1>
  <div className="v3-actions"><button className="secondary" onClick={()=>move(-1)} aria-label="上一时间范围">‹</button><input type="date" aria-label="规划日期" value={anchor} onChange={e=>jump(e.target.value)}/><button className="secondary" onClick={()=>move(1)} aria-label="下一时间范围">›</button><button className="secondary" onClick={()=>jump(browseQuery().day)}>回到今天</button>
   <select aria-label="规划清单" value={listId??''} onChange={e=>{if(!permitEvent())return;setEditEvent(null);setPageResult(null);setListId((e.target.value||null) as EntityId|null);setTokens([null])}}><option value="">所有清单</option>{listId&&!lists.some(l=>l.id===listId)&&<option value={listId}>当前清单</option>}{lists.map(l=><option value={l.id} key={l.id}>{l.name}</option>)}</select>
  </div>
  {['day','week'].includes(mode)&&<button className="secondary" disabled={locked||dirty} onClick={()=>setWeekly(true)}>工作周与多日重排</button>}
  {['day','week'].includes(mode)&&<button className="secondary" disabled={locked||dirty} onClick={()=>setSmartPlan(true)}>智能时间安排</button>}
  {smartPlan&&<SmartPlanningDialog app={app} preferences={preferences} date={anchor} zone={timeZone} listId={listId} version={version} busy={busy||loading} run={run} onClose={()=>setSmartPlan(false)}/>}
  {weekly&&<WeeklyPlanner storage={preferences} data={undefined} date={anchor} update={undefined} onClose={()=>setWeekly(false)} v3={{version:busy?undefined:version,busy,zone:timeZone,load:weeklyLoad,apply:(q:WeeklyQuery,moves:Move[],v:string)=>run(()=>app.executeWeeklyReflow(q,moves,v as Cursor))}}/>}
  <p className="muted">{mode==='board'?'原版看板卡片及跨列交互；本机完整读取超出预算时按批次展示。':mode==='matrix'?'重要：中、高优先级；紧急：截止日期不晚于所选日期。未设截止视为不紧急。':first+' 至 '+last+' · '+timeZone+'（清单筛选只影响任务，事件为全工作空间）'}</p>
  {error&&<p role="alert">{error}<button className="secondary" onClick={()=>setTokens([null])}>重新读取</button></p>}
  {loading&&<p role="status">正在读取规划…</p>}
  {data&&<>
   {blocks&&<section aria-label="每日时间块">
    <p className="muted small">本批浮动时间块（跨日延续按本地时间显示）；仅用于操作当前批次，不计算完整容量。绝对时间、指定时区及无法唯一解析的时间保留原日期标记。</p>
    {blocks.omitted>0&&<p role="status">有 {blocks.omitted} 个时间块未投影至可编辑时间轴。</p>}
    <TimeBlocks segments={blocks.segments} start={0} end={24} date={anchor} tasks={blocks.tasks} busy={blocks.tasks} lists={lists} conflicts={blocks.conflicts} patch={undefined} select={(id:string)=>{if(!locked)onOpen(id as EntityId)}} changeBlock={(expected:GestureSnapshot,fields:{date?:string;time?:string;planMinutes?:number})=>void run(async()=>{if(locked||!data)throw Error('view-changed');const row=data.tasks.find(t=>t.id===expected.id);if(!row)throw Error('任务已变化');const command=blockCommand(row,expected,fields,data.viewVersion);if(command)await app.executeFromView(command,data.viewVersion)})} snapshotFence={(id:string)=>data.viewVersion+':'+(data.tasks.find(t=>t.id===id)?.revision??'missing')} capacityPreview={false} today={browseQuery().day} onDateChange={undefined}/>
   </section>}
   {mode==='board'?<BoardWorkspace app={app} rows={data.tasks} owners={data.boardLists} tags={data.boardTags} lists={lists} listId={listId} version={data.viewVersion} busy={locked} partial={tokens.length>1||!!data.next} run={run} onOpen={onOpen} preferences={preferences}/>:mode==='matrix'?<div className="v3-plan-groups">{groups.map(([key,name])=><section key={key}><h3>{name}</h3>{data.tasks.filter(t=>matrixGroup(t,anchor,day)===key).map(card)}</section>)}</div>:mode==='timeline'?<div className="v3-timeline">
    <div className="v3-timeline-scale">{days.map(d=><span key={d}>{d.slice(8)}</span>)}</div>
    {data.tasks.map(t=>{const {start,deadline,span}=taskSpan(t,day);const points=span?days.map((d,i)=>d>=span.from&&d<=span.to?i:-1).filter(i=>i>=0):days.map((d,i)=>d===start||d===deadline?i:-1).filter(i=>i>=0);const segments=t.status==='pending'?planSegments(t,timeZone):[];const main=t.status==='pending'&&t.start&&t.start.kind!=='date'?blockSpan(t.start,t.plan?.minutes??t.durationMinutes,timeZone):null;const occupied=days.map((d,i)=>segments.some(s=>d>=s.from&&d<=s.to)||main&&d>=main.from&&d<=main.to?i:-1).filter(i=>i>=0);return <div key={t.id} className="v3-timeline-row">{taskButton(t)}<div className="v3-timeline-track">{[...new Set([...points,...occupied])].map(i=><span className="v3-timeline-cell" key={i} style={{gridColumn:i+1}}/>)}</div><small>{start??'未安排开始'} → {deadline??'未设截止'}</small></div>})}
    {data.events.map(r=>{const s=calendarSpan(r,day);return <div className="v3-timeline-row" key={r.id}>{eventButton(r)}<div className="v3-timeline-track">{days.map((d,i)=>d>=s.from&&d<=s.to?<span key={d} className="v3-timeline-cell event" style={{gridColumn:i+1}}/>:null)}</div></div>})}
   </div>:<div className={'v3-calendar-grid '+(mode==='day'?'single':'')} role="group" aria-label="日期网格">
    {days.map(d=><section className={'v3-day '+(mode==='month'&&d.slice(0,7)!==anchor.slice(0,7)?'outside':'')} key={d} aria-label={d}><strong>{d}</strong>
     {data.tasks.flatMap(t=>{const s=taskSpan(t,day);return s.start===d&&s.deadline===d?[taskButton(t,' · 开始/截止')]:[...(s.start===d?[taskButton(t,' · 开始')]:[]),...(s.deadline===d?[taskButton(t,' · 截止')]:[]),...(s.span&&d>s.span.from&&d<s.span.to?[taskButton(t,' · 计划区间')]:[])]})}
     {data.tasks.filter(t=>t.status==='pending'&&t.start&&t.start.kind!=='date'&&(()=>{const s=blockSpan(t.start,t.plan?.minutes??t.durationMinutes,timeZone);return d>s.from&&d<=s.to})()).map(t=>taskButton(t,' · 主时间块延续'))}
     {data.tasks.flatMap(t=>t.status==='pending'?planSegments(t,timeZone).filter(s=>d>=s.from&&d<=s.to).map(s=>taskButton(t,' · 补充段 '+s.dateTime+' ('+s.minutes+' 分钟)',s.id)):[])}
     {data.events.filter(r=>{const s=calendarSpan(r,day);return d>=s.from&&d<=s.to}).map(eventButton)}
    </section>)}
   </div>}
   {(mode!=='board'||tokens.length>1||data.next)&&<div className="v3-actions"><button className="secondary" disabled={locked||!!editEvent||tokens.length===1} onClick={()=>{setPageResult(null);setTokens(t=>t.slice(0,-1))}}>上一批规划</button><small>第 {tokens.length} 批 · 本批 {data.tasks.length} 个任务、{data.events.length} 个事件 · 检查 {data.examinedTasks+data.examinedEvents} 条记录</small><button className="secondary" disabled={locked||!!editEvent||!data.next} onClick={()=>{setPageResult(null);setTokens(t=>[...t,data.next!])}}>下一批规划</button></div>}
   {data.next&&<p className="muted">尚有记录未检查；本批空白不代表全部无任务。</p>}
   {!['board','matrix'].includes(mode)&&<form className="v3-form" onSubmit={e=>{e.preventDefault();void run(()=>app.executeFromView({type:'calendar.create',id:newEntityId(),title:eventTitle.trim(),start:{kind:'date',date:eventStart},end:{kind:'date',date:eventEnd}},data.viewVersion),()=>{setEventTitle('');setEventStart(anchor);setEventEnd(shiftDay(anchor,1))})}}><h3>新增全天事件</h3><label>标题<input aria-label="规划事件标题" value={eventTitle} onChange={e=>setEventTitle(e.target.value)} maxLength={1000}/></label><label>开始<input type="date" aria-label="规划事件开始" value={eventStart} onChange={e=>setEventStart(e.target.value)}/></label><label>结束（不含当天）<input type="date" aria-label="规划事件结束" value={eventEnd} onChange={e=>setEventEnd(e.target.value)}/></label><button className="primary" disabled={locked||!eventTitle.trim()||!eventStart||eventEnd<=eventStart}>创建规划事件</button></form>}
   {editEvent&&<><EventEditor key={editEvent.id+':'+editEvent.revision} row={editEvent} disabled={locked||staleEvent} cancel={()=>setEditEvent(null)} save={title=>void run(()=>app.executeFromView({type:'calendar.edit',id:editEvent.id,baseRevision:editEvent.revision,title,start:editEvent.start,end:editEvent.end,archived:editEvent.archived},data.viewVersion),()=>setEditEvent(null))}/>{staleEvent&&<p role="alert">事件已变化，请取消并重新选择；原草稿未覆盖。</p>}</>}
  </>}
 </section>
}
