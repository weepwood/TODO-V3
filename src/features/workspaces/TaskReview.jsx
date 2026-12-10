import {insightsMarkdown} from '../../core/review-insights.js';
import {ReviewInsights} from './ReviewInsights.jsx';
import {GoalPanel} from './GoalPanel.jsx';
import {ReviewVisual} from './ReviewVisual.jsx';
import {reviewMetricValues,makeVisual,previousComparablePeriod} from '../../core/review-visual.js';
import MarkdownPreview from '../../markdown-preview.jsx';
import {SmartSelect,SelectOption} from '../../components/SmartSelect.jsx';
import {readSnapshots,saveSnapshot,deleteSnapshot} from '../../core/archive-review.js';
import {CheckInput} from '../../design-system/Controls.jsx';
import {closeoutEligible,closeoutPreview} from '../../core/task-lifecycle.ts';
import React,{useMemo,useState,useRef,useCallback,useEffect} from 'react';
import {CalendarDays,CheckCircle2,Clock,Flame,AlertCircle,Download,ChevronLeft,ChevronRight,Printer} from 'lucide-react';
import {WorkspaceSurface} from './WorkspaceSurface.jsx';
import {createPortal} from 'react-dom';
import {DatePicker} from '../../components/DatePicker.jsx';
import {Segmented} from '../../design-system/Controls.jsx';
import {WorkspaceMetrics} from './WorkspaceMetrics.jsx';
import {buildReview,reviewPeriod,reviewMarkdown} from '../../core/task-review.js';
import {shiftDay,dayKey} from '../../core/domain.js';
import {signedPoints} from '../../core/points.ts';
import {useVersionedQuery} from './useGoalProgress.js';

