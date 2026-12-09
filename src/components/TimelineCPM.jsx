import React,{useState} from 'react';
import {simulateCPMDelay} from '../core/timeline-cpm.js';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {CheckInput} from '../design-system/Controls.jsx';
const reasons={duration:'缺少明确任务周期',external:'存在清单外未完成前置',skipped:'前置任务已跳过但仍阻塞'};
const PAGE=25;
function DelaySimulation({analysis,select}){
 const [taskId,setTaskId]=useState(''),[days,setDays]=useState('3');
 const id=analysis.nodes.some(n=>n.task.id===taskId)?taskId:analysis.path[0]??analysis.nodes[0]?.task.id;
 const model=simulateCPMDelay(analysis,id,Number(days));
 return <details className="timeline-cpm-detail"><summary>延期影响模拟</summary>
 <small className="muted">假设单个任务的完整模型工期增加指定天数；按全部清单内依赖重新计算。其他任务工期不变，不改动实际日程，也不预测真实交付日期。</small>
 <div className="workspace-actions"><SmartSelect aria-label="延期模拟任务" value={id} onValueChange={setTaskId}>{analysis.nodes.map(n=><SelectOption key={n.task.id} value={n.task.id}>{n.task.title}</SelectOption>)}</SmartSelect><SmartSelect aria-label="增加模型工期" value={days} onValueChange={setDays}>{['1','3','7','14','30'].map(d=><SelectOption key={d} value={d}>{d} 天</SelectOption>)}</SmartSelect></div>
 {model&&<><div className="timeline-cpm-metrics"><div><small>原模型工期</small><strong>{model.baseline} 天</strong></div><div><small>模拟模型工期</small><strong data-delay-duration>{model.duration} 天</strong></div><div><small>项目模型延期</small><strong data-delay-project>{model.projectDelay} 天</strong></div></div>
 <small>原总时差 {model.availableFloat} 天 · {model.affected.length-1} 项后续任务最早完成推迟 · 涉及 {new Set(model.affected.map(r=>r.sectionId??null)).size} 个分组（含未分组）</small>
 <div className="timeline-risk-rows">{model.affected.slice(0,25).map(r=><div className="record-row" key={r.id}><button type="button" className="text-link" onClick={()=>select(r.id)}>{r.title}</button><small>最早开始 +{r.startDelay} 天 · 完成 +{r.endDelay} 天</small></div>)}</div>
 {model.affected.length>25&&<small>显示前25项，共 {model.affected.length} 项受影响任务。</small>}</>}
 </details>;
}

export default function TimelineCPM({analysis,scopeName,assumeOneDay,onAssumption,select}){
 const ready=analysis.state==='ready';
 const names=new Map(analysis.nodes.map(n=>[n.task.id,n.task.title]));
 return <section className="timeline-cpm" aria-label="关键路径分析">
 <div className="timeline-cpm-heading"><strong>关键路径 CPM</strong><small>{scopeName||'请选择一个清单'}</small></div>
 <small className="muted">模型工期（非交付预测）：该清单全部待办，前置完成后才开始后续；根任务可立即开始、每天工作、资源不限。使用完整周期，不扣减进度，也不考虑实际计划起点、截止或里程碑。</small>
 <label className="custom-field-choice"><CheckInput checked={assumeOneDay} onChange={e=>onAssumption(e.target.checked)}/>允许无明确周期的单日计划按 1 天估算</label>
 {analysis.state==='scope'&&<p role="status">请先选择一个清单，避免将无关项目合并分析。</p>}
 {analysis.state==='empty'&&<p role="status">该清单暂无待办任务。</p>}
 {analysis.state==='limit'&&<p role="status">任务或依赖数量超过本次分析上限，未计算工期。</p>}
 {analysis.state==='invalid'&&<p role="status">任务标识异常，未计算工期。</p>}
 {analysis.state==='incomplete'&&<div role="status" className="timeline-cpm-issues"><strong>数据不足，未计算关键路径</strong><small>请补齐以下条件后再分析（{analysis.issues.length} 项问题）。</small>
 {[...analysis.issues].sort((a,b)=>Number(b.type==='cycle')-Number(a.type==='cycle')).slice(0,25).map((i,k)=><div key={k}>{i.type==='cycle'?<span>存在循环依赖或受其影响的任务 · {i.count} 项无法拓扑排序</span>:<><button className="text-link" type="button" onClick={()=>select(i.task.id)}>{i.task.title}</button><small>{reasons[i.type]}{i.related?'：'+i.related.title:''}</small></>}</div>)}
 {analysis.issues.length>25&&<small>另有 {analysis.issues.length-25} 项问题，修复后重新分析。</small>}</div>}
 {analysis.ignored>0&&<small className="muted">忽略 {analysis.ignored} 条已删除或缺失的前置关系（与当前阻塞规则一致）。</small>}
 {ready&&<>
 <div className="timeline-cpm-metrics"><div><small>模型工期</small><strong data-cpm-duration>{analysis.duration} 天</strong></div><div><small>零时差任务</small><strong>{analysis.criticalIds.size} / {analysis.total}</strong></div><div><small>单日假设任务</small><strong>{analysis.assumed} 项</strong></div></div>
 <div className="timeline-cpm-path"><strong>一条代表性关键路径</strong><span>{analysis.path.slice(0,30).map(id=>names.get(id)).join(' → ')}{analysis.path.length>30?' …（共 '+analysis.path.length+' 项）':''}</span><small>并列关键路径的所有零时差任务均高亮；实际甘特条位置不变。</small></div>
 <DelaySimulation analysis={analysis} select={select}/>
 </>}
 </section>;
}

export function TimelineCPMDetails({analysis,select}){
 const [page,setPage]=useState(0),[onlyCritical,setOnlyCritical]=useState(false);
 const rows=analysis.nodes.filter(n=>!onlyCritical||analysis.criticalIds.has(n.task.id)),pages=Math.max(1,Math.ceil(rows.length/PAGE)),index=Math.min(page,pages-1);
 return <section className="timeline-cpm" aria-label="关键路径明细">
 <details className="timeline-cpm-detail"><summary>任务时差与模型时间</summary><label className="custom-field-choice"><CheckInput checked={onlyCritical} onChange={e=>{setOnlyCritical(e.target.checked);setPage(0)}}/>仅关键任务</label>
 <small className="muted">以第 1 天为模型起点，开始及结束均为含当天的日序号。</small>
 <div className="timeline-cpm-table-scroll" tabIndex={0} role="region" aria-label="任务时差明细，可横向滚动"><table><thead><tr>{['任务','工期/天','最早开始','最早结束','最晚开始','最晚结束','总时差/天'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.slice(index*PAGE,(index+1)*PAGE).map(n=><tr key={n.task.id} data-cpm-task={n.task.id}><th scope="row"><button type="button" className="text-link" onClick={()=>select(n.task.id)}>{n.task.title}</button>{n.float===0&&<small> · 关键</small>}</th>{[n.duration,n.es+1,n.ef,n.ls+1,n.lf,n.float].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
 {pages>1&&<div className="timeline-pagination"><button type="button" className="secondary compact" disabled={!index} onClick={()=>setPage(index-1)}>上一页</button><span>{index+1} / {pages}</span><button type="button" className="secondary compact" disabled={index>=pages-1} onClick={()=>setPage(index+1)}>下一页</button></div>}
 </details>
 </section>;
}
