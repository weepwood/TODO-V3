import React from 'react';
import {Check,Plus,Clock} from 'lucide-react';
import {AnimatedDetails} from '../../components/AnimatedDetails.jsx';
import {Empty} from '../../ui.jsx';
import {SmartSelect,SelectOption} from '../../components/SmartSelect.jsx';
export const focusTimeText=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,'0')).join(':');
export function FocusCard({running,progress,seconds,status,mode,options,controls}){
 return <div className="focus-card" data-running={running||undefined}>{mode}<div className="timer-ring" style={{'--progress':progress}}><div><strong>{focusTimeText(seconds)}</strong><small>{status}</small></div></div><div className="focus-card-setup">{options}<div className="focus-controls">{controls}</div></div></div>;
}
export function FocusHistory({groups,count,label,taskTitle,description,action,emptyHint='完成并保存一次计时后，这里会显示专注记录。'}){
 return <><h3 className="module-section-heading">专注记录 <small>{label??(count>100?'最近 100 / '+count+' 项':count+' 项')}</small></h3>{!count&&<Empty title="暂无专注记录" hint={emptyHint} Icon={Clock}/>}
 {groups.map(group=><section key={group.date} className="focus-history-day"><header><strong>{group.date}</strong><small>{group.records.length} 项 · {focusTimeText(group.seconds)}</small></header>{group.records.map(s=><div key={s.id} className="record-row focus-record"><Clock size={16}/><span><strong>{taskTitle(s)}</strong><small>{new Date(s.startedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} · {description(s)}</small></span><time>{focusTimeText(s.seconds)}</time>{action?.(s)}</div>)}</section>)}</>;
}
export function HabitCard({name,summary,progress,primary,management,managementLabel='习惯设置与历史'}){
 return <section className="habit-row"><div className="habit-info"><h3>{name}</h3><small>{summary}</small><div className="habit-progress">{progress}</div></div><div className="habit-primary">{primary}</div><AnimatedDetails className="habit-management"><summary>{managementLabel}</summary><div className="habit-management-body">{management}</div></AnimatedDetails></section>;
}
export function HabitDayButton({label,checked,disabled,onClick,today=true,date}){
 return today?<button type="button" className={'habit-today-action '+(checked?'secondary done':'primary')} aria-label={label} aria-pressed={checked} disabled={disabled} onClick={onClick}>{checked?<Check size={17}/>:<Plus size={17}/>} {checked?'今日已打卡':'今日打卡'}</button>:<button title={date} aria-label={label} aria-pressed={checked} disabled={disabled} onClick={onClick} className={checked?'done':''}><small>{date.slice(5)}</small>{checked?<Check size={17}/>:<span>·</span>}</button>;
}
export function HabitQuantityProgress({name,total,target,unit}){
 return <div className="quantity-habit-summary"><span>{total} / {target} {unit}</span><progress aria-label={name+' 当日目标'} max={target} value={Math.min(total,target)}/></div>;
}

// Controlled visual primitives; the caller retains timer and habit commands.
export function FocusDurationPresets({presets,value,onSelect,disabled=false,customOpen,onToggleCustom}){
 return <div className="focus-duration-presets" role="group" aria-label="常用计时时长">{presets.map(n=><button type="button" className="secondary compact" key={n} disabled={disabled} aria-pressed={value===n} onClick={()=>onSelect(n)}>{n} 分钟</button>)}{onToggleCustom&&<button type="button" className="secondary compact" disabled={disabled} aria-expanded={customOpen} onClick={onToggleCustom}>自定义{!presets.includes(value)&&<small> · {value} 分</small>}</button>}</div>;
}
const habitStatuses=[['active','进行中'],['paused','已暂停'],['archived','已归档'],['all','全部习惯']];
export function HabitStatusFilter({value,onValueChange,disabled=false}){
 return <SmartSelect aria-label="习惯状态筛选" value={value} disabled={disabled} onValueChange={onValueChange}>{habitStatuses.map(([key,label])=><SelectOption value={key} key={key}>{label}</SelectOption>)}</SmartSelect>;
}
