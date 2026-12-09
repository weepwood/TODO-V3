import {useEffect,useState} from 'react';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {readPlannerPreferences} from '../../../core/planner-preferences.js';
import {defaultWeek,readWeek} from '../../../core/v3/weekly-planning.ts';
import type {ProjectForecastQuery} from '../../../core/v3/project-forecast.ts';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from './ui-preferences.ts';
type Model=Awaited<ReturnType<V3Application['projectForecast']>>;
type Props={app:V3Application;version:Cursor;scope:EntityId|null;today:string;zone:string;preferences:UiPreferences;disabled:boolean;onOpen:(id:EntityId)=>void};
const minutes=(n:number)=>Math.round(n*10)/10;
const stamp=(n:number|null)=>n===null?'无法给出完整交付日期':new Date(n).toLocaleString('zh-CN',{hour12:false});
export function ProjectForecastPanel({app,version,scope,today,zone,preferences,disabled,onOpen}:Props){
 const [open,setOpen]=useState(false),[days,setDays]=useState<14|30|90>(30),[reserve,setReserve]=useState(20),[historical,setHistorical]=useState(false),[request,setRequest]=useState<{app:V3Application;key:string;query:ProjectForecastQuery;now:number}|null>(null);
 const [result,setResult]=useState<{app:V3Application;key:string;now:number;model:Model|null;error:string}|null>(null),[prefError,setPrefError]=useState(''),[hasRun,setHasRun]=useState(false);
 const key=JSON.stringify([version,scope,today,zone,days,reserve,historical]);
 const requestKey=request?.app===app&&request.key===key?request:null;
 const live=result?.app===app&&result.key===key&&requestKey&&result.now===requestKey.now?result:null;
 useEffect(()=>{if(request&&!requestKey){setRequest(null);setResult(null)}setPrefError('')},[app,key]);
 useEffect(()=>{
  if(!open||!requestKey)return;const abort=new AbortController();
  app.projectForecast(requestKey.query,version,requestKey.now,abort.signal).then(model=>{if(!abort.signal.aborted)setResult({app,key,now:requestKey.now,model,error:''})},e=>{if(!abort.signal.aborted)setResult({app,key,now:requestKey.now,model:null,error:String(e?.message??e)})});
  return()=>abort.abort();
 },[app,key,requestKey,version,open]);
 const start=()=>{
  if(!scope||disabled)return;
  try{
   const hours=readPlannerPreferences(preferences),week=readWeek(preferences)??defaultWeek().map(r=>({...r,start:hours.workStart,end:hours.workEnd}));
   setHasRun(true);setPrefError('');setResult(null);setRequest({app,key,query:{listId:scope,date:today,zone,week,days,reserve,historical},now:Date.now()})
  }catch(e){setPrefError(String(e))}
 };
 const m=live?.model;
 return <details className="timeline-unscheduled" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>工作容量与交付预测</summary>
  <p className="muted small">只读情景模拟。从当前时刻开始，保留所有清单的定时时间块、定时日历和运行中专注预留，按本机工作周及剩余容量分配。全天日历不计为定时占用。请先选择时间线中的单个清单。</p>
  {!scope?<p className="muted small">选择项目清单后，可比较项目优先与全清单共同排程。</p>:<>
   <div className="workspace-actions">
    <V3Select aria-label="项目预测范围" value={String(days)} onValueChange={v=>setDays(Number(v) as 14|30|90)}><V3Option value="14">14 天</V3Option><V3Option value="30">30 天</V3Option><V3Option value="90">90 天</V3Option></V3Select>
    <V3Select aria-label="项目预测预留" value={String(reserve)} onValueChange={v=>setReserve(Number(v))}>{[0,10,20,30,40,50].map(n=><V3Option key={n} value={String(n)}>预留 {n}%</V3Option>)}</V3Select>
    <label className="compact-checkbox"><input type="checkbox" checked={historical} onChange={e=>setHistorical(e.target.checked)}/>使用冻结历史估时校准</label>
    <button type="button" className="secondary compact" disabled={disabled} onClick={start}>计算交付预测</button>
   </div>
   {prefError&&<p role="alert">{prefError}</p>}
   {requestKey&&!live&&<p role="status">正在读取完整工作区并计算情景…</p>}
   {!requestKey&&hasRun&&<p className="muted small">预测参数或数据版本已变化，请重新计算。</p>}
   {live?.error&&<p role="alert">{live.error}</p>}
   {m&&<>
    <small className="muted">截至 {new Date(m.asOf).toLocaleString('zh-CN',{hour12:false})} 的本机视图 · {m.labels[m.query.listId]} · {m.pendingCount?m.pendingCount+' 项待同步操作，结果可能变化':'无本机待确认操作'}。未拉取的远端数据不计入。</small>
    {historical&&<p className="muted small">{m.calibration.factor===null?'冻结历史样本不足10项，回退为原估时（'+m.calibration.count+' 项）':'采用 '+m.calibration.count+' 项冻结样本的全局中位比例 '+m.calibration.applied.toFixed(3)}。记录专注并非完整工时，校准不是概率预测。</p>}
    <div className="timeline-cpm-metrics">
     <div><small>项目优先 · 仅本项目及必需前置</small><strong data-forecast-solo>{m.solo.total?stamp(m.solo.finish):'暂无待办'}</strong><small>{m.solo.finished}/{m.solo.total} 项可预测完成 · {m.solo.external} 项外部前置</small></div>
     <div><small>共享容量 · 所有清单待办</small><strong data-forecast-shared>{m.shared.total?stamp(m.shared.finish):'暂无待办'}</strong><small>{m.shared.finished}/{m.shared.total} 项可预测完成 · {m.shared.external} 项其他待办</small></div>
     <div><small>共享情景期限风险</small><strong>{m.shared.late} 项</strong><small>期限含截止日及执行周期结束日</small></div>
     <div><small>未来跨清单定时重叠</small><strong>{minutes(m.days.reduce((n,d)=>n+d.crossProjectMinutes,0))} 分钟</strong><small>{m.days.filter(d=>d.crossProjectMinutes>0).length} 天 · 重叠并集，不重复相加</small></div>
    </div>
    {m.solo.finish!==null&&m.shared.finish!==null&&<p className="muted small">共享情景相对项目优先的完成时刻差：{minutes((m.shared.finish-m.solo.finish)/60000)} 分钟（自然经过时间，不是额外工时）。</p>}
    <p className="muted small">每个空闲段内按已就绪任务的期限、优先级、创建顺序及依赖贪心排程；允许跨空闲段拆分，不在段内抢占，不保证最优。已定时、锁定、重复、等待/暂缓、执行中、预算已耗尽或工时不明确的任务不会推断完成；其前置关系仍约束其他任务。父子关系不是前置依赖，父子预计工时分别计算。仅当所选清单全部待办可预测完成时才提供交付时刻。</p>
    <details><summary>各清单剩余工作需求</summary>
     {m.projects.map(p=><div key={p.listId} className="record-row"><span>{m.labels[p.listId]}</span><small>{p.pending} 项待办 · 可估算 {p.minutes} 分钟 · {p.unknown} 项未估算</small></div>)}
    </details>
    {m.conflictTasks.length>0&&<details><summary>跨清单定时冲突任务 · {m.conflictTasks.length} 项</summary>
     <small className="muted">仅未来时段中与其他清单定时任务存在真实重叠的任务，不含全天日历和专注预留。</small>
     {m.conflictTasks.map(t=><div key={t.id} className="record-row"><button type="button" className="text-link" onClick={()=>onOpen(t.id)}>{t.title}</button><small>{m.labels[t.listId]} · {m.days.filter(d=>d.conflictTaskIds.includes(t.id)).map(d=>d.date).join('、')}</small></div>)}
    </details>}
    <details><summary>每日容量、使用与冲突</summary>
     {m.days.map((d,i)=><div key={d.date} className="record-row"><span>{d.date}{!d.enabled?' · 休息日':''}</span><small>空闲 {d.usable} · 预留 {d.reserved} · 项目优先使用 {m.solo.usage[i].used} · 共享使用 {m.shared.usage[i].used} · 跨清单重叠 {minutes(d.crossProjectMinutes)} 分钟{d.conflictListIds.length?' · '+d.conflictListIds.map(id=>m.labels[id]).join('、'):''}</small></div>)}
    </details>
    <details><summary>共享情景任务明细 · {m.shared.total} 项</summary>
     {m.shared.rows.map(t=><div key={t.id} className="record-row"><button type="button" className="text-link" onClick={()=>onOpen(t.id)}>{t.title}</button><small>{t.end===null?t.reason:stamp(t.end)}{t.minutes===null?'':' · '+t.placed+'/'+t.minutes+' 分钟'}{t.late?' · 期限风险':''}</small></div>)}
    </details>
   </>}
  </>}
 </details>;
}
