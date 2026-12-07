import {useDialogPresence} from '../design-system/useDialogPresence.js';
import React,{useState} from 'react';
import {Field,Modal,NumberField} from '../ui.jsx';
import {changeHabitRhythm,habitRhythmStats,monday} from '../core/habit-rhythm.ts';
import {shiftDay} from '../core/domain.js';

export function HabitWeekdays({days,onChange,disabled=false,label='习惯计划星期',prefix='习惯星期'}){
 return <div className="habit-plan-weekdays" role="group" aria-label={label}>{[1,2,3,4,5,6,0].map((d,i)=><button type="button" key={d} className="secondary compact" aria-label={prefix+'一二三四五六日'[i]} aria-pressed={days.includes(d)} disabled={disabled||days.includes(d)&&days.length===1} onClick={()=>onChange(days.includes(d)?days.filter(v=>v!==d):[...days,d])}>{'一二三四五六日'[i]}</button>)}</div>;
}
export function HabitRhythm({habit,today,update}){
 const [open,setOpen]=useState(false),[days,setDays]=useState([]),[goal,setGoal]=useState(7),[expected,setExpected]=useState(null);
 const presence=useDialogPresence(open);
 const stats=habitRhythmStats(habit,today),pending=habit.rhythm?.at(-1),future=pending?.from>today;
 function show(){const r=pending||{days:[1,2,3,4,5,6,0],goal:habit.weeklyGoal||7};setDays([...r.days]);setGoal(Math.min(r.days.length,Math.max(1,r.goal)));setExpected(habit.rhythm??null);setOpen(true)}
 return <div className="habit-rhythm"><button type="button" className="text-link" onClick={show}>习惯周期</button>{stats&&<small>连续 {stats.streak} 个计划日 · 连续达标 {stats.weeks} 周 · 本周 {stats.weekCompleted}/{stats.goal}{!stats.fullWeek?'（不完整周不计连续周）':''}</small>}{future&&<small>{pending.from} 起采用新周期</small>}
 {presence.present&&<Modal open={open} onExited={presence.onExited} onClose={()=>setOpen(false)} title={habit.name+' · 习惯周期'}>
  <p className="muted small">首次设置从今天起生效；以后从下周一生效。休息日不打断连续计划日，只有完整覆盖的周计入连续达标周；休息日的额外打卡不计周期目标。此周期独立于每日规划星期及近七天目标。未完成的今天及尚未结束的本周不提前判失败。</p>
  <HabitWeekdays days={days} onChange={next=>{setDays(next);setGoal(g=>Math.min(g,next.length))}}/>
  <Field label="完整周目标天数"><NumberField label="周期每周目标" min={1} max={days.length||1} value={goal} onCommit={setGoal}/></Field>
  <p>生效日期：{habit.rhythm?shiftDay(monday(today),7):today}</p>
  <div className="dialog-actions"><button className="primary" onClick={()=>{update(d=>changeHabitRhythm(d,habit.id,{days,goal,today,expected}));setOpen(false)}}>保存周期</button></div>
 </Modal>}
 </div>
}
