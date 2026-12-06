import React from 'react';
import {monthDays} from '../core/calendar-projection.js';
export function HabitMonthGrid({month,state,onDay}){
 return <div className="quantity-month-grid" aria-label="月度打卡日历">{['一','二','三','四','五','六','日'].map(d=><small key={d}>{d}</small>)}{monthDays(+month.slice(0,4),+month.slice(5)).map((d,i)=>{if(!d)return <span key={'empty'+i}/>;const v=state(d);return <button type="button" key={d} disabled={v.disabled} aria-label={v.label} aria-pressed={v.pressed} data-level={v.level} onClick={()=>onDay(d)}>{+d.slice(8)}</button>})}</div>;
}
