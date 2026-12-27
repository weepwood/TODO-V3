import {useEffect,useRef,useState} from 'react';
import {Bell,BellOff,ChevronLeft,ChevronRight,Plus} from 'lucide-react';
import type {EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {ruleDescription} from '../../tasks/v3/reminder-rules.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneReminderForm} from './PhoneReminderForm.tsx';
import {matchesReminder,reminderPreview,writeReminder,type Schedule,type ReminderChange} from './phone-reminders.ts';
import './phone-reminders.css';

type Props={app:V3Application;id:EntityId;guard:LeaveGuard;back:()=>void;edit?:'new'|EntityId;
 open:(edit:'new'|EntityId)=>void;saved:()=>void};

export default function PhoneReminders({app,id,guard,back,edit,open,saved}:Props){
 const [page,setPage]=useState<Schedule>(),[pages,go]=useState<(EntityId|undefined)[]>([undefined]);
 const [busy,lock]=useState(false),[reading,wait]=useState(true),[attempt,retry]=useState(0);
 const [issue,warn]=useState(''),[message,say]=useState('');
 const after=pages.at(-1);
 const uncertain=useRef<ReminderChange|null>(null),fromVersion=useRef<Schedule['viewVersion']|null>(null);
 const scroll=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let live=true;
  app.taskSchedule(id,after).then(data=>{
   if(!live)return;
   if(data.task.id!==id||data.task.status!=='pending'||data.reminders.some(r=>r.taskId!==id)||
    (data.nextReminder&&(data.nextReminder!==data.reminders.at(-1)?.id||pages.includes(data.nextReminder)))){
    warn('无法核对这项任务的提醒，请返回后重试。');return;
   }
   if(fromVersion.current&&data.viewVersion!==fromVersion.current&&pages.length>1){
    live=false;fromVersion.current=null;go([undefined]);say('提醒已变化，已返回第一页。');return;
   }
   fromVersion.current=null;
   setPage(data);warn('');
  }).catch(()=>{if(live)warn('读取失败，请重试。')}).finally(()=>{if(live)wait(false)});
  return ()=>{live=false};
 },[app,id,after,attempt,pages]);
 const reload=()=>{wait(true);warn('');retry(n=>n+1)};
 const turn=(next:typeof pages)=>{
  fromVersion.current=page?.viewVersion??null;
  wait(true);say('');warn('');setPage(undefined);go(next);scroll.current?.scrollTo({top:0});
 };
 useEffect(()=>{if(issue)scroll.current?.scrollTo({top:0})},[issue]);
 const blocked=busy||reading||!!issue||!page;
 const finish=(change:ReminderChange)=>{
  uncertain.current=null;
  say(change.type==='reminder.create'?'已添加提醒':edit?'已更新提醒':change.enabled?'已启用提醒':'已停用提醒');
  reload();
  if(edit){guard.current.dirty=false;saved()}
 };
 const recover=async()=>{
  if(guard.current.busy||reading)return;
  const change=uncertain.current;
  if(!change){reload();return}
  guard.current.busy=true;lock(true);
  try{
   if(await matchesReminder(app,id,change)){finish(change);return}
   uncertain.current=null;reload();
  }catch{warn('仍然无法核对提醒。请稍后再试。')}
  finally{guard.current.busy=false;lock(false)}
 };
 const commit=async(change:ReminderChange)=>{
  if(!page||blocked||guard.current.busy)return;
  guard.current.busy=true;lock(true);say('');
  try{
   if(!await writeReminder(app,id,change,page.viewVersion)){
    warn('任务或提醒已变化，请重新读取后核对。');return;
   }
   finish(change);
  }catch{uncertain.current=change;warn('暂时无法确认保存结果，请重新读取。')}
  finally{guard.current.busy=false;lock(false)}
 };
 const row=page?.reminders.find(r=>r.id===edit);
 if(edit&&page)return <PhoneReminderForm key={edit} edit={edit} page={page} row={row} guard={guard}
  busy={busy||reading} back={back} error={issue} refresh={()=>void recover()} save={change=>void commit(change)}/>;
 return <PhoneDialog title="任务提醒" back={back}>
  <section className="phone-detail phone-reminders">
   <header className="phone-bar">
    <button type="button" disabled={busy} onClick={back}><ChevronLeft size={23}/>返回</button>
    <h2 data-initial-focus tabIndex={-1}>任务提醒</h2>
    {!edit&&<button type="button" aria-label="添加提醒" disabled={blocked} onClick={()=>{say('');open('new')}}><Plus size={20}/>添加</button>}
   </header>
   <div ref={scroll} className="phone-editor">
    {page&&<h3>{page.task.title}</h3>}
    {issue&&<div role="alert">{issue}<button type="button" disabled={reading||busy} onClick={()=>void recover()}>重新读取</button></div>}
    {reading?<p className="phone-wait" role="status">正在读取提醒…</p>:message&&<p className="phone-meta" role="status">{message}</p>}
    {page&&!edit&&<>
     {page.reminders.length===0&&pages.length===1&&<div className="phone-rule-empty">
      <Bell size={30}/><strong>还没有提醒</strong><p>点右上角添加，可以选择固定时间，也可以跟随计划开始或截止时间。</p>
     </div>}
     {page.reminders.map(r=>{
      const label=ruleDescription(r.when),editable=r.when.kind==='floating'||r.when.kind==='relative';
      const title=r.when.kind==='floating'?'固定时间':label;
      const text=<span><strong>{title}</strong><small>{r.enabled?reminderPreview(r.when,page.task):r.when.kind==='floating'?'已停用 · '+r.when.dateTime.replace('T',' '):'已停用'}</small></span>;
      const Icon=r.enabled?Bell:BellOff;
      return <div className="phone-rule-row" key={r.id}>
       {editable?<button type="button" disabled={blocked} aria-label={'编辑'+label} onClick={()=>{say('');open(r.id)}}>
        <Icon size={18}/>{text}<ChevronRight size={16}/>
       </button>:<div><Icon size={18}/>{text}</div>}
       <button type="button" role="switch" aria-label={label} aria-checked={r.enabled} disabled={blocked}
        onClick={()=>void commit({type:'reminder.edit',id:r.id,baseRevision:r.revision,enabled:!r.enabled,when:r.when})}/>
      </div>;
     })}
     {(pages.length>1||page.nextReminder)&&<div className="phone-pages">
      {pages.length>1&&<button type="button" disabled={blocked} onClick={()=>turn(pages.slice(0,-1))}>上一页提醒</button>}
      <span>第 {pages.length} 页</span>
      {page.nextReminder&&<button type="button" disabled={blocked} onClick={()=>turn([...pages,page.nextReminder!])}>下一页提醒</button>}
     </div>}
     <p className="phone-meta">实际通知取决于设备和通知设置。</p>
    </>}
   </div>
  </section>
 </PhoneDialog>;
}
