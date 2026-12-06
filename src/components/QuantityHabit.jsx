import {HabitQuantityProgress} from '../features/workspaces/LifeSurfaces.jsx';
import {useDialogPresence} from '../design-system/useDialogPresence.js';
import {habitActive} from '../core/habit-lifecycle.ts';
import React,{useState,useMemo} from 'react';
import {Plus,ChevronLeft,ChevronRight} from 'lucide-react';
import {Field,Modal,NumberField} from '../ui.jsx';
import {id,shiftDay} from '../core/domain.js';
import {changeHabitLog,habitTotals,habitTargetAt,changeHabitTarget,MAX_HABIT_LOGS,MAX_HABIT_AMOUNT} from '../core/habit-quantity.js';
import {isHabitRest} from '../core/habit-rhythm.ts';
import {monthDays} from '../core/calendar-projection.js';
import './quantity-habit.css';

export function QuantityHabit({habit,date,today,update,sessions=[],compact=false}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState(date),[amount,setAmount]=useState(habit.quantity.step);
 const presence=useDialogPresence(open);
 const [goal,setGoal]=useState(habitTargetAt(habit,today)),[expected,setExpected]=useState(null);
 const [month,setMonth]=useState(date.slice(0,7));
 const q=habit.quantity,totals=useMemo(()=>habitTotals(habit),[q]),total=totals.get(date)||0,target=habitTargetAt(habit,date),selectedTarget=habitTargetAt(habit,selected);
 const add=(day,value)=>{const request={action:'add',id:id(),date:day,amount:value,today};update(d=>changeHabitLog(d,habit.id,request))};
 const show=day=>{const bounded=day<q.startedOn?q.startedOn:day>today?today:day;setSelected(bounded);setMonth(bounded.slice(0,7));setAmount(q.step);setGoal(habitTargetAt(habit,shiftDay(today,1)));setExpected(q.targetVersions??null);setOpen(true)};
 const moveMonth=n=>{const [y,m]=month.split('-').map(Number),d=new Date(y,m-1+n,1,12),key=String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0');if(key>=q.startedOn.slice(0,7)&&key<=today.slice(0,7)){setMonth(key);setSelected(key===q.startedOn.slice(0,7)?q.startedOn:key+'-01')}};
 const sources=useMemo(()=>new Map(sessions.map(s=>[s.id,s])),[sessions]);
 const rows=q.records.filter(r=>r.date===selected),active=habitActive(habit,today),canAdd=active&&habitActive(habit,selected)&&selected>=q.startedOn&&selected<=today&&q.records.length<MAX_HABIT_LOGS;
 return <div className={'quantity-habit'+(compact?' compact':'')}>
  <HabitQuantityProgress name={habit.name} total={total} target={target} unit={q.unit}/>
  <div className="quantity-habit-actions"><button type="button" className="secondary compact" aria-label={habit.name+' 增加 '+q.step+' '+q.unit} disabled={!active||!habitActive(habit,date)||date<q.startedOn||date>today||q.records.length>=MAX_HABIT_LOGS} onClick={()=>add(date,q.step)}><Plus size={14}/> {q.step} {q.unit}</button><button type="button" className="text-link" onClick={()=>show(date)}>记录详情</button></div>
  {presence.present&&<Modal open={open} onExited={presence.onExited} onClose={()=>setOpen(false)} title={habit.name+' · 定量记录'}>
   <div className="quantity-month-nav"><button className="icon-button" aria-label="上一月" disabled={month<=q.startedOn.slice(0,7)} onClick={()=>moveMonth(-1)}><ChevronLeft size={18}/></button><strong>{month}</strong><button className="icon-button" aria-label="下一月" disabled={month>=today.slice(0,7)} onClick={()=>moveMonth(1)}><ChevronRight size={18}/></button></div>
   <div className="quantity-month-grid" aria-label="月度打卡日历">{['一','二','三','四','五','六','日'].map(v=><small key={v}>{v}</small>)}{monthDays(+month.slice(0,4),+month.slice(5)).map((d,i)=>d?<button type="button" key={d} disabled={d<q.startedOn||d>today} aria-label={d+' '+(totals.get(d)||0)+' '+q.unit+(!habitActive(habit,d)?' 非活动日':isHabitRest(habit,d)?' 休息日':'')} aria-pressed={selected===d} data-level={(totals.get(d)||0)>=habitTargetAt(habit,d)?'done':totals.has(d)?'partial':!habitActive(habit,d)||isHabitRest(habit,d)?'rest':'empty'} onClick={()=>setSelected(d)}>{+d.slice(8)}</button>:<span key={'empty'+i}/>)}</div>
   <p className="muted small">已达标 {habit.days.filter(d=>d.startsWith(month)).length} 天 · 部分记录 {Array.from(totals).filter(([d,v])=>d.startsWith(month)&&v<habitTargetAt(habit,d)).length} 天</p>
   <h4>{selected} · {totals.get(selected)||0} / {selectedTarget} {q.unit}</h4>
   <div className="quantity-habit-actions"><Field label="本次增量"><NumberField label="打卡数量" min={1} max={MAX_HABIT_AMOUNT} value={amount} onCommit={setAmount} unit={q.unit}/></Field><button type="button" className="primary compact" disabled={!canAdd} onClick={()=>add(selected,amount)}>添加记录</button></div>
   {!rows.length&&<p className="muted small">当日暂无记录</p>}
   <div className="quantity-log-list">{rows.map(r=><div className="record-row" key={r.id}>{r.sourceSessionId?<><span title={r.sourceSessionId}>专注记录 · {r.amount} {q.unit}</span><small>{sources.has(r.sourceSessionId)?new Date(sources.get(r.sourceSessionId).startedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+' · ':''}随原专注记录删除</small></>:<><NumberField label={'修改记录 '+r.id} min={1} max={MAX_HABIT_AMOUNT} value={r.amount} disabled={!active} onCommit={amount=>update(d=>changeHabitLog(d,habit.id,{action:'edit',id:r.id,expected:r,amount,today}))} unit={q.unit}/><button type="button" className="text-link" aria-label={'删除记录 '+r.id} disabled={!active} onClick={()=>update(d=>changeHabitLog(d,habit.id,{action:'remove',id:r.id,expected:r,today}))}>删除</button></>}</div>)}</div>
   <details className="habit-target-history"><summary>调整每日目标与历史版本</summary><p className="muted small">新目标从明天起生效；单位固定，过去及今日的达标状态不变。</p><div className="quantity-habit-actions"><Field label="新每日目标"><NumberField label="新每日目标" min={1} max={MAX_HABIT_AMOUNT} value={goal} onCommit={setGoal} unit={q.unit}/></Field><button className="secondary compact" disabled={!active} onClick={()=>{update(d=>changeHabitTarget(d,habit.id,{target:goal,today,expected}));setOpen(false)}}>保存新目标</button></div><small>{q.startedOn} · {q.target} {q.unit}</small>{(q.targetVersions||[]).map(r=><small key={r.from}>{r.from} · {r.target} {q.unit}</small>)}</details><p className="muted small">只在达标时计为一个已完成日。补记不能早于创建日或晚于今天。</p>
  </Modal>}
 </div>
}
