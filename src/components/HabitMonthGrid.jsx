import React from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {monthDays} from '../core/calendar-projection.js';
// Shared calendar navigation and date cells. Hosts own all date bounds and commands.
export function HabitMonthNavigation({month,minMonth='1900-01',maxMonth,disabled=false,onMove}){
 return <div className="quantity-month-nav"><button type="button" className="icon-button" aria-label="上一月" disabled={disabled||month<=minMonth} onClick={()=>onMove(-1)}><ChevronLeft size={18}/></button><strong>{month}</strong><button type="button" className="icon-button" aria-label="下一月" disabled={disabled||month>=maxMonth} onClick={()=>onMove(1)}><ChevronRight size={18}/></button></div>;
}
export function HabitMonthGrid({month,state,onDay,disabled=false,loading=false}){
 return <div className="quantity-month-grid" aria-label="月度打卡日历" aria-busy={loading||undefined}>{['一','二','三','四','五','六','日'].map(d=><small key={d}>{d}</small>)}{monthDays(+month.slice(0,4),+month.slice(5)).map((d,i)=>{if(!d)return <span key={'empty'+i}/>;const v=state(d);return <button type="button" key={d} disabled={disabled||v.disabled} aria-label={v.label} aria-pressed={v.pressed} data-level={v.level} onClick={()=>{if(!disabled&&!v.disabled)onDay(d)}}>{+d.slice(8)}</button>})}</div>;
}
