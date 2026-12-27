import {useEffect,useRef,useState} from 'react';
import {Bell,CalendarDays,Clock3} from 'lucide-react';
import {canonical,type EntityId,type ReminderRow} from '../../../core/v3/contracts.ts';
import {newEntityId} from '../../tasks/v3/task-intents.ts';
import {draftReminder,reminderDraft,reminderPreview,type ReminderChange,type Schedule} from './phone-reminders.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneDialog} from './PhoneDialog.tsx';

type Props={page:Schedule;edit:EntityId|'new';row?:ReminderRow;guard:LeaveGuard;busy:boolean;back:()=>void;
 error:string;refresh:()=>void;save:(change:ReminderChange)=>void};

export function PhoneReminderForm({page,edit,row,guard,busy,back,error,refresh,save}:Props){
 const [initial]=useState(()=>reminderDraft(page.task,row)),[draft,update]=useState(initial);
 const [base]=useState(row),[id]=useState(()=>row?.id??newEntityId());
 const stale=edit!=='new'&&(!base||base.id!==edit||!row||row.revision!==base.revision||row.enabled!==base.enabled||canonical(row.when)!==canonical(base.when));
 const scroll=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(stale||error)scroll.current?.scrollTo({top:0})},[stale,error]);
 const title=edit==='new'?'添加提醒':'编辑提醒';
 const {when,error:invalid}=draftReminder(draft,page.task);
 const blocked=!!stale||busy||!!error;
 const changed=!!when&&(!base||canonical(base.when)!==canonical(when));
 guard.current.dirty=canonical(draft)!==canonical(initial);
 const submit=()=>{
  if(!when||!changed||blocked)return;
  save(base?{type:'reminder.edit',id,baseRevision:base.revision,when,enabled:base.enabled}:
   {type:'reminder.create',id,taskId:page.task.id,when});
 };
 return <PhoneDialog title={title} back={back}>
  <section className="phone-detail phone-reminders">
   <header className="phone-bar">
    <button type="button" disabled={busy} onClick={back}>取消</button>
    <h2 data-initial-focus tabIndex={-1}>{title}</h2>
    <button type="button" disabled={blocked||!changed} onClick={submit}>{busy?'保存中':'保存'}</button>
   </header>
   <div ref={scroll} className="phone-editor">
    <h3>{page.task.title}</h3>
    {stale?<p role="alert">这条提醒已在其他地方修改或移出本页。请返回列表核对。</p>:
     error&&<div role="alert">{error}<button type="button" disabled={busy} onClick={refresh}>重新读取</button></div>}
    <fieldset disabled={blocked}>
     <legend>提醒方式</legend>
     <div className="phone-rule-modes">
      {([['fixed','固定时间'],['start','跟随开始'],['deadline','跟随截止']] as const).map(([mode,label])=>
       <button type="button" aria-pressed={draft.mode===mode} key={mode} onClick={()=>update({...draft,mode})}>{label}</button>)}
     </div>
     {draft.mode==='fixed'?<>
      <label><CalendarDays size={18}/>日期<input type="date" min="1900-01-01" max="9998-12-31" aria-label="提醒日期"
       value={draft.date} onChange={e=>update({...draft,date:e.target.validity.badInput?'':e.target.value})}/></label>
      <label><Clock3 size={18}/>时间<input type="time" aria-label="提醒时间"
       value={draft.time} onChange={e=>update({...draft,time:e.target.validity.badInput?'':e.target.value})}/></label>
      <p className="phone-meta">按设备当地时间提醒，任务改期后保持不变。</p>
     </>:<>
      <div role="group" aria-label="常用提前时间" className="phone-rule-presets">
       {([0,5,15,30,60,1440]).map(n=><button type="button" key={n} aria-pressed={draft.minutes===String(n)}
        onClick={()=>update({...draft,minutes:String(n)})}>{n===0?'准时':n===60?'1 小时':n===1440?'1 天':n+' 分钟'}</button>)}
      </div>
      <label><Clock3 size={18}/>提前分钟<input inputMode="numeric" aria-label="提前分钟" autoComplete="off"
       value={draft.minutes} aria-invalid={!!invalid} onChange={e=>update({...draft,minutes:e.target.value})}/></label>
      <p className="phone-meta">任务改期时，提醒会跟着调整。</p>
     </>}
    </fieldset>
    {invalid&&<p role="alert">{invalid}</p>}
    {when&&<div className="phone-rule-preview" role="status">
     <Bell size={20}/><div>{reminderPreview(when,page.task)}
      {base&&!base.enabled&&<p>修改后仍为停用状态。</p>}
     </div>
    </div>}
    <p className="phone-meta">保存规则不会开启系统通知。</p>
   </div>
  </section>
 </PhoneDialog>;
}
