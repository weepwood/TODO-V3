import {useState} from 'react';
import {habitCanRecord,habitRecordTarget} from '../../../core/v3/contracts.ts';
import {formInteger,integerFeedback} from '../../../core/v3/form-validation.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {HABIT_AMOUNT_MAX,habitJournalFull} from '../../tasks/v3/habit-entry-ui.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import {changeHabit,checkHabitChange,currentHabitDay,sameHabitDay,type HabitChange,type HabitDay} from './phone-habit.ts';

type Props={app:V3Application;initial:HabitDay;guard:LeaveGuard;back:()=>void;saved:(message:string)=>void};

export default function PhoneHabitEntry({app,initial,guard,back,saved}:Props){
 const [base,update]=useState(initial),[busy,lock]=useState(false);
 const [pending,verify]=useState<HabitChange>(),[message,warn]=useState('');
 const {row,day,checkin}=base;
 const current=checkin?.amount??0,target=habitRecordTarget(row,day,checkin);
 const capacity=HABIT_AMOUNT_MAX-current;
 const active=habitCanRecord(row,day),full=habitJournalFull(checkin);
 const canAdd=active&&!full&&capacity>0;
 const [mode,select]=useState<'add'|'correct'>(canAdd?'add':'correct');
 const [extra,increase]=useState(''),[total,correct]=useState(String(current));
 const add=mode==='add',value=add?extra:total;
 const min=add?1:0,max=add?capacity:HABIT_AMOUNT_MAX;
 const error=integerFeedback(value,min,max);
 const frozen=busy||!!pending;
 const blocked=full||(!active&&!checkin)||add&&!canAdd||!!error||!add&&Number(total)===current;
 guard.current.dirty=!!pending||extra!==''||total!==String(current);
 const finish=(message:string)=>{guard.current.dirty=false;saved(message)};
 const reconcile=async(change:HabitChange)=>{
  const result=await checkHabitChange(app,change);
  if(result==='matches'){finish('已核对，当日共 '+change.total+' '+row.unit);return}
  verify(undefined);
  warn(result==='changed'?'打卡记录已变化，请核对最新数量。':'这次记录未保存，输入已保留。');
 };
 const save=async()=>{
  if(guard.current.busy||!pending&&blocked)return;
  guard.current.busy=true;lock(true);warn('');
  let receipt=pending;
  try{
   if(receipt){await reconcile(receipt);return}
   const latest=await currentHabitDay(app,base);
   if(!sameHabitDay(base,latest)){
    update(latest);
    if(total===String(current)&&add)correct(String(latest.checkin?.amount??0));
    warn('记录已更新，当前为 '+(latest.checkin?.amount??0)+' '+latest.row.unit+'。已保留输入，请核对后再保存。');
    return;
   }
   const change=changeHabit(latest,formInteger(value,min,max),add);
   try{await app.executeFromView(change.command,latest.version)}
   catch(error){
    if(error instanceof Error&&error.message==='batch participant locked'){
     warn('此习惯参与了待确认的批量操作，请稍后重试。');return;
    }
    if(error instanceof Error&&['view-changed','revision-conflict'].includes(error.message)){
     warn('记录已变化，请核对后再保存。');return;
    }
    receipt=change;verify(change);await reconcile(change);return;
   }
   finish('已记录，当日共 '+change.total+' '+row.unit);
  }catch{warn(receipt?'暂时无法核对结果，重新核对不会再写入。':'未能读取最新记录，请重试。')}
  finally{guard.current.busy=false;lock(false)}
 };
 return <PhoneDialog title="记录数量" sheet back={back}>
  <form className="phone-compose phone-list-editor phone-habit-entry" onSubmit={e=>{e.preventDefault();void save()}}>
   <header className="phone-bar">
    <button type="button" disabled={busy} onClick={back}>取消</button>
    <h2>记录数量</h2>
    <button type="submit" disabled={busy||!pending&&blocked}>{pending?'重新核对':'保存'}</button>
   </header>
   <strong>{row.name}</strong>
   <p className="phone-meta">{day} · {current} / {target} {row.unit}{checkin&&checkin.targetAtRecord===undefined?' · 旧目标估算':''}</p>
   <div className="phone-habit-method">
    <button type="button" disabled={frozen||!canAdd} aria-pressed={add} onClick={()=>{select('add');warn('')}}>增加数量</button>
    <button type="button" disabled={frozen||full} aria-pressed={!add} onClick={()=>{select('correct');warn('')}}>更正总量</button>
   </div>
   <label>{add?'本次增加':'当日总量'}（{row.unit}）
    <input aria-label={add?'本次增加':'当日总量'} data-initial-focus inputMode="numeric" enterKeyHint="done"
     placeholder={add?'输入这次完成的数量':'输入更正后的总量'} autoComplete="off" value={value} disabled={frozen||full}
     onChange={e=>{if(add)increase(e.target.value);else correct(e.target.value);warn('')}}/>
   </label>
   {full?<p role="alert">当日记录已达上限。</p>:
    <div className="phone-habit-preview">
     {value&&error?<span role="alert">{error}</span>:<span role="status">{!error?'保存后共 '+(Number(value)+(add?current:0))+' '+row.unit:add?'已完成 '+current+' '+row.unit:'可以更正为 0'}</span>}
     {add&&canAdd&&target>current&&<button type="button" disabled={frozen} onClick={()=>{increase(String(target-current));warn('')}}>补足 {target-current} {row.unit}</button>}
    </div>}
   {message&&<p role="alert">{message}</p>}
  </form>
 </PhoneDialog>;
}
