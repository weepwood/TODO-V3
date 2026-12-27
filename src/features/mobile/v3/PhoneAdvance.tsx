import {useEffect,useState} from 'react';
import {CalendarDays,Repeat2} from 'lucide-react';
import type {Command,EntityId} from '../../../core/v3/contracts.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {advanceCommand,completionDayFor,completionPreview} from '../../tasks/v3/completion-advance.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import './phone-advance.css';

type Props={app:V3Application;id:EntityId;guard:LeaveGuard;back:()=>void;saved:(next:string|null)=>void};
type Schedule=Awaited<ReturnType<V3Application['taskSchedule']>>;
type Advance=Extract<Command,{type:'series.advance'}>;

async function confirmed(app:V3Application,command:Advance,seriesId:EntityId,day:string|null){
 const current=await app.find(command.id);
 if(current?.kind!=='task'||current.id!==command.id||current.status!=='completed'||
    current.occurrence?.mode!=='completion'||current.occurrence.seriesId!==seriesId||current.occurrence.completedOn!==command.completedOn)return false;
 if(!command.nextId)return !day;
 const next=await app.find(command.nextId);
 return next?.kind==='task'&&next.id===command.nextId&&next.occurrence?.mode==='completion'&&
  next.occurrence.seriesId===seriesId&&next.occurrence.ruleRevision===command.seriesRevision&&
  next.occurrence.previousId===command.id&&next.occurrence.day===day;
}

export default function PhoneAdvance({app,id,guard,back,saved}:Props){
 const [data,setSchedule]=useState<Schedule&{defaultDate:string}>(),[attempt,retry]=useState(0);
 const [day,pick]=useState<string>(),[busy,lock]=useState(false),[issue,warn]=useState('');
 useEffect(()=>{
  let current=true;
  app.taskSchedule(id).then(page=>{
   if(!current)return;
   const {task,series}=page;
   if(task.id!==id||task.status!=='pending'||task.occurrence?.mode!=='completion'||!series||
      series.id!==task.occurrence.seriesId||series.frequency!=='completion'){
    warn('这项任务已变化，不能继续完成。请返回列表核对。');return;
   }
   setSchedule({...page,defaultDate:completionDayFor(series)});
  }).catch(()=>{if(current)warn('读取重复任务失败，请重试。')});
  return ()=>{current=false};
 },[id,app,attempt]);
 const series=data?.series;
 const date=day??data?.defaultDate??'';
 const next=completionPreview(series,date);
 const reload=()=>{warn('');setSchedule(undefined);retry(n=>n+1)};
 const submit=async()=>{
  if(!data||!series||!civilDay(date)||guard.current.busy||issue)return;
  if(day===undefined&&date!==completionDayFor(series)){warn('完成日期已变化，请重新核对。');return}
  guard.current.busy=true;lock(true);
  try{
   const command=advanceCommand(data,date);
   try{await app.executeFromView(command,data.viewVersion)}
   catch(error){
    const message=error instanceof Error?error.message:'';
    if(message==='view-changed'){warn('任务或规则已变化，请重新读取后核对日期。');return}
    if(message==='batch participant locked'||message==='batch requires confirmed inputs'){
     warn('这项任务还有操作待确认。同步完成后，请重新读取。');return;
    }
    if(message==='dependency-blocked'){warn('请先完成前置任务。');return}
    if(!await confirmed(app,command,series.id,next)){warn('尚未确认完成结果，请重新读取。');return}
   }
   saved(next);
  }catch{warn('无法核对完成结果，请重新读取。')}
  finally{guard.current.busy=false;lock(false)}
 };
 return <PhoneDialog title="完成重复任务" sheet back={back}>
  <section className="phone-compose phone-advance">
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy}>取消</button>
    <h2 data-initial-focus tabIndex={-1}>完成重复任务</h2>
   </header>
   {!data&&!issue&&<p className="phone-wait" role="status">正在读取重复规则…</p>}
   {data&&series&&<>
    <h3>{data.task.title}</h3>
    <p className="phone-meta"><Repeat2 size={16}/>{series.archived?'规则已归档':'完成后每隔 '+series.interval+' 天重复'}</p>
    <label><CalendarDays size={17}/>完成日期
     <input type="date" min="1900-01-01" max="9998-12-31" value={date} aria-label="完成日期" disabled={busy||!!issue}
      aria-invalid={!civilDay(date)} onChange={e=>pick(e.target.validity.badInput?'':e.target.value)}/>
    </label>
    {civilDay(date)?<p className="phone-next-day" role="status">
     {next?<>下次安排<time dateTime={next}>{next}</time></>:'本次完成后不再生成任务'}
    </p>:<p role="alert">请填写有效的完成日期。</p>}
    {series.options&&<p className="phone-meta">按 {series.options.timeZone} 的 {series.options.reset} 划分一天。</p>}
    {next&&data.task.title!==series.title&&<p className="phone-meta">下次任务使用系列标题「{series.title}」。</p>}
    <p className="phone-meta">确认后不能撤销本次完成。</p>
   </>}
   {issue&&<div role="alert">{issue}<button type="button" disabled={busy} onClick={reload}>重新读取</button></div>}
   <button type="button" className="phone-advance-save" disabled={!data||!!issue||busy||!civilDay(date)}
    onClick={()=>void submit()}>{busy?'正在完成…':'确认完成'}</button>
  </section>
 </PhoneDialog>;
}
