import {TIMELINE_DISPLAY_OPTIONS} from '../core/timeline-view-presets.js';
import {projectOverview} from '../core/timeline-overview.js';
import TimelineViewPresets from './TimelineViewPresets.jsx';
import TimelineOverview from './TimelineOverview.jsx';
import {projectRisks,RISK_LABELS} from '../core/timeline-risk.js';
import TimelineRisk from './TimelineRisk.jsx';
import {analyzeCPM} from '../core/timeline-cpm.js';
import TimelineCPM,{TimelineCPMDetails} from './TimelineCPM.jsx';
import {projectPhases,phaseKey,groupTimelineRows,milestoneProjection,milestoneSummary} from '../core/timeline-phases.js';
import {MilestoneManager,PhaseSummary} from './TimelineMilestones.jsx';
import {timelineDependencies,timelineEdgeSelection} from '../core/timeline-dependencies.js';
import {TimelineDependencyLines,TimelineRelationDetails} from './TimelineDependencies.jsx';
import React,{useMemo,useState,useRef,useLayoutEffect,useEffect} from 'react';
import {ChevronLeft,ChevronRight,CalendarDays,ZoomIn,ZoomOut,Pencil,Link2,Diamond} from 'lucide-react';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {DateControl} from './DatePicker.jsx';
import {CheckInput,Segmented} from '../design-system/Controls.jsx';
import {calendarDaysBetween,periodDays} from '../core/task-period.ts';
import {timelinePeriodEditable,timelinePeriodSnapshot,timelinePeriodDraft} from '../core/timeline-edit.js';
import {useTimelineDrag} from './useTimelineDrag.js';
import TimelinePeriodDialog from './TimelinePeriodDialog.jsx';
import {sameRecord} from '../core/record-equality.ts';
import {shiftDay} from '../core/domain.js';
import {timelineWindow,timelineProjection,timelinePage,readTimelinePreferences,normalizeTimelinePreferences,TIMELINE_PREFS_KEY,TIMELINE_SCALES,timelineDayWidth,timelineStartFor,timelineAnchor,timelineScrollFor,timelineTicks} from '../core/project-timeline.js';
import './project-timeline.css';