function PlanBaselineSection({model,ready,blocked,today,anchor,onFreeze}){
 const baseline=model?.baseline;
 const number=n=>Math.round(n*10)/10;
 const exportBaseline=()=>{
  if(!ready||!baseline)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(baseline.baseline,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='TODO-计划基线-'+baseline.baseline.date+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 return <details className="review-section"><summary>每日计划基线{baseline?' · 已冻结':''}</summary>
  <p className="muted small">冻结当时尚未完成且主计划日期为当天的任务及原估计，不补录过去，也不覆盖已有基线。补充时间块随任务保存，不单独计为任务。基线仅保存在当前本机设备工作区。</p>
  {!ready?<p role="status" className="muted small">正在读取当前版本的计划基线…</p>:baseline?<><p className="muted small">冻结于 {new Date(baseline.baseline.capturedAt).toLocaleString('zh-CN',{hour12:false})} · 数据游标 {baseline.baseline.cursor} · 视图版本 {baseline.baseline.viewVersion}</p>
   {!!model.baselinePendingCount&&<p className="muted small" role="status">当前对照包含 {model.baselinePendingCount} 项待同步操作，可能变化；基线保持不变。</p>}
   <div className="review-rows">
    <div className="record-row"><span>原计划</span><small>{baseline.planned} 项 · {baseline.plannedMinutes} 分钟</small></div>
    <div className="record-row"><span>当前记录的当天完成</span><small>{baseline.completed} / {baseline.planned} 项</small></div>
    <div className="record-row"><span>计划属性与冻结时不同</span><small>{baseline.changed} 项 · 当前缺失 {baseline.missing} 项</small></div>
    <div className="record-row"><span>有专注记录的当天完成样本</span><small>{baseline.matched} 项 · 原估计 {baseline.estimated} 分钟 · 冻结后专注 {number(baseline.recorded)} 分钟</small></div>
    <div className="record-row"><span>记录投入减原估计</span><small>{baseline.bias===null?'暂无样本':(baseline.bias>0?'+':'')+number(baseline.bias)+' 分钟'}</small></div>
   </div>
   <p className="muted small">仅计冻结后开始、当天完成前结束的有效绑定专注；缺少记录不等于零投入。原估计可能包含冻结前的工作，不代表完整耗时误差。</p>
   <div className="review-rows">{baseline.rows.slice(0,20).map(row=><div className="review-task-row" key={row.original.id}><div className="review-task-link"><strong>{row.original.title}</strong><small>原估计 {row.original.durationMinutes} 分钟 · r{row.original.revision}{row.current?' → r'+row.current.revision:''} · {row.outcome==='completed'?'当天完成':row.outcome==='missing'?'当前缺失':'未证实当天完成'}{row.changed?' · 计划已变更':''}{row.focusMinutes!==null?' · 专注 '+number(row.focusMinutes)+' 分钟':''}</small></div></div>)}</div>
   {baseline.rows.length>20&&<p className="muted small">显示前20项，导出包含全部原计划字段。</p>}
   <button type="button" className="secondary compact" onClick={exportBaseline}>导出计划基线 JSON</button>
  </>:<><p className="muted small">{model?.baselineBlocked||'当天尚未冻结计划。'}</p>{anchor===today&&<button type="button" className="secondary compact" disabled={blocked||!!model?.baselineBlocked} onClick={()=>{if(window.confirm('冻结当前待办计划？每个日期只能冻结一次，保存后不可覆盖。'))void onFreeze(anchor,model.viewVersion)}}>冻结当天计划</button>}</>}
 </details>;
}

function PeriodBaselineSection({model,ready}){
 const b=model?.baselinePeriod,number=n=>Math.round(n*10)/10;
 return <details className="review-section"><summary>历史计划基线汇总{ready&&b?' · '+b.frozen+'/'+b.dates.length+' 天':''}</summary>
  <p className="muted small">只汇总本机已冻结、同一时区的日期。任务延期后再次冻结会形成新的任务日承诺，不是独立任务数；未冻结日期不视为零计划。</p>
  {!ready||!b?<p role="status">正在读取当前版本的基线…</p>:<>
   {!!model.baselinePendingCount&&<p role="status" className="muted small">当前对照包含 {model.baselinePendingCount} 项待同步操作，结果可能变化。</p>}
   {b.frozen>0?<div className="review-rows">
    <div className="record-row"><span>原计划</span><small>{b.planned} 任务日 · {b.plannedMinutes} 分钟</small></div>
    <div className="record-row"><span>当日完成</span><small>{b.completed} / {b.planned} 任务日{b.planned?' · '+number(100*b.completed/b.planned)+'%':''}</small></div>
    <div className="record-row"><span>计划属性变更 / 当前缺失</span><small>{b.changed} / {b.missing} 任务日</small></div>
    <div className="record-row"><span>有效专注样本</span><small>{b.matched} 项 · 原估计 {b.estimated} / 已记录 {number(b.recorded)} 分钟</small></div>
    <div className="record-row"><span>记录投入减原估计</span><small>{b.bias===null?'暂无样本':(b.bias>0?'+':'')+number(b.bias)+' 分钟'}</small></div>
   </div>:<p className="muted small">所选周期暂无同一时区的冻结基线。</p>}
   <p className="muted small">仅计冻结后、当日完成前的有效绑定专注；重叠会话及未知投入不计，差值不代表完整工时。</p>
   <div className="review-rows">{b.dates.map(d=><div key={d.date} className="record-row"><span>{d.date}</span><small>{d.state==='frozen'?d.completed+'/'+d.planned+' 任务日 · 原计划 '+d.plannedMinutes+' 分钟':d.state==='other-zone'?'其他时区，未计入':'未冻结'}</small></div>)}</div>
  </>}
 </details>;
}

// A versioned, independent section reader. Readiness transitions can happen
// without a data-version change, so reuse the P3 subscription/retry pattern.
function useBoundedReview(source,version,period,previous,today,kind=null,cursor=null,enabled=true){
 const app=source?.app,zone=source?.zone,[attempt,retry]=useState(0),[state,setState]=useState(null);
 const key=JSON.stringify([version,zone,period,previous,today,kind,cursor,attempt]);
 useEffect(()=>{
  if(!app||!version||!enabled)return;
  let active=true,serial=0,stamp;
  const controller=new AbortController(),status=flags=>[8,9,10,11].map(i=>String(flags[i])).join(':');
  const wake=()=>{const n=++serial;void app.indexMaintenanceStatus().then(flags=>{if(!active||n!==serial)return;const next=status(flags);if(stamp!==undefined&&next!==stamp){stamp=next;retry(n=>n+1)}},()=>{})};
  const off=app.subscribe(wake);
  const run=async()=>{
   stamp=status(await app.indexMaintenanceStatus());if(!active)return;
   const model=kind?await app.reviewReportPage(period,today,zone,version,kind,50,cursor,controller.signal):await app.reviewReportSummary(period,previous,today,zone,version,controller.signal);
   if(!active)return;
   if(model.viewVersion!==version||model.zone!==zone||model.today!==today||JSON.stringify(model.period)!==JSON.stringify(period)||(kind?model.kind!==kind:JSON.stringify(model.previous)!==JSON.stringify(previous)))throw Error('回顾数据范围不一致');
   setState({app,key,model});
  };
  run().catch(e=>{if(active)setState({app,key,error:String(e?.message??e)})}).finally(()=>{if(active)wake()});
  return()=>{active=false;controller.abort();off()};
 },[app,key,enabled]);
 return {result:enabled&&state?.app===app&&state.key===key?state:null,retry:()=>retry(n=>n+1)};
}
const exactReview=section=>section?.status==='exact'?section.value:null;
const sectionMessage=(section,name)=>section?.status==='budget'?name+'超过安全读取预算，未生成不完整结果。':section?.status==='not-ready'?name+'尚未就绪或已失效，后台维护完成后自动刷新。':section?.status==='full-path-required'?name+'需要完整报告。':'正在读取'+name+'…';
function ReviewPageSection({source,version,period,previous,today,kind,label,total,select,blocked,onApplyCommands}){
 const [cursor,setCursor]=useState(null),[page,setPage]=useState(1),[chosen,setChosen]=useState([]);
 const stale=!!cursor&&cursor.version!==version;
 const {result,retry}=useBoundedReview(source,version,period,previous,today,kind,cursor,!blocked&&!stale);
 const model=result?.model,value=exactReview(model),expired=stale||/cursor|view-changed/.test(result?.error||'');
 const reset=()=>{setCursor(null);setPage(1);setChosen([]);retry()};
 const action=kind==='action';
 const selected=value?.rows.filter(r=>chosen.includes(r.id))||[];
 const apply=async commands=>{
  if(blocked||expired||!value||!version||!commands.length||commands.length>20)return;
  if(confirm('将 '+commands.length+' 项任务安排到明天？固定提醒不移动，相对提醒随锚点更新。')){
   if(await onApplyCommands(commands,model.viewVersion))reset();
  }
 };
 return <section className="review-section" data-p4-page={kind} aria-label={label}>
 <h3>{label}{total!==undefined&&total!==null?' · '+total:''}</h3>
 {action&&<details className="v3-analysis-notes"><summary>安排规则</summary><p className="muted small">每页读取最多50项候选，仅展示可安全重新安排的普通待办；每次最多原子安排20项，选择仅限本页。</p></details>}
 {expired?<p role="status">回顾明细已变化，当前游标失效，请重新加载首页。</p>:result?.error?<p role="alert">读取失败：{result.error}</p>:!value?<p role="status">{sectionMessage(model,label)}</p>:<>
 <div className="review-rows">{value.rows.map(r=>action?<div className="review-task-row" key={r.id}><CheckInput checked={chosen.includes(r.id)} disabled={blocked||!chosen.includes(r.id)&&selected.length>=20} onChange={e=>setChosen(old=>e.target.checked?[...new Set([...old,r.id])]:old.filter(id=>id!==r.id))}/><button className="review-task-link" onClick={()=>select(r.id)}><strong>{value.actionLabels?.[r.id]||'未命名任务'}</strong><small>安排至 {r.start.date??r.start.dateTime}</small></button><button className="secondary compact" disabled={blocked} onClick={()=>void apply([r])}>安排明天</button></div>:kind==='focus'?<div className="record-row" key={r.id}><span>{r.availableTask?<button className="text-link" onClick={()=>select(r.taskId)}>{r.title}</button>:r.title}</span><small>{Math.round(r.seconds/60)} 分钟</small></div>:<div className="review-task-row" key={r.id}><button className="review-task-link" onClick={()=>select(r.id)}><strong>{r.title||'未命名任务'}</strong><small>{r.date||'未安排'} · {r.duration} 分钟</small></button></div>)}</div>
 {!value.rows.length&&<p className="muted small">{value.next?'本批没有匹配记录，可继续下一页。':'暂无更多记录。'}</p>}
 {action&&selected.length>0&&<button className="secondary compact" disabled={blocked} onClick={()=>void apply(selected)}>安排所选 {selected.length} 项到明天</button>}
 <div className="workspace-actions"><small className="muted">第 {page} 页</small>{page>1&&<button className="secondary compact" disabled={blocked} onClick={reset}>返回首页</button>}{value.next&&<button className="secondary compact" disabled={blocked} onClick={()=>{setChosen([]);setCursor(value.next);setPage(n=>n+1)}}>下一页</button>}</div>
 </>}
 {(expired||result?.error||model&&!value)&&<button className="secondary compact" disabled={blocked} onClick={reset}>重新加载首页</button>}
 </section>;
}
function BoundedReview({source,version,period,previous,today,storage,select,blocked,onApplyCommands,onEditingChange,progressSource,onFullReport,comparisonLabel}){
 const {result,retry}=useBoundedReview(source,version,period,previous,today,null,null,!blocked),model=result?.model;
 const metrics=exactReview(model?.metrics),m=metrics?.current,prior=metrics?.previous,habits=exactReview(model?.habits),conflicts=exactReview(model?.conflicts),deviation=exactReview(model?.deviation),long=exactReview(model?.longTrend);
 const cards=[...(m?[{label:'已完成',value:m.completed,unit:'项',icon:CheckCircle2},{label:'当前计划',value:m.plannedMinutes,unit:'分钟',icon:CalendarDays},{label:'实际专注',value:m.focusMinutes,unit:'分钟',icon:Clock},{label:'净任务积分',value:signedPoints(m.points)}]:[]),...(habits?[{label:'习惯打卡',value:habits.habitCount,unit:'次',icon:Flame}]:[]),...(conflicts?[{label:'当前待办冲突',value:conflicts.conflictCount,unit:'项',icon:AlertCircle,tone:conflicts.conflictCount?'warning':undefined}]:[])];
 const visual=m?{metrics:{...m,...(habits?{habitCount:habits.habitCount}:{}),...(conflicts?{conflicts:conflicts.conflictCount}:{})},trend:m.trend,...(long?{months:long.months}:{})}:null;
 const compare=prior?{metrics:{...prior,...(habits?{habitCount:habits.previousHabitCount}:{}),...(conflicts?{conflicts:conflicts.previousConflictCount}:{})}}:null;
 const pageProps={source,version,period,previous,today,select,blocked,onApplyCommands},closing=period.since===today&&period.until===today;
 return <div className="review-scroll" data-p4-review="true">
 {result?.error?<p role="alert">读取回顾失败：{result.error}</p>:null}
 {cards.length>0&&<WorkspaceMetrics className="stat-grid review-metrics" label="回顾指标" items={cards}/>}
 {!m&&<p role="status">{sectionMessage(model?.metrics,'回顾摘要')}</p>}
 {!habits&&<p role="status">{sectionMessage(model?.habits,'习惯记录')}</p>}
 {!conflicts&&<p role="status" data-p4-conflicts="unavailable">{sectionMessage(model?.conflicts,'冲突区间')}</p>}
 {!deviation&&<p role="status">{sectionMessage(model?.deviation,'估时偏差')}</p>}
 {!long&&<p role="status">{sectionMessage(model?.longTrend,'月度与年度进展')}</p>}
 {result&&(!m||!habits||!conflicts||!deviation||!long)&&<button className="secondary compact" disabled={blocked} onClick={retry}>重新读取回顾摘要</button>}
 <details className="v3-analysis-notes v3-review-notes"><summary>数据口径与读取限制</summary><p>当前状态的分区回顾；计划并非历史快照。未就绪或超预算的指标不视为零。各分区独立读取与恢复。</p><p>冻结基线、习惯关联、清单时间分布、完整 Markdown、打印和快照仍需要原完整报告。超过原安全预算时不会生成不完整报告。</p></details>
 {closing&&<ReviewPageSection {...pageProps} kind="action" label="每日收尾 · 行动预览"/>}
 {conflicts&&<details className="review-section"><summary>当前待办冲突 · {conflicts.conflictCount} 项</summary><p className="muted small">含跨日期及独立补充时间块；仅展示当前区间内待办。{conflicts.unresolvedIntervals?'另有 '+conflicts.unresolvedIntervals+' 个时间段无法唯一解析。':''}</p>{conflicts.current.slice(0,100).map(id=><button className="text-link" key={id} onClick={()=>select(id)}>查看冲突任务 {id.slice(-6)}</button>)}{conflicts.current.length>100&&<p className="muted small">此处仅展示前100项冲突引用，总数仍为完整结果。</p>}</details>}
 <ReviewPageSection {...pageProps} kind="completed" label="已完成" total={m?.completed}/>
 <ReviewPageSection {...pageProps} kind="outstanding" label="当前未完成的区间计划" total={m?.outstanding}/>
 <ReviewPageSection {...pageProps} kind="overdue" label="当前早于区间的积压" total={m?.overdue}/>
 <details className="review-section"><summary>当前计划及专注明细</summary><ReviewPageSection {...pageProps} kind="planned" label="当前计划" total={m?.efficiency.planned}/><ReviewPageSection {...pageProps} kind="focus" label="专注记录"/></details>
 <section className="review-section review-insights"><h3>完成效率与计划偏差</h3>
 {m&&<WorkspaceMetrics label="完成效率" items={[{label:'当前计划完成率',value:m.efficiency.completionRate===null?'—':m.efficiency.completionRate+'%'},{label:'按时完成率',value:m.efficiency.onTimeRate===null?'—':m.efficiency.onTimeRate+'%'},{label:'截止达成率',value:m.deadlineTotal?Math.round(m.deadlineMet/m.deadlineTotal*1000)/10+'%':'—'}]}/>}
 {deviation?<><WorkspaceMetrics label="计划偏差" items={[{label:'时长总偏差',value:deviation.matched?deviation.bias+' 分钟':'—'},{label:'典型绝对偏差',value:deviation.medianError===null?'—':deviation.medianError+' 分钟'}]}/><p className="muted small">{deviation.matched} 项绑定专注样本 · 预计 {deviation.estimated} 分钟 · 实际 {deviation.actual} 分钟。</p><details className="v3-analysis-notes"><summary>偏差计算口径</summary><p>仅计完成前已结束的绑定专注；重叠记录仍累计。</p></details></>:null}
 {long?<GoalPanel insights={long.goalProgress} storage={storage} live reportDate={period.until} today={today} onEditingChange={onEditingChange} progressSource={progressSource} progressVersion={version} progressReady={!!version&&!blocked}/>:null}
 </section>
 {visual&&<ReviewVisual visual={visual} comparison={compare} label={comparisonLabel}/>}
 {habits&&<section className="review-section"><h3>习惯记录</h3>{habits.habits.length?habits.habits.map(h=><div className="record-row" key={h.id}><span>{h.name}</span><small>{h.count} 次</small></div>):<p className="muted small">暂无习惯</p>}</section>}
 <section className="review-section"><h3>完整报告与历史证据</h3><button className="secondary compact" disabled={blocked} onClick={onFullReport}>读取完整报告</button>{result&&m&&habits&&conflicts&&deviation&&long&&<button className="secondary compact" disabled={blocked} onClick={retry}>重新读取回顾摘要</button>}</section>
 </div>;
}

export function TaskReview({storage,open,onClose,data,today,select,schedule,closeout,blocked,page=false,initialDate,onEditingChange,boundedSource=/** @type {({app:import('../../services/v3/web-session.ts').V3Application,zone:string})|undefined} */(undefined),reviewSource=/** @type {((query:{period:import("../../core/v3/review.ts").ReviewRange,previous:import("../../core/v3/review.ts").ReviewRange,today:string},version:string,signal?:AbortSignal)=>Promise<import("../../core/v3/review.ts").ReviewModel>)|undefined} */(undefined),progressSource=/** @type {((dates:string[],version:string)=>Promise<import("../../core/v3/goal-progress.ts").GoalProgressMap>)|undefined} */(undefined),progressVersion=/** @type {string|undefined} */(undefined),onFreezePlan=/** @type {((date:string,version:import("../../core/v3/contracts.ts").Cursor)=>Promise<boolean>)|undefined} */(undefined),onApplyCommands=/** @type {((commands:import("../../core/v3/review.ts").ReviewModel["commands"],version:import("../../core/v3/contracts.ts").Cursor)=>Promise<boolean>)|undefined} */(undefined)}){
 const [mode,setMode]=useState('day'),[anchor,setAnchor]=useState(initialDate||today),[chosen,setChosen]=useState([]),[snapshotId,setSnapshotId]=useState(''),[snapshotMessage,setSnapshotMessage]=useState(''),[rawReport,setRawReport]=useState(false),[compareId,setCompareId]=useState('');
 const [saved,setSaved]=useState(()=>{try{return {rows:readSnapshots(storage),error:''}}catch(e){return {rows:[],error:e.message}}});
 const [reading,setReading]=useState(false),[fullRequested,setFullRequested]=useState(false);
 const editing=useRef(false);const trackEditing=useCallback(value=>{editing.current=value;onEditingChange?.(value)},[onEditingChange]);
 const canLeave=()=>!editing.current||confirm('尚有未保存的目标设置，确认放弃？');
 const snapshot=saved.rows.find(s=>s.id===snapshotId);
 const period=reviewPeriod(anchor,today,mode==='month'?'month':mode==='week');
 const previousPeriod=previousComparablePeriod(period,mode==='month'?'month':mode==='week');
 const periodDays=r=>Math.round((Date.parse(r.until)-Date.parse(r.since))/86400000)+1;
 const comparisonCoverage=periodDays(period)!==periodDays(previousPeriod)?' · 本期 '+periodDays(period)+' 天，对照 '+periodDays(previousPeriod)+' 天，累计值不可直接视为效率变化':'';
 const local=useMemo(()=>{
  if(reviewSource)return null;
  const r=buildReview(data,period);
  return {r,visual:makeVisual(data,r),previous:{metrics:reviewMetricValues(buildReview(data,previousPeriod))}};
 },[data,period.since,period.until,mode,reviewSource]);
 const bounded=!!boundedSource&&!fullRequested&&!reading&&!snapshot;
 const remote=useVersionedQuery(boundedSource&&(!fullRequested&&!reading||snapshot)?undefined:reviewSource,progressVersion,{period,previous:previousPeriod,today});
 const model=bounded?null:reviewSource?remote.rows:local;
 const r=model?.r,visual=model?.visual,previous=model?.previous;
 const ready=!bounded&&(!reviewSource||remote.ready);
 const commandById=new Map((reviewSource&&model?.commands||[]).map(c=>[c.id,c]));
 const comparable=saved.rows.filter(s=>s.id!==snapshotId&&s.visual&&s.mode===snapshot?.mode&&s.visual.trend.length===snapshot?.visual?.trend.length);
 const compare=comparable.find(s=>s.id===compareId);
 const closing=mode==='day'&&anchor===today,eligible=closing&&r?[...r.outstanding,...r.overdue].filter(t=>reviewSource?commandById.has(t.id):closeoutEligible(t,today)):[];
 const selected=reviewSource?eligible.filter(t=>chosen.includes(t.id)).map(t=>commandById.get(t.id)):closeoutPreview(data.tasks,eligible.filter(t=>chosen.includes(t.id)).map(t=>t.id),today);
 const actionBlocked=blocked||!ready;
 const applyCommands=async commands=>{
  if(actionBlocked||!reviewSource||!model||!onApplyCommands||!commands.length||commands.length>20)return false;
  return onApplyCommands(commands,model.viewVersion);
 };
 const changeMode=value=>{if(value!==mode&&canLeave()){setMode(value);setChosen([]);setFullRequested(false)}};
 const changeAnchor=value=>{if(value!==anchor&&value&&value<=today&&canLeave()){setAnchor(value);setChosen([]);setFullRequested(false)}};
 const step=mode==='week'?7:1;const movePeriod=direction=>mode==='month'?new Date(Number(anchor.slice(0,4)),Number(anchor.slice(5,7))-1+direction,1,12):null;const move=direction=>mode==='month'?dayKey(movePeriod(direction)):shiftDay(anchor,direction*step);
 const exportMd=()=>{if(!snapshot&&(!ready||!r||!visual))return;
  const url=URL.createObjectURL(new Blob([snapshot?snapshot.markdown:reviewMarkdown(r)+insightsMarkdown(visual.insights)],{type:'text/markdown;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;const period=snapshot||r;a.download='TODO-'+(snapshot?'回顾快照-':'回顾-')+period.since+(period.since!==period.until?'至'+period.until:'')+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 const Closeout=reviewSource?"details":"section";
 const rows=(items,action=false)=>items.length?<div className="review-rows">{items.slice(0,100).map(t=><div className="review-task-row" key={t.id}><button type="button" className="review-task-link" onClick={()=>select(t.id)}><strong>{t.title||'未命名任务'}</strong><small>{t.date||'未安排'} · {t.duration} 分钟</small></button>{action&&<button className="secondary compact" disabled={actionBlocked||!!reviewSource&&!commandById.has(t.id)} title={reviewSource&&!commandById.has(t.id)?"仅允许普通待办的日期或可唯一解析的本地时间；绝对时间及重复任务需专用编辑。":undefined} onClick={()=>reviewSource?void applyCommands([commandById.get(t.id)]):schedule(t.id,shiftDay(today,1))}>安排明天</button>}</div>)}{items.length>100&&<small className="muted">界面展示前100项，导出包含全部。</small>}</div>:<p className="muted small">暂无记录</p>;
 return <WorkspaceSurface quiet={!!reviewSource&&page} page={page} open={open} onClose={()=>{if(page&&onEditingChange||canLeave())onClose()}} title="任务回顾" className="task-review-dialog" description={snapshot?'保存时冻结的本机只读报告，不随任务变更重算。':'基于当前数据生成，不是历史计划快照。'}>
  {page&&<div className="report-page-tools"><Segmented continuous={!!reviewSource} className="segment-track" label="报告展示模式" value={reading?'reading':'analysis'} onValueChange={v=>{if(canLeave()){setReading(v==='reading');setFullRequested(false)}}} options={[{value:'analysis',label:'分析视图'},{value:'reading',label:'阅读模式'}]}/><button className="secondary compact" disabled={!snapshot&&(!ready||!r)} onClick={()=>window.print()}><Printer size={16}/> 打印报告</button></div>}
  <div className="snapshot-switch"><span>回顾记录</span><SmartSelect aria-label="回顾记录" value={snapshotId} onValueChange={value=>{if(!canLeave())return;setSnapshotId(value);setFullRequested(false);setCompareId('');setRawReport(false);setSnapshotMessage('')}}><SelectOption value="">实时回顾</SelectOption>{saved.rows.map(s=><SelectOption key={s.id} value={s.id}>{s.since}{s.until!==s.since?' 至 '+s.until:''} · {new Date(s.savedAt).toLocaleString("zh-CN",{hour12:false})}</SelectOption>)}</SmartSelect><small className="muted">{saved.rows.length}/30 份 · 仅本机</small></div>
  {snapshot?<div className="review-scroll snapshot-content"><div className="record-row"><p className="muted small">保存于 {new Date(snapshot.savedAt).toLocaleString("zh-CN",{hour12:false})} · {snapshot.mode==='day'?'每日':snapshot.mode==='month'?'每月':'每周'}</p><button className="secondary compact" onClick={()=>setRawReport(v=>!v)}>{rawReport?'阅读模式':'Markdown 原文'}</button></div>{snapshot.visual&&!(page&&reading)?<><div className="snapshot-compare"><SmartSelect aria-label="比较快照" value={compareId} onValueChange={setCompareId}><SelectOption value="">不比较</SelectOption>{comparable.map(s=><SelectOption value={s.id} key={s.id}>{s.since} 至 {s.until} · {new Date(s.savedAt).toLocaleString("zh-CN",{hour12:false})}</SelectOption>)}</SmartSelect></div><ReviewInsights insights={snapshot.visual.insights}/><ReviewVisual visual={snapshot.visual} comparison={compare?.visual} label={compare?'与 '+compare.since+' 至 '+compare.until+' 保存快照比较':''}/></>:!snapshot.visual?<p className="muted small">旧版快照仅包含原始报告，未补造历史图表。</p>:null}{rawReport?<pre>{snapshot.markdown}</pre>:<article className={page&&reading?"report-reading markdown-preview":"markdown-preview"}><MarkdownPreview value={snapshot.markdown}/></article>}</div>:<>
  <div className="review-toolbar"><Segmented continuous={!!reviewSource} className="segment-track" label="回顾周期" value={mode} onValueChange={changeMode} options={[{value:'day',label:'每日'},{value:'week',label:'每周'},{value:'month',label:'每月'}]}/><div className="review-dates"><button className="icon-button" aria-label="上一周期" onClick={()=>changeAnchor(move(-1))}><ChevronLeft size={16}/></button><DatePicker label="回顾日期" value={anchor} required onChange={changeAnchor}/><button className="icon-button" aria-label="下一周期" disabled={period.until>=today} onClick={()=>changeAnchor([move(1),today].sort()[0])}><ChevronRight size={16}/></button><button className="secondary compact" onClick={()=>changeAnchor(today)}>今天</button></div></div>
  <p className="muted small">{period.since}{period.until!==period.since?' 至 '+period.until:''}{mode==='week'?' · 周一至周日，当周截至今天':''}</p>
  {reviewSource&&!bounded&&!ready&&<p role={remote.error?'alert':'status'}>{remote.error?'读取回顾失败：'+remote.error:'正在读取当前版本的回顾…'}{remote.error&&<button className="secondary compact" onClick={remote.retry}>重试</button>}</p>}
  {bounded&&<BoundedReview key={period.since+':'+period.until+':'+boundedSource.zone} source={boundedSource} version={progressVersion} period={period} previous={previousPeriod} today={today} storage={storage} select={select} blocked={blocked||!progressVersion} onApplyCommands={onApplyCommands} onEditingChange={trackEditing} progressSource={progressSource} onFullReport={()=>{if(canLeave())setFullRequested(true)}} comparisonLabel={'对照期 '+previousPeriod.since+' 至 '+previousPeriod.until+comparisonCoverage}/>}
  {boundedSource&&!bounded&&!reading&&<button className="secondary compact" onClick={()=>{if(canLeave())setFullRequested(false)}}>返回分区回顾</button>}
  {r&&visual&&<div className="review-scroll">{reviewSource&&r.notes?.length?<details className="v3-analysis-notes v3-review-notes"><summary>数据说明</summary>{r.notes.map(note=><p key={note} className="muted small">{note}</p>)}</details>:r.notes?.map(note=><p key={note} className="muted small">{note}</p>)}{page&&reading?<article className="report-reading markdown-preview"><MarkdownPreview value={reviewMarkdown(r)}/><ReviewInsights insights={visual.insights}/></article>:<><WorkspaceMetrics className="stat-grid review-metrics" label="回顾指标" items={[{label:'已完成',value:r.completed.length,unit:'项',icon:CheckCircle2},{label:'当前计划',value:r.plannedMinutes,unit:'分钟',icon:CalendarDays},{label:'实际专注',value:r.focusMinutes,unit:'分钟',icon:Clock},{label:'习惯打卡',value:r.habitCount,unit:'次',icon:Flame},{label:'净任务积分',value:signedPoints(r.points)},{label:'当前待办冲突',value:r.conflictCount,unit:'项',icon:AlertCircle,tone:r.conflictCount?'warning':undefined}]}/>
   {reviewSource&&mode!=='day'&&<PeriodBaselineSection model={model} ready={ready}/>}
   {reviewSource&&onFreezePlan&&mode==='day'&&<PlanBaselineSection model={model} ready={ready} blocked={actionBlocked} today={today} anchor={anchor} onFreeze={onFreezePlan}/>}
   {closing&&<Closeout className="review-section closeout-section">{reviewSource?<summary>每日收尾 · {eligible.length} 项可重新安排</summary>:<h3>每日收尾 · {eligible.length} 项可重新安排</h3>}<p className="muted small">选择今天及更早的普通待办，统一安排明天；重复任务、无日期及历史任务不参与。固定提醒不移动，相对提醒随锚点更新。</p>{reviewSource&&<p className="muted small">每次最多原子安排20项，绝对时间、重复任务及无法唯一解析的本地时间不会自动移动。</p>}{eligible.length>0&&<><button className="text-link" onClick={()=>setChosen(selected.length===eligible.length?[]:eligible.map(t=>t.id))}>{selected.length===eligible.length?'取消收尾全选':'选择全部可安排任务'}</button><div className="closeout-rows">{eligible.slice(0,100).map(t=><label key={t.id} className="closeout-row"><CheckInput checked={chosen.includes(t.id)} onChange={e=>setChosen(old=>e.target.checked?[...new Set([...old,t.id])]:old.filter(id=>id!==t.id))}/><span>{t.title}</span><small>{t.date}</small></label>)}</div>{eligible.length>100&&<p className="muted small">显示前100项；全选包含全部可安排任务。</p>}<button className="secondary compact" disabled={actionBlocked||!selected.length||!!reviewSource&&selected.length>20} onClick={()=>{if(confirm('将 '+selected.length+' 项任务安排到明天？固定提醒不移动，相对提醒随锚点更新。')){if(reviewSource)void applyCommands(selected).then(ok=>{if(ok)setChosen([])});else{closeout(selected,today);setChosen([])}}}}>安排所选 {selected.length} 项到明天</button></>}</Closeout>}
 <section className="review-section"><h3>已完成 · {r.completed.length}</h3>{rows(r.completed)}</section>
  <section className="review-section"><h3>当前未完成的区间计划 · {r.outstanding.length}</h3>{rows(r.outstanding,true)}</section>
  <section className="review-section"><h3>当前早于区间的积压 · {r.overdue.length}</h3>{rows(r.overdue,true)}</section>
  <ReviewInsights insights={visual.insights} storage={storage} live reportDate={r.until} today={today} onEditingChange={trackEditing} progressSource={progressSource} progressVersion={progressVersion} progressReady={ready}/><ReviewVisual visual={visual} comparison={previous} label={(mode==='month'?'上月对应天数（受月末限制）':mode==='week'?'上一周相同天数':'前一天')+' · '+previousPeriod.since+(previousPeriod.since!==previousPeriod.until?' 至 '+previousPeriod.until:'')+comparisonCoverage}/><section className="review-section"><h3>习惯记录</h3>{r.habits.length?r.habits.map(h=><div className="record-row" key={h.id}><span>{h.name}</span><small>{h.count} 次</small></div>):<p className="muted small">暂无习惯</p>}</section>
  <p className="muted small">专注按开始日期归属；净任务积分不扣除兑换支出。重新安排只改变计划日期及重复锚点，固定提醒不移动，相对提醒随锚点更新。</p>
  </>}</div>}</>}{(saved.error||snapshotMessage)&&<p role="status" className="muted small">{saved.error||snapshotMessage}</p>}<div className="review-footer">{snapshot?<button className="secondary" onClick={()=>{if(!confirm('删除这份本机回顾快照？原任务不会改变。'))return;try{setSaved({rows:deleteSnapshot(storage,snapshot.id),error:''});setSnapshotId('');setSnapshotMessage('已删除快照')}catch(e){setSnapshotMessage(e.message)}}}>删除快照</button>:<button className="secondary" disabled={!!saved.error||!ready||!r||!visual} onClick={()=>{if(!canLeave()||!ready||!r||!visual)return;try{const rows=saveSnapshot(storage,r,mode,new Date(),visual);setSaved({rows,error:''});setSnapshotId(rows[0].id);setRawReport(false);setCompareId('');setSnapshotMessage('已保存本机快照')}catch(e){setSnapshotMessage(e.message)}}}>保存快照</button>}<button className="primary" disabled={!snapshot&&(!ready||!r||!visual)} onClick={exportMd}><Download size={16}/> 导出 Markdown</button></div>
 {page&&(snapshot||ready&&r&&visual)&&createPortal(<article className="todo-print-report"><header><span>TODO · 工作空间回顾</span><small>{snapshot?'保存于 '+new Date(snapshot.savedAt).toLocaleString('zh-CN'):'实时报告 · '+today}</small></header><div className="markdown-preview"><MarkdownPreview value={snapshot?snapshot.markdown:reviewMarkdown(r)}/></div>{(snapshot?snapshot.visual:visual)&&<>{!snapshot&&<ReviewInsights insights={visual.insights} print/>}<ReviewVisual visual={snapshot?snapshot.visual:visual}/></>}</article>,document.body)}
 </WorkspaceSurface>;
}
