import React,{useEffect,useState} from 'react';
import {DateControl} from '../../components/DatePicker.jsx';
import {NumberField} from '../../ui.jsx';
import {shiftDay} from '../../core/domain.js';
import {DurationForecast} from './DurationForecast.jsx';
import {WorkspaceMetrics} from './WorkspaceMetrics.jsx';

const PAGE_SIZE=50;
// Only publish a result belonging to the current request. Readiness changes
// at the same view version must also invalidate the previously published page.
function useEvidenceRead(source,kind,date,estimate,cursor,enabled){
 const {app,version,today,zone,scope}=source;
 const [attempt,retry]=useState(0),[result,setResult]=useState(null);
 useEffect(()=>{
  if(!enabled)return;
  let active=true,serial=0,previous;
  const controller=new AbortController(),request={app,version,today,zone,scope,kind,date,estimate,cursor,attempt};
  const stamp=flags=>kind==='forecast'?String(flags[10]):String(flags[10])+':'+String(flags[scope===null?8:7]);
  const wake=()=>{const n=++serial;void app.indexMaintenanceStatus().then(flags=>{
   if(!active||n!==serial)return;
   const next=stamp(flags);
   if(previous!==undefined&&next!==previous){previous=next;retry(v=>v+1)}
  },()=>{})};
  const off=app.subscribe(wake);
  const load=async()=>{
   previous=stamp(await app.indexMaintenanceStatus());if(!active)return;
   const model=kind==='forecast'?await app.durationEvidence(today,zone,version,estimate,controller.signal,scope):await app.activityDrillPage(today,date,zone,version,kind,PAGE_SIZE,cursor,controller.signal,scope);
   if(!active)return;
   if(model&&(model.viewVersion!==version||model.zone!==zone||model.scopeListId!==scope||(kind==='forecast'?model.today!==today||!model.unavailable&&model.estimate!==estimate:model.date!==date||model.kind!==kind)))throw Error('统计证据范围不一致');
   setResult({request,model});
  };
  load().catch(e=>{if(active)setResult({request,model:null,error:String(e)})}).finally(()=>{if(active)wake()});
  return()=>{active=false;controller.abort();off()};
 },[app,version,today,zone,scope,kind,date,estimate,cursor,attempt,enabled]);
 const r=result?.request,match=enabled&&r?.app===app&&r.version===version&&r.today===today&&r.zone===zone&&r.scope===scope&&r.kind===kind&&r.date===date&&r.estimate===estimate&&r.cursor===cursor&&r.attempt===attempt;
 return {result:match?result:null,reload:()=>retry(v=>v+1)};
}
function usePage(source,date,kind,enabled){
 const [cursor,setCursor]=useState(null),[page,setPage]=useState(1);
 const stale=!!cursor&&cursor.version!==source.version;
 const {result,reload}=useEvidenceRead(source,kind,date,0,cursor,enabled&&!stale);
 const model=result?.model;
 return {model,result,stale,page,reset:()=>{setCursor(null);setPage(1);reload()},next:()=>{if(model?.next){setCursor(model.next);setPage(n=>n+1)}}};
}
function RecordPage({state,kind,onOpen,blocked}){
 const {model,result,stale,page,reset,next}=state,task=kind==='task';
 const expired=stale||!!result?.error&&/cursor|view-changed/.test(result.error);
 return <section aria-label={task?'完成记录':'专注记录'}><h4>{task?'完成记录':'专注记录'}</h4>{expired?<p role="status">日期明细已变化，当前游标失效，请重新加载首页。</p>:result?.error?<p role="status">日期明细读取失败：{result.error}</p>:!result?<p role="status">正在读取日期明细…</p>:!model?<p role="status">日期明细尚未就绪、迁移处理中或已失效，后台维护完成后自动刷新。</p>:<>
 {model.rows.map(r=>task?<button className="secondary activity-task-link" key={r.id} disabled={blocked} onClick={()=>onOpen(r.id)}>{r.title}</button>:<div className="record-row" key={r.id}><span>{r.availableTask?<button type="button" className="text-link" disabled={blocked} aria-label={'查看专注关联任务 '+r.title} onClick={()=>onOpen(r.taskId)}>{r.title}</button>:r.title}</span><small>{Math.round(r.seconds/60)} 分钟</small></div>)}
 {!model.rows.length&&<p className="muted small">无{task?'完成':'专注'}记录</p>}
 <div className="workspace-actions"><small className="muted">第 {page} 页 · 共 {model.total} 项</small>{page>1&&<button className="secondary compact" disabled={blocked} onClick={reset}>返回首页</button>}{model.next&&<button className="secondary compact" disabled={blocked} onClick={next}>下一页</button>}</div>
 </>}{(expired||result?.error||result&&!model)&&<button className="secondary compact" disabled={blocked} onClick={reset}>重新加载首页</button>}</section>;
}
export function EvidenceDrill({source,date,onDate,onOpen,onOpenReport,hidden=false,blocked=false}){
 const task=usePage(source,date,'task',!hidden&&!blocked),focus=usePage(source,date,'focus',!hidden&&!blocked);
 const summary=task.model??focus.model;
 return <section className="stat-card activity-drill" data-analysis-section="activity" hidden={hidden} data-p3-drill="true"><div className="stat-card-heading"><h3>日期明细</h3><small className="muted">最近364天</small><DateControl label="统计钻取日期" value={date} required onChange={d=>{if(d&&d<=source.today&&d>=shiftDay(source.today,-363))onDate(d);else return '日期超出可统计范围'}}/>{onOpenReport&&<button className="secondary compact" onClick={()=>onOpenReport(date)}>查看当日回顾</button>}</div>
 {task.model&&summary?<WorkspaceMetrics variant="summary" label="当日活动概览" items={[{label:'完成任务',value:task.model.total},{label:'专注分钟',value:summary.focusMinutes}]}/>:<p className="muted small">当日活动总量暂不可用。</p>}
 <div className="activity-drill-grid"><RecordPage state={task} kind="task" onOpen={onOpen} blocked={blocked}/><RecordPage state={focus} kind="focus" onOpen={onOpen} blocked={blocked}/></div></section>;
}
const EMPTY_DATA={tasks:[],sessions:[],frozenEstimates:[]};
export function EvidenceForecast({source,blocked=false}){
 const [estimate,setEstimate]=useState(30);
 const {result,reload}=useEvidenceRead(source,'forecast',null,estimate,null,!blocked);
 const model=result?.model;
 return <div className="p3-forecast" data-p3-forecast="true">{model&&!model.unavailable?<DurationForecast data={EMPTY_DATA} today={source.today} list={source.scope??'all'} traceAvailable={false} partition={model} controlledEstimate={estimate} onEstimate={setEstimate}/>:<section className="stat-card duration-forecast" id="duration-forecast"><div className="stat-card-heading"><h3>效率趋势与时长参考</h3><small className="muted">近180天 · 当前清单范围</small></div><p role="status">{result?.error?'预测证据读取失败：'+result.error:model?.unavailable==='budget'?'预测证据超过安全读取预算，未生成不完整分位数或回测。':result?'预测证据尚未就绪、迁移处理中或已失效，后台维护完成后自动刷新。':'正在读取预测证据…'}</p><div className="forecast-input"><NumberField label="参考任务预计分钟" min={1} max={1440} value={estimate} onCommit={setEstimate} unit="分钟"/></div>{result&&<button className="secondary compact" disabled={blocked} onClick={reload}>重新读取预测证据</button>}</section>}</div>;
}
export function EvidenceOverview({source,selectedDay,onDay,onOpen,onOpenReport,blocked}){
 const [visited,setVisited]=useState(false);
 return <><EvidenceDrill key={source.scope+':'+source.zone+':'+selectedDay} source={source} date={selectedDay} onDate={onDay} onOpen={onOpen} onOpenReport={onOpenReport} blocked={blocked}/><details className="v3-forecast-disclosure" onToggle={e=>{if(e.currentTarget.open)setVisited(true)}}><summary>时长预测与回测</summary>{visited&&<EvidenceForecast source={source} blocked={blocked}/>}</details></>;
}
