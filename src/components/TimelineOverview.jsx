import React from 'react';
export default function TimelineOverview({overview:o,scopeName,showProgress,risk}){
 return <section className="timeline-overview" aria-label="项目进度概览">
 <div className="timeline-cpm-heading"><strong>项目进度</strong><small>{scopeName||'全部清单'} · {o.total} 项有效任务</small></div>
 <div className="timeline-overview-metrics">
 {[[ '已完成',o.completed],['进行中',o.doing],['待处理',o.todo],['任务完成率',o.completion===null?'—':o.completion+'%']].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}
 </div>
 {o.total>0&&<div className="timeline-overview-bar" aria-label={'已完成 '+o.completed+'，进行中 '+o.doing+'，待处理 '+o.todo}>{[['completed',o.completed],['doing',o.doing],['todo',o.todo]].filter(([,n])=>n>0).map(([k,n])=><span key={k} data-stage={k} style={{width:100*n/o.total+'%'}}/>)}</div>}
 {showProgress&&<div className="timeline-weighted"><strong>预计工时加权进度：<span data-weighted-progress>{o.weightedProgress===null?'—':o.weightedProgress+'%'}</span></strong><small>覆盖 {o.covered}/{o.total} 项有效任务，{o.coveredMinutes}/{o.estimatedMinutes} 分钟已知预计工时；有正工时估计 {o.estimated} 项。仅统计有进度且预计工时大于零的任务，含已完成任务；不代表实际耗时或整体完成率。</small>{o.progressLow!==null&&<small>全部预计工时进度的可能区间：{o.progressLow}–{o.progressHigh}%（未知进度按0–100%取界，不是概率预测）。</small>}</div>}
 <small className="muted">统计不受日期视窗、分页或隐藏已完成影响；按原任务状态统计，不含跳过和回收站。{risk?' 高风险 '+risk.counts.high+' 项，待关注 '+risk.counts.watch+' 项。':' 风险分析未启用或暂停。'}</small>
 </section>;
}
