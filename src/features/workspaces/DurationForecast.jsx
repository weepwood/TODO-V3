import React,{useMemo,useState} from 'react';
import {NumberField} from '../../ui.jsx';
import {durationSamples,durationForecast,durationDiagnostics,planningEvidence,frozenDurationSamples} from '../../core/duration-forecast.js';
export const DurationForecast=React.memo(function DurationForecast({data,today,list,traceAvailable=true,partition=null,controlledEstimate,onEstimate}){
 const [localEstimate,setLocalEstimate]=useState(30),estimate=controlledEstimate??localEstimate,setEstimate=onEstimate??setLocalEstimate;
 const samples=useMemo(()=>partition?[]:durationSamples(data,today,list),[partition,data.tasks,data.sessions,data.forecastSessions,today,list]);
 const d=useMemo(()=>partition?.diagnostics??durationDiagnostics(samples),[partition,samples]),f=useMemo(()=>partition?partition.forecast:durationForecast(samples,estimate),[partition,samples,estimate]);
 const evidence=useMemo(()=>traceAvailable?planningEvidence(data,today,list,samples):null,[data.tasks,today,list,samples,traceAvailable]),traced=useMemo(()=>evidence?durationDiagnostics(evidence.samples):null,[evidence]);
 const frozen=useMemo(()=>traceAvailable?null:frozenDurationSamples(data,samples),[data.frozenEstimates,samples,traceAvailable]),frozenStats=useMemo(()=>partition?.frozenDiagnostics??(frozen?durationDiagnostics(frozen):null),[partition,frozen]),frozenForecast=useMemo(()=>partition?partition.frozenForecast:frozen?durationForecast(frozen,estimate):null,[partition,frozen,estimate]);
 const weeks=d.weeks.slice(-8),maxWeek=Math.max(1,...weeks.flatMap(r=>[r.estimated,r.actual]));
 return <section className="stat-card duration-forecast" id="duration-forecast">
 <div className="stat-card-heading"><h3>效率趋势与时长参考</h3><small className="muted">近180天 · 当前清单范围</small></div>
 <p className="muted small">仅使用已完成、预计时长大于0且具有完成前绑定专注记录的任务。预测的是已记录专注时间，并非全部工作时间；预计值使用当前记录。{!traceAvailable?'使用本机已同步及可见的真实专注记录（含旧于364天但属于近期完成任务的记录）；休息与暂停不计入有效时长。若会话的实际时间范围重叠，则排除该任务。':''}</p>
 <div className="insight-metrics"><div><small>有效任务样本</small><strong>{d.count} 项</strong></div><div><small>预计绝对误差中位数</small><strong>{d.medianError===null?'—':d.medianError+' 分钟'}</strong></div></div>
 <div className="forecast-input"><NumberField label="参考任务预计分钟" min={1} max={1440} value={estimate} onCommit={setEstimate} unit="分钟"/></div>
 {f?<div className="forecast-result"><div><small>历史比例中位数参考</small><strong>{f.median} 分钟</strong></div><div><small>历史比例 P10–P90 参考范围</small><strong>{f.low}–{f.high} 分钟</strong></div></div>:<p role="status" className="muted small">有效样本不足10项，暂不提供时长预测。</p>}
 <p className="muted small">使用最近最多500项有效样本的实际/预计比例经验分位数；范围不是经过校准的概率保证，不自动修改任务。</p>
 <h4>时间顺序回测</h4><p className="muted small">仅用更早完成日的任务预测后续任务，最多回测最近200项，每次取最多500项训练样本，至少10项；当前预计值可能经过事后修改，因此不是严格前瞻验证。</p>
 <div className="forecast-backtest"><span>回测 {d.evaluated} 项</span><span>范围覆盖 {d.coverage===null?'—':d.coverage+'%'}</span><span>参考 MAE {d.mae===null?'—':d.mae+' 分钟'}</span><span>原预计 MAE {d.baselineMae===null?'—':d.baselineMae+' 分钟'}</span></div>
 {traceAvailable?<><h4>可追溯计划验证</h4><p className="muted small">仅对保留创建、完成及连续属性变更记录的任务恢复首个已记录专注之前的预计值。存在重叠专注、重新打开、恢复或变更不一致时排除；不保证记录完整。</p><div className="forecast-backtest"><span>可追溯 {evidence.count} 项</span><span>早期预计 MAE {traced.baselineMae===null?'—':traced.baselineMae+' 分钟'}</span><span>时间回测 MAE {traced.mae===null?'—':traced.mae+' 分钟'}</span><span>原截止达成 {evidence.deadlineTotal?evidence.deadlineMet+'/'+evidence.deadlineTotal:'—'}</span><span>执行期间记录的手动/批量规划修改 {evidence.count?evidence.adjustmentRecords:'—'}</span></div><p className="muted small">修改次数仅为保留的操作记录，不等同于调整耗时或因智能安排产生的收益；不自动校准预计值。</p></>:<><h4>冻结估时参考</h4><p className="muted small">使用近180天本机每日基线：任务在冻结当日完成，冻结不晚于首个有效绑定专注。采用原预计值及真实结束时刻，排除重叠专注；不保证全部工作均被记录。清单按任务当前所属范围筛选。</p>
 {!!(partition?.pendingCount??data.forecastPendingCount)&&<p className="muted small">当前样本含可能变化的待同步数据（工作区 {partition?.pendingCount??data.forecastPendingCount} 项待确认操作）。</p>}
 <div className="forecast-backtest"><span>冻结样本 {frozenStats.count} 项</span><span>回测 {frozenStats.evaluated} 项</span><span>原估计 MAE {frozenStats.baselineMae===null?'—':frozenStats.baselineMae+' 分钟'}</span><span>参考 MAE {frozenStats.mae===null?'—':frozenStats.mae+' 分钟'}</span><span>范围覆盖 {frozenStats.coverage===null?'—':frozenStats.coverage+'%'}</span></div>
 {frozenForecast?<div className="forecast-result"><div><small>冻结估时比例中位数参考</small><strong>{frozenForecast.median} 分钟</strong></div><div><small>冻结样本 P10–P90 参考范围</small><strong>{frozenForecast.low}–{frozenForecast.high} 分钟</strong></div></div>:<p className="muted small" role="status">冻结样本不足10项，不提供冻结估时预测。</p>}
 <p className="muted small">同样仅用更早完成日的样本回测；无冻结证据的任务不补造原估计，两个样本集分别报告，不自动修改计划。</p></>}
 <h4>最近八个有记录的周</h4><p className="muted small">同一尺度比较预计与实际专注分钟，周一为起点。</p>{d.weeks.length?<div className="forecast-weeks">{weeks.map(w=><div className="record-row" key={w.week}><span>{w.week} · {w.count} 项</span><div className="forecast-week-bars"><div><span>预计 {w.estimated}</span><i style={{width:w.estimated/maxWeek*100+'%'}}/></div><div><span>专注 {w.actual}</span><i className="actual" style={{width:w.actual/maxWeek*100+'%'}}/></div></div></div>)}</div>:<p className="muted small">暂无匹配记录。</p>}
 </section>
});