function Pager({page,onChange,label}){
 return page.pages>1&&<nav className="timeline-pagination" aria-label={label}><button type="button" className="secondary compact" aria-label={label+'上一页'} disabled={page.index===0} onClick={()=>onChange(page.index-1)}><ChevronLeft size={15}/></button><span>{page.index+1} / {page.pages} 页</span><button type="button" className="secondary compact" aria-label={label+'下一页'} disabled={page.index>=page.pages-1} onClick={()=>onChange(page.index+1)}><ChevronRight size={15}/></button></nav>;
}
export default function ProjectTimeline({data,today,select,selected,showPeriods,showProgress,storage,compact,blocked,onPeriodChange,source=null}){
 const [prefs,setPrefs]=useState(()=>readTimelinePreferences(storage)),[prefsError,setPrefsError]=useState(false);
 const [start,setStart]=useState(()=>timelineStartFor(shiftDay(today,-7),prefs.scale)||today),[listId,setListId]=useState(''),[page,setPage]=useState(0),[unPage,setUnPage]=useState(0);
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(null),[periodOpen,setPeriodOpen]=useState(false),[periodSession,setPeriodSession]=useState(0),[receipt,setReceipt]=useState(null),[notice,setNotice]=useState('');
 const [relationFocus,setRelationFocus]=useState(null),[milestoneDraft,setMilestoneDraft]=useState(null),[milestoneOpen,setMilestoneOpen]=useState(false),[milestoneSession,setMilestoneSession]=useState(0);
 const milestoneTrigger=useRef(null),milestoneToggle=useRef(null),dialogState=useRef(null);dialogState.current={periodOpen,periodSession,milestoneOpen,milestoneSession};
 const openMilestone=(taskId,date,trigger)=>{milestoneTrigger.current=trigger;setMilestoneSession(n=>n+1);setMilestoneDraft({taskId,date});setMilestoneOpen(true)};
 const restoreMilestoneFocus=()=>{const trigger=milestoneTrigger.current,settings=milestoneToggle.current?.closest('details');(trigger?.isConnected?trigger:settings?.open?milestoneToggle.current?.querySelector('input'):settings?.querySelector('summary'))?.focus()};
 const scroll=useRef(null),restoreAnchor=useRef(null),editToggle=useRef(null),focusTask=useRef(null),lastSaved=useRef(null),scope=source?source.scope??'':data.lists.some(l=>l.id===listId)?listId:'';
 const complete=!source||source.complete,relationsReady=complete&&(!source||source.relationsReady),cpmReady=complete&&(!source||source.dependenciesComplete),riskReady=complete&&(!source||source.dependenciesComplete&&source.progressComplete);
 const completed=prefs.completed;
 const days=TIMELINE_SCALES[prefs.scale].days,width=timelineDayWidth(prefs);
 const window=useMemo(()=>timelineWindow(timelineStartFor(start,prefs.scale),days),[start,prefs.scale,days]);
 const canEdit=showPeriods&&!!onPeriodChange&&!blocked&&editing;
 const drag=useTimelineDrag({scroll,width,enabled:canEdit&&!draft,onDrop:next=>{focusTask.current=next.id;setPeriodSession(n=>n+1);setDraft(next);setPeriodOpen(true)}});
 const openPeriod=t=>{if(!canEdit||!timelinePeriodEditable(t))return;focusTask.current=t.id;setPeriodSession(n=>n+1);setDraft({id:t.id,expected:timelinePeriodSnapshot(t),period:timelinePeriodDraft(t,today)});setPeriodOpen(true)};
 const restoreFocus=()=>{const row=Array.from(scroll.current?.querySelectorAll('[data-timeline-edit]')||[]).find(el=>el.dataset.timelineEdit===focusTask.current);(row||editToggle.current)?.focus()};
 const savingPeriod=useRef(false);
 const savePeriod=(id,period,expected)=>{if(!canEdit||savingPeriod.current)return;
  if(source){savingPeriod.current=true;void Promise.resolve(onPeriodChange(id,period,expected)).then(ok=>{if(ok){setNotice('周期已保存到本机，待同步确认。');setPeriodOpen(false)}else setNotice('周期未保存，请重新编辑。')}).finally(()=>{savingPeriod.current=false});return}
  onPeriodChange(id,period,expected);setReceipt({id,period});setPeriodOpen(false)};
 useEffect(()=>{const matches=r=>sameRecord(data.tasks.find(t=>t.id===r.id)?.taskPeriod,r.period);if(receipt){const ok=matches(receipt);lastSaved.current=ok?receipt:null;setNotice(ok?'周期已更新，可使用撤销恢复。':'未确认修改，任务可能已变化。');setReceipt(null)}else if(lastSaved.current&&!matches(lastSaved.current)){lastSaved.current=null;setNotice('')}},[receipt,data.tasks]);
 useEffect(()=>{if(!showPeriods||blocked)setEditing(false)},[showPeriods,blocked]);
 useEffect(()=>{if(!canEdit){setPeriodOpen(false);setDraft(null)}if(!prefs.showMilestones||canEdit){setMilestoneOpen(false);setMilestoneDraft(null)}},[canEdit,prefs.showMilestones]);
 const ticks=useMemo(()=>timelineTicks(window,prefs.scale,today),[window,prefs.scale,today]);
 useLayoutEffect(()=>{const anchor=restoreAnchor.current;restoreAnchor.current=null;if(anchor&&scroll.current)scroll.current.scrollLeft=timelineScrollFor(window,anchor,width)},[window,width]);
 const result=useMemo(()=>timelineProjection(data.tasks,window,{listId:scope,completed,periods:showPeriods,progress:showProgress}),[data.tasks,window,scope,completed,showPeriods,showProgress]);
 const phases=useMemo(()=>prefs.phases&&complete?projectPhases(data.tasks,data.lists,{scope,periods:showPeriods,progress:showProgress}):[],[prefs.phases,complete,data.tasks,data.lists,scope,showPeriods,showProgress]);
 const ordered=useMemo(()=>prefs.phases?groupTimelineRows(result.rows,phases,data.lists):result.rows,[prefs.phases,result.rows,phases,data.lists]);
 const marks=useMemo(()=>prefs.showMilestones?milestoneProjection(prefs.milestones,data.tasks,window,{scope,completed,today}):[],[prefs.showMilestones,prefs.milestones,data.tasks,window,scope,completed,today]);
 const milestoneReport=useMemo(()=>prefs.showMilestones&&complete?milestoneSummary(prefs.milestones,data.tasks,{scope,today}):null,[prefs.showMilestones,prefs.milestones,complete,data.tasks,scope,today]);
 const markMap=useMemo(()=>new Map(prefs.milestones.map(m=>[m.taskId,m])),[prefs.milestones]);
 const visible=useMemo(()=>timelinePage(ordered,page),[ordered,page]),unscheduled=timelinePage(result.unscheduled,unPage),lists=new Map(data.lists.map(l=>[l.id,l]));
 const cpm=useMemo(()=>prefs.cpm&&!canEdit&&cpmReady?analyzeCPM(data.tasks,{scope,periods:showPeriods,assumeOneDay:prefs.cpmAssumeOneDay}):null,[prefs.cpm,prefs.cpmAssumeOneDay,canEdit,cpmReady,data.tasks,scope,showPeriods]);
 const [riskMinute,setRiskMinute]=useState(()=>Math.floor(Date.now()/60000));
 useEffect(()=>{if(!prefs.risk)return;const tick=()=>setRiskMinute(Math.floor(Date.now()/60000));tick();const timer=setInterval(tick,15000);globalThis.addEventListener('focus',tick);return()=>{clearInterval(timer);globalThis.removeEventListener('focus',tick)}},[prefs.risk]);
 const risk=useMemo(()=>prefs.risk&&!canEdit&&riskReady?projectRisks(data.tasks,{scope,periods:showPeriods,progress:showProgress,marks:prefs.showMilestones?prefs.milestones:[],criticalIds:cpm?.criticalIds,now:new Date(riskMinute*60000)}):null,[prefs.risk,prefs.showMilestones,prefs.milestones,canEdit,riskReady,data.tasks,scope,showPeriods,showProgress,cpm,riskMinute,today]);
 const riskMap=useMemo(()=>new Map(risk?.rows.map(r=>[r.task.id,r])||[]),[risk]);
 const overview=useMemo(()=>prefs.overview&&complete?projectOverview(data.tasks,{scope,progress:showProgress}):null,[prefs.overview,complete,data.tasks,scope,showProgress]);
 const showRelations=prefs.dependencies&&!canEdit&&relationsReady;
 const graph=useMemo(()=>showRelations?timelineDependencies(data.tasks,result.rows,visible.rows,{periods:showPeriods}):null,[showRelations,data.tasks,result.rows,visible.rows,showPeriods]);
 const hasIncident=id=>{const row=graph?.incidents.get(id);return !!(row&&(row.incoming.length||row.outgoing.length))};
 const focusId=hasIncident(relationFocus)?relationFocus:hasIncident(selected)?selected:null;
 const clearRelations=()=>setRelationFocus('all');
 const actualFocus=relationFocus==='all'?null:focusId;
 const relationTask=actualFocus?visible.rows.find(r=>r.task.id===actualFocus)?.task:null;
 const actualEdges=useMemo(()=>graph?timelineEdgeSelection(graph,actualFocus):null,[graph,actualFocus]);
 const changeStart=v=>{if(!timelineWindow(v,days))return;drag.cancel();restoreAnchor.current=null;setStart(v);setPage(0);if(scroll.current)scroll.current.scrollLeft=0};
 const changePreferences=patch=>{
  const next=normalizeTimelinePreferences({...prefs,...patch});
  if(sameRecord(next,prefs))return true;drag.cancel();
  const anchor=timelineAnchor(window,scroll.current?.scrollLeft||0,width);
  try{storage.setItem(TIMELINE_PREFS_KEY,JSON.stringify(next));setPrefsError(false)}catch{setPrefsError(true);return false}
  if(next.scale!==prefs.scale||next.zoom!==prefs.zoom)restoreAnchor.current=anchor;
  if(next.phases!==prefs.phases||next.completed!==prefs.completed)setPage(0);
  if(next.completed!==prefs.completed)setUnPage(0);
  if(next.dependencies!==prefs.dependencies)setRelationFocus(null);
  if(!next.showMilestones){setMilestoneOpen(false);setMilestoneDraft(null)}
  if(next.scale!==prefs.scale){setStart(timelineStartFor(anchor.date,next.scale));setPage(0)}
  setPrefs(next);return true;
 };
 const move=delta=>changeStart(shiftDay(window.start,delta*days));
 const changeScope=v=>{drag.cancel();if(source)source.onScopeChange(v);else setListId(v);setPage(0);setUnPage(0)};
 return <div className="project-timeline">
 <div className="timeline-toolbar">
 <SmartSelect aria-label="时间线清单" value={scope} onValueChange={changeScope}><SelectOption value="">全部清单</SelectOption>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect>
 <div className="timeline-date-nav"><button type="button" className="icon-button" aria-label="上一时间段" disabled={!timelineWindow(shiftDay(window.start,-days),days)} onClick={()=>move(-1)}><ChevronLeft size={18}/></button><DateControl label="时间线开始日期" value={window.start} onChange={changeStart}/><button type="button" className="icon-button" aria-label="下一时间段" disabled={!timelineWindow(shiftDay(window.start,days),days)} onClick={()=>move(1)}><ChevronRight size={18}/></button><button type="button" className="secondary compact" onClick={()=>changeStart(timelineStartFor(today,prefs.scale))}>今天</button></div>
 <label className="custom-field-choice timeline-completed"><CheckInput checked={completed} onChange={e=>changePreferences({completed:e.target.checked})}/>显示已完成</label>
 </div>
 <div className="timeline-scale-toolbar">
 <Segmented label="时间线尺度" options={[{value:'day',label:'日'},{value:'week',label:'周'},{value:'month',label:'月'}]} value={prefs.scale} onValueChange={scale=>changePreferences({scale})}/>
 <div className="timeline-zoom"><button className="icon-button" type="button" aria-label="缩小时间线" disabled={prefs.zoom<=60} onClick={()=>changePreferences({zoom:prefs.zoom-10})}><ZoomOut size={16}/></button><input type="range" min="60" max="160" step="1" value={prefs.zoom} aria-label="时间线缩放" aria-valuetext={prefs.zoom+'%'} onChange={e=>changePreferences({zoom:Number(e.target.value)})}/><button className="icon-button" type="button" aria-label="放大时间线" disabled={prefs.zoom>=160} onClick={()=>changePreferences({zoom:prefs.zoom+10})}><ZoomIn size={16}/></button><button type="button" className="secondary compact timeline-zoom-value" aria-label="重置时间线缩放" onClick={()=>changePreferences({zoom:100})}>{prefs.zoom}%</button></div>
 {showPeriods&&onPeriodChange&&<button type="button" ref={editToggle} className="secondary compact timeline-edit-toggle" aria-pressed={canEdit} disabled={blocked} onClick={()=>{drag.cancel();setEditing(v=>!v);setNotice('')}}><Pencil size={15}/>{canEdit?'退出周期编辑':'编辑周期'}</button>}<TimelineViewPresets prefs={prefs} compact={compact} onChange={changePreferences}/>
 <details className="timeline-display-settings"><summary>显示选项 · {TIMELINE_DISPLAY_OPTIONS.filter(([k])=>prefs[k]).length} 项开启</summary><div>{TIMELINE_DISPLAY_OPTIONS.map(([k,label])=><label key={k} ref={k==='showMilestones'?milestoneToggle:undefined} className="custom-field-choice"><CheckInput checked={prefs[k]} onChange={e=>changePreferences({[k]:e.target.checked})}/>{label}</label>)}</div></details>{prefsError&&<small role="alert">显示设置保存失败，原配置未改变</small>}
 </div>
 {canEdit&&<p className={drag.preview?'timeline-drag-status':'muted small timeline-edit-hint'} role="status">{drag.preview?(drag.preview.period?drag.preview.period.start+' → '+drag.preview.period.end+' · '+periodDays(drag.preview.period)+' 天':'周期超出有效范围'):'拖动已有周期条或两端，松开后确认日期；也可点击任务旁的编辑按钮。单日计划不直接拖动。'}</p>}{notice&&<p role="status" className="muted small">{notice}</p>}
 {source&&<p className="muted small" role="status">{source.loading?'正在读取本机任务…':!complete?'读取预算已达上限，当前仅展示已读取任务；全量统计、阶段、风险与关键路径暂停。请选择较小清单。':!source.relationsReady?'当前清单读取完整，跨清单的后续依赖未读取；依赖连线暂停。':'本机任务已完整读取；尚未同步到本机的远端数据不计入。'}{source.progressComplete?'':' 部分检查清单进度未完整读取，不估算其进度；风险分析暂停。'}{!source.dependenciesComplete?' 前置依赖读取未完整，关键路径及风险分析暂停。':''}{source.catalogMore?' 清单选择器仅显示首批与已读取任务涉及的清单。':''}</p>}
 <div className="timeline-summary" role="status"><span>{window.start} — {window.end} · {days} 天</span><span>{!complete?'已读取：':''}{result.rows.length} 项在范围内 · {result.outside} 项在范围外 · {result.unscheduled.length} 项未安排</span></div>
 <div className="timeline-legend">{showPeriods&&<span><i className="timeline-legend-period"/>任务周期</span>}<span><i className="timeline-legend-plan"/>计划日期</span>{showProgress&&<span><i className="timeline-legend-progress"/>已记录进度</span>}<small className="muted">{showPeriods?'优先显示任务周期；未设置时显示计划日期。':'当前仅显示计划日期；周期功能未启用。'} 截止期限不作为执行周期。{prefs.scale==='week'?' 周刻度显示每段起始日。':''}</small></div>
 {prefs.dependencies&&canEdit&&<small className="muted">周期编辑期间暂停依赖连线，退出编辑后恢复。</small>}
 {actualEdges&&<div className="timeline-dependency-summary" role="status"><span>{actualFocus?'直接关联':'当前页'} · {actualEdges.total} 条可连线 · {actualEdges.hidden} 条关联在当前页外{actualEdges.omitted?' · 另有 '+actualEdges.omitted+' 条连线未绘制':''}</span><span>实线：依赖 · 虚线：计划日期冲突</span>{actualFocus&&<button type="button" className="secondary compact" onClick={clearRelations}>显示全部</button>}</div>}
 {overview&&<TimelineOverview overview={overview} scopeName={lists.get(scope)?.name} showProgress={showProgress} risk={risk}/>}
 {prefs.cpm&&canEdit&&<small className="muted">周期编辑期间暂停关键路径分析，退出后重新计算。</small>}
 {cpm&&<TimelineCPM key={'cpm-summary:'+scope} analysis={cpm} scopeName={lists.get(scope)?.name} assumeOneDay={prefs.cpmAssumeOneDay} onAssumption={cpmAssumeOneDay=>changePreferences({cpmAssumeOneDay})} select={select}/>}
 {prefs.risk&&canEdit&&<small className="muted">周期编辑期间暂停风险分析。</small>}
 {risk&&<TimelineRisk key={'risk:'+scope} analysis={risk} scopeName={lists.get(scope)?.name} select={select} cpmReady={cpm?.state==='ready'} usesMilestones={prefs.showMilestones}/>}
 {prefs.phases&&complete&&<details className="timeline-unscheduled timeline-phase-overview"><summary>阶段概览 · {phases.length} 组</summary><small className="muted">按已有清单分组统计全部待办和已完成任务（含当前范围外及未安排），不含跳过和回收站。完成率按任务数（阶段条填充表示完成率，不是连续工时）；记录进度均值仅统计有进度的任务。</small><div>{phases.map(p=><PhaseSummary key={p.key} phase={p} showProgress={showProgress}/>)}</div></details>}
 {milestoneReport&&<details className="timeline-unscheduled"><summary>里程碑交付概览 · {milestoneReport.total} 项</summary><small className="muted">按当前本机标记与当前任务完成日期对照，不受时间窗影响，不是历史交付承诺。未读取或不可用的标记 {milestoneReport.unavailable} 项；不计入汇总。</small>
 <div className="timeline-cpm-metrics">{[['按期完成','onTime'],['延期完成','late'],['完成日期未知','completedUnknown'],['已逾期','overdue'],['今日到期','today'],['未来节点','upcoming']].map(([label,k])=><div key={k}><small>{label}</small><strong>{milestoneReport.counts[k]}</strong></div>)}</div>
 <div>{milestoneReport.rows.map(r=><div className="record-row" key={r.taskId}><button type="button" className="text-link" onClick={()=>select(r.taskId)}>{r.task.title}</button><small>{r.date} · {{onTime:'按期完成',late:'延期完成',completedUnknown:'完成日期未知',overdue:'已逾期',today:'今日到期',upcoming:'未来节点'}[r.state]}{r.completedDay?' · 完成于 '+r.completedDay:''}</small></div>)}</div></details>}
 {prefs.showMilestones&&<div className="timeline-dependency-summary" role="status"><span>{!complete?'已读取':'当前范围'} {marks.length} 个里程碑 · {marks.filter(m=>m.state==='overdue').length} 个日期已过且任务未完成</span><span>菱形：本机交付日期标记</span></div>}
 <div className="timeline-scroll" ref={scroll} data-scale={prefs.scale} data-window-start={window.start} data-day-width={width} style={{'--timeline-day-width':width+'px'}} tabIndex={0} role="region" aria-label="项目甘特时间线，可横向滚动">
 <div className="timeline-grid" data-dependencies={showRelations||undefined} style={{'--timeline-days':window.days}}>
 <div className="timeline-row timeline-header"><div className="timeline-name timeline-header-name">任务</div>{ticks.map(t=><div key={t.key} className="timeline-date" data-today={t.today||undefined} data-weekend={t.weekend||undefined} style={{gridColumn:(t.offset+2)+' / span '+t.length}} aria-label={t.start+' 至 '+t.end} title={t.start+' — '+t.end}>{prefs.scale==='day'?<><small>{t.start.slice(5,7)}月</small><span>{Number(t.start.slice(8))}</span></>:prefs.scale==='week'?<span>{Number(t.start.slice(5,7))}/{Number(t.start.slice(8))}</span>:<span>{t.length*width>=90?t.start.slice(0,4)+'年':''}{Number(t.start.slice(5,7))}月</span>}</div>)}</div>
 {visible.rows.map((r,index)=>{const group=prefs.phases&&phases.find(p=>p.key===phaseKey(r.task,data.lists));const groupStart=group&&(index===0||phaseKey(visible.rows[index-1].task,data.lists)!==group.key);const phaseStart=groupStart&&group.start&&calendarDaysBetween(window.start,group.start<window.start?window.start:group.start),phaseEnd=groupStart&&group.end&&calendarDaysBetween(window.start,group.end>window.end?window.end:group.end);const critical=cpm?.criticalIds.has(r.task.id),riskLevel=riskMap.get(r.task.id)?.level,riskAlert=riskLevel==='high'||riskLevel==='watch';const incident=graph?.incidents.get(r.task.id),hasRelations=!!(incident&&(incident.incoming.length||incident.outgoing.length));const editable=canEdit&&timelinePeriodEditable(r.task),movable=editable&&r.kind==='period'&&r.length*width>=28,resize=movable&&r.length*width>=80;const ghost=drag.preview?.id===r.task.id&&drag.preview.period;const gs=ghost&&calendarDaysBetween(window.start,ghost.start<window.start?window.start:ghost.start),ge=ghost&&calendarDaysBetween(window.start,ghost.end>window.end?window.end:ghost.end);return <React.Fragment key={r.task.id}>{groupStart&&<div className="timeline-row timeline-phase-row"><div className="timeline-name" title={group.label}><strong>{group.label}</strong><small>{group.completed}/{group.total} 项完成 · {group.completion}%</small></div>{Number.isInteger(phaseStart)&&Number.isInteger(phaseEnd)&&phaseEnd>=phaseStart&&<div className="timeline-phase-span" style={{gridColumn:(phaseStart+2)+' / span '+(phaseEnd-phaseStart+1)}} title={group.start+' — '+group.end} aria-label={group.label+' 计划日期范围 '+group.start+' 至 '+group.end}><span style={{width:group.completion+'%'}}/></div>}</div>}<div className="timeline-row" data-timeline-task={r.task.id} data-critical={critical||undefined} data-risk-level={riskAlert?riskLevel:undefined} data-selected={selected===r.task.id||undefined} data-drag-preview={drag.preview?.id===r.task.id||undefined} data-relation-focus={actualFocus===r.task.id||undefined} data-dependency-blocked={!!incident?.blocked||undefined}>
 <div className="timeline-name" data-editable={editable||hasRelations||prefs.showMilestones&&!canEdit||undefined} data-dual-actions={hasRelations&&prefs.showMilestones&&!canEdit||undefined}><button className="timeline-task-name" type="button" aria-label={'查看任务 '+r.task.title} onClick={()=>select(r.task.id)}><span>{r.task.title}</span><small>{lists.get(r.task.listId)?.name||'未归属清单'}{critical?' · 关键':''}{riskAlert?' · '+RISK_LABELS[riskLevel]:''}{r.length*width<34&&r.progress!==null?' · '+r.progress+'%':''}</small></button>{hasRelations&&<button type="button" className="icon-button timeline-relation-button" aria-label={'查看依赖 '+r.task.title} aria-description={incident.blocked?'等待 '+incident.blocked+' 项前置任务'+(incident.conflicts?'，'+incident.conflicts+' 项日期冲突':''):incident.hidden?incident.hidden+' 项页外关联':undefined} aria-pressed={actualFocus===r.task.id} title={(incident.blocked?'等待 '+incident.blocked+' 项前置 · ':'')+(incident.conflicts?incident.conflicts+' 项日期冲突 · ':'')+(incident.hidden?incident.hidden+' 项页外关联 · ':'')+'查看直接依赖'} onClick={()=>setRelationFocus(actualFocus===r.task.id?'all':r.task.id)}><Link2 size={15}/>{!!(incident.blocked||incident.conflicts)&&<span aria-label={incident.conflicts?'日期冲突':'前置未完成'}>!</span>}</button>}{prefs.showMilestones&&!canEdit&&<button type="button" className="icon-button timeline-milestone-button" aria-label={'设置里程碑 '+r.task.title} aria-pressed={markMap.has(r.task.id)} onClick={e=>openMilestone(r.task.id,markMap.get(r.task.id)?.date||r.end,e.currentTarget)}><Diamond size={14}/></button>}{editable&&<button type="button" className="icon-button timeline-edit-button" data-timeline-edit={r.task.id} aria-label={'编辑周期 '+r.task.title} onClick={()=>openPeriod(r.task)}><Pencil size={14}/></button>}</div>
 <div className="timeline-track" aria-hidden="true">{ticks.map(t=><span key={t.key} style={{gridColumn:(t.offset+1)+' / span '+t.length}} data-weekend={t.weekend||undefined}/>)}{window.dates.includes(today)&&<i className="timeline-today-marker" style={{gridColumn:(window.dates.indexOf(today)+1)}}/>}</div>
 <button type="button" className={'timeline-bar timeline-bar-'+r.kind} data-timeline-bar={r.task.id} data-movable={movable||undefined} {...drag.handlers(r.task,'move',movable)} data-narrow={r.length*width<34||undefined} data-clipped-start={r.clippedStart||undefined} data-clipped-end={r.clippedEnd||undefined} style={{gridColumn:(r.offset+2)+' / span '+r.length}} aria-label={r.task.title+(critical?' · 关键任务':'')+(riskAlert?' · '+RISK_LABELS[riskLevel]:'')+' · '+r.start+(r.end===r.start?'':' 至 '+r.end)+(r.progress===null?'':' · 进度 '+r.progress+'%')} title={r.task.title+' · '+r.start+' — '+r.end+(r.progress===null?'':' · '+r.progress+'%')} onClick={e=>{if(drag.consumeClick(e))return;if(editable)openPeriod(r.task);else select(r.task.id)}}>
 {r.progress!==null&&<span className="timeline-progress-fill" style={{width:r.progress+'%'}}/>}{r.length*width>=34&&<span className="timeline-bar-text">{r.progress!==null?r.progress+'%':r.kind==='plan'?'计划':'周期'}</span>}
 </button>
 {resize&&!r.clippedStart&&<button type="button" className="timeline-resize timeline-resize-start" style={{gridColumn:r.offset+2}} aria-label={'调整开始日期 '+r.task.title} {...drag.handlers(r.task,'start',true)} onClick={e=>{if(!drag.consumeClick(e))openPeriod(r.task)}}/>}
 {resize&&!r.clippedEnd&&<button type="button" className="timeline-resize timeline-resize-end" style={{gridColumn:r.offset+r.length+1}} aria-label={'调整结束日期 '+r.task.title} {...drag.handlers(r.task,'end',true)} onClick={e=>{if(!drag.consumeClick(e))openPeriod(r.task)}}/>}
 {ghost&&ge>=gs&&<div aria-hidden="true" className="timeline-ghost" style={{gridColumn:(gs+2)+' / span '+(ge-gs+1)}}/>}
 </div></React.Fragment>})}
 {marks.length>0&&<div className="timeline-row timeline-phase-row"><div className="timeline-name">交付里程碑</div><div className="timeline-phase-count">独立日期 · {marks.length} 项</div></div>}{marks.map(m=><div className="timeline-row timeline-milestone-row" data-milestone-task={m.taskId} key={m.taskId}><div className="timeline-name"><button type="button" className="timeline-task-name" aria-label={'查看里程碑任务 '+m.task.title} onClick={()=>select(m.taskId)}><span>{m.task.title}</span><small>{m.state==='overdue'?'节点已过 · 未完成':m.state==='completed'?'任务已完成':m.state==='today'?'今日节点':'里程碑'}</small></button></div><div className="timeline-track" aria-hidden="true">{ticks.map(t=><span key={t.key} style={{gridColumn:(t.offset+1)+' / span '+t.length}} data-weekend={t.weekend||undefined}/>)}{window.dates.includes(today)&&<i className="timeline-today-marker" style={{gridColumn:(window.dates.indexOf(today)+1)}}/>}</div><button type="button" className="timeline-milestone-marker" data-milestone-state={m.state} style={{gridColumn:m.offset+2}} aria-label={m.task.title+' 里程碑 '+m.date} title={m.date} onClick={e=>openMilestone(m.taskId,m.date,e.currentTarget)}><Diamond size={16}/></button></div>)}
 {!visible.rows.length&&!marks.length&&<div className="timeline-empty"><CalendarDays size={22}/><span>{complete?'当前时间段没有任务':'已读取数据中无匹配任务'}</span><small>切换清单或日期范围，未安排任务见下方。</small></div>}
 {actualEdges&&<TimelineDependencyLines lines={actualEdges.lines} criticalEdges={cpm?.criticalEdges} geometry={window.start+'|'+width+'|'+visible.index}/>}
 </div></div>
 {actualFocus&&<TimelineRelationDetails task={relationTask} incident={graph.incidents.get(actualFocus)} select={select} onClear={clearRelations}/>}
 <Pager page={visible} onChange={setPage} label="时间线任务"/>
 {cpm?.state==='ready'&&<TimelineCPMDetails key={'cpm-detail:'+scope} analysis={cpm} select={select}/>}
 {result.unscheduled.length>0&&<details className="timeline-unscheduled"><summary>未安排任务 · {result.unscheduled.length} 项</summary><div>{unscheduled.rows.map(t=><div className="timeline-unplanned-row" key={t.id}><button type="button" className="secondary timeline-unplanned-task" onClick={()=>select(t.id)}><span>{t.title}</span><small>{lists.get(t.listId)?.name||'未归属清单'}</small></button>{canEdit&&timelinePeriodEditable(t)&&<button type="button" className="icon-button timeline-edit-button" data-timeline-edit={t.id} aria-label={'编辑周期 '+t.title} onClick={()=>openPeriod(t)}><Pencil size={14}/></button>}{prefs.showMilestones&&!canEdit&&<button type="button" className="icon-button timeline-milestone-button" aria-label={'设置里程碑 '+t.title} aria-pressed={markMap.has(t.id)} onClick={e=>openMilestone(t.id,markMap.get(t.id)?.date||today,e.currentTarget)}><Diamond size={14}/></button>}</div>)}</div><Pager page={unscheduled} onChange={setUnPage} label="未安排任务"/></details>}
 {prefs.showMilestones&&!canEdit&&<MilestoneManager missingLabel={source?'原任务未读取或已不可用':undefined} marks={prefs.milestones} tasks={data.tasks} scope={scope} today={today} compact={compact} draft={milestoneDraft} open={milestoneOpen} session={milestoneSession} onExited={()=>{if(!dialogState.current.milestoneOpen&&dialogState.current.milestoneSession===milestoneSession)setMilestoneDraft(null)}} onClose={()=>setMilestoneOpen(false)} onOpen={openMilestone} onRestoreFocus={restoreMilestoneFocus} onChange={milestones=>changePreferences({milestones})}/>}
 {draft&&canEdit&&<TimelinePeriodDialog key={periodSession} open={periodOpen} onExited={()=>{if(!dialogState.current.periodOpen&&dialogState.current.periodSession===periodSession)setDraft(null)}} draft={draft} task={data.tasks.find(t=>t.id===draft.id)} blocked={!canEdit} compact={compact} onClose={()=>setPeriodOpen(false)} onApply={savePeriod} onRestoreFocus={restoreFocus}/>}
 </div>;
}
