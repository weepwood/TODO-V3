import {useDialogPresence} from '../design-system/useDialogPresence.js';
import React,{useState} from 'react';
import {Modal,Field} from '../ui.jsx';
import {habitStatusAt,changeHabitStatus,changeHabitReminder} from '../core/habit-lifecycle.ts';
const labels={active:'进行中',paused:'已暂停',archived:'已归档'};
// Presentational lifecycle controls shared by both data architectures.
export function HabitLifecycleActions({status,disabled=false,onChange,onReminder}){
 return <div className="quantity-habit-actions">{status==='active'?<><button className="text-link" disabled={disabled} onClick={()=>onChange('paused')}>暂停习惯</button><button className="text-link" disabled={disabled} onClick={()=>{if(confirm('归档此习惯？历史记录将保留。'))onChange('archived')}}>归档习惯</button>{onReminder&&<button className="text-link" disabled={disabled} onClick={onReminder}>习惯提醒</button>}</>:<><button className="text-link" disabled={disabled} onClick={()=>onChange('active')}>恢复习惯</button>{status==='paused'&&<button className="text-link" disabled={disabled} onClick={()=>onChange('archived')}>归档习惯</button>}</>}</div>
}
export function HabitLifecycle({habit,today,update}){
 const [open,setOpen]=useState(false),[time,setTime]=useState(''),[expected,setExpected]=useState(null);
 const presence=useDialogPresence(open);
 const status=habitStatusAt(habit,today);
 const change=value=>update(d=>changeHabitStatus(d,habit.id,{status:value,today,expected:habit.lifecycle??null}));
 return <div className="habit-lifecycle">
  <small>{labels[status]}{habit.habitReminder?.time&&' · '+habit.habitReminder.time+' 提醒'}</small>
  <HabitLifecycleActions status={status} onChange={change} onReminder={()=>{setTime(habit.habitReminder?.time||'');setExpected(habit.habitReminder??null);setOpen(true)}}/>

  {presence.present&&<Modal open={open} onExited={presence.onExited} onClose={()=>setOpen(false)} title={habit.name+' · 习惯提醒'}>
   <Field label="每日提醒时间"><input aria-label="习惯提醒时间" type="time" value={time} onChange={e=>setTime(e.target.value)}/></Field>
   <p className="muted small">仅在隔离 Web 测试中触发：当天尚未达标、处于进行中且非周期休息日时提醒一次。关闭应用后不保证后台送达；当天重新打开可以补发，历史日期不补发。</p>
   <div className="dialog-actions"><button className="secondary" onClick={()=>{update(d=>changeHabitReminder(d,habit.id,{time:'',today,expected}));setOpen(false)}}>关闭提醒</button><button className="primary" disabled={!time} onClick={()=>{update(d=>changeHabitReminder(d,habit.id,{time,today,expected}));setOpen(false)}}>保存提醒</button></div>
  </Modal>}
 </div>
}
