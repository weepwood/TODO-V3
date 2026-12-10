import React,{useMemo} from 'react';
import {shiftDay} from '../../core/domain.js';
const rate=(n,d)=>d?Math.round(n/d*1000)/10:null;
const format=n=>n===null?'—':n+'%';
export function HabitTrend({trend,today,range,hidden}){
 const model=useMemo(()=>{
  if(!trend||trend.unavailable)return null;
  const since=shiftDay(today,1-range),previousSince=shiftDay(since,-range);
  const sum=rows=>rows.reduce((a,r)=>({planned:a.planned+r.planned,achieved:a.achieved+r.achieved}),{planned:0,achieved:0});
  const current=trend.days.filter(d=>d.date>=since&&d.date<=today),previous=trend.days.filter(d=>d.date>=previousSince&&d.date<since);
  return {current,now:sum(current),prior:sum(previous)};
 },[trend,today,range]);
 const a=model?rate(model.now.achieved,model.now.planned):null,b=model?rate(model.prior.achieved,model.prior.planned):null;
 return <section className="stat-card stats-wide-chart" data-analysis-section="activity" hidden={hidden} aria-label="习惯计划日达标趋势">
 <h3>习惯计划日达标趋势 · 近 {range} 天</h3>
 <p className="muted small">全部习惯（不随清单筛选）。按各日期生效的周期和生命周期统计；排除休息、暂停、归档日。未设置周期的习惯不推算应完成次数。当天尚未结束，达标率可能继续变化。</p>
 <p className="muted small">已配置周期 {trend.configured} 个 · 无周期 {trend.unconfigured} 个</p>
 {trend.unavailable?<p role="status">习惯周期超过安全计算上限，未生成部分趋势。</p>:model&&<>
 <div className="comparison-summary"><div><small>本期达标率</small><strong>{format(a)}</strong><small>{model.now.achieved} / {model.now.planned} 习惯日</small></div><div><small>上一等长区间</small><strong>{format(b)}</strong><small>{model.prior.achieved} / {model.prior.planned} 习惯日</small></div><div><small>变化</small><strong>{a===null||b===null?'—':(a-b>0?'+':'')+Math.round((a-b)*10)/10}</strong><small>百分点</small></div></div>
 {model.now.planned>0?<div className="comparison-scroll" role="region" aria-label="每日习惯计划日达标趋势" tabIndex={0}><div className="comparison-columns" style={{'--comparison-count':model.current.length}}>{model.current.map((d,i)=><div className="comparison-day" key={d.date} role="img" aria-label={d.date+'：'+(d.planned?d.achieved+'/'+d.planned+' 习惯日':'无计划')} title={d.date+'：'+(d.planned?d.achieved+'/'+d.planned:'无计划')}><span className="comparison-pair" aria-hidden="true"><i style={{height:d.planned?'100%':'0%'}}/><i style={{height:(rate(d.achieved,d.planned)??0)+'%'}}/></span><small>{range<=14||i%5===0||i===range-1?d.date.slice(5):' '}</small></div>)}</div></div>:<div className="chart-empty compact"><span>本期没有已知计划日，无法计算达标率。</span></div>}
 <p className="muted small">灰色代表当日有计划，强调色代表达标比例；按全部有效习惯日加权计算，没有计划日不视为 0%。计划日达标率不等于每周目标完成率。</p>
 </>}
 </section>;
}
