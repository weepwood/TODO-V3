import React from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {calendarDensity,monthDays} from '../core/calendar-projection.js';
export function CalendarYear({year,events,today,selected,onYear,onSelect,dayCounts,unknownMonths=[],loading=false,selectionHint='点击日期查看月历。'}){
 const counts=dayCounts?new Map(Object.entries(dayCounts)):calendarDensity(events,year);
 return <section className="calendar-year" aria-label="年度日历">
  <header className="calendar-year-header"><button className="icon-button" aria-label="上一年" disabled={year<=1900} onClick={()=>onYear(year-1)}><ChevronLeft size={18}/></button><h3>{year} 年</h3><button className="icon-button" aria-label="下一年" disabled={year>=9997} onClick={()=>onYear(year+1)}><ChevronRight size={18}/></button></header>
  <p className="muted small">按筛选后的图层标记日期统计密度（含启用的预测及历史记录）；{selectionHint}<span className="calendar-year-legend" aria-label="密度 0、1、2至3、4项以上">{[0,1,2,3].map(n=><i key={n} data-density={n}/>)}</span>{(loading||unknownMonths.length>0)&&<span className="calendar-year-legend" aria-label="统计未完整"><i data-density="unknown"/> 统计未完整</span>}</p>
  <div className="calendar-year-months">{Array.from({length:12},(_,i)=><section key={i} aria-label={(i+1)+'月'} className="calendar-year-month"><h4>{i+1} 月</h4><div className="calendar-year-grid">{['一','二','三','四','五','六','日'].map(d=><span className="muted small" key={d}>{d}</span>)}{monthDays(year,i+1).map((date,j)=>{const count=counts.get(date)||0,unknown=loading||unknownMonths.includes(i+1),label=date+' · '+(unknown?'统计未完整':count+' 项日程');return date?<button key={date} data-density={unknown?'unknown':count>=4?3:count>=2?2:count} aria-label={label} aria-current={date===today?'date':undefined} aria-pressed={date===selected} title={label} onClick={()=>onSelect(date)}>{Number(date.slice(-2))}</button>:<span key={'empty'+j}/>})}</div></section>)}</div>
 </section>
}
