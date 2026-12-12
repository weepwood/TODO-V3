import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {SharedDateTimeControl as DateTime,SharedDateControl as Day} from '../../../components/TypedControls.ts';
import {useEffect,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {EditableProperty,PropertyPopover} from '../../../components/EditableProperty.jsx';
import {nextCompletionDay,effectiveRecurrenceDay,civilDay} from '../../../core/v3/recurrence.ts';
import {civilDateTime} from '../../../core/v3/temporal.ts';
import {resolveReminder,reminderInstant} from '../../../core/v3/reminder-delivery.ts';
import type {ReminderWhen,RelativeReminder,ReminderRow} from '../../../core/v3/contracts.ts';
import {reminderBefore} from '../../../core/civil-reminder.ts';
import type {Command,Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {frequencyNames} from './RecurrenceControls.tsx';
import {newEntityId,temporalLabel} from './task-intents.ts';
import {localDay} from './workspace-metadata.ts';

type Schedule=Awaited<ReturnType<V3Application['taskSchedule']>>;
type Execute=(command:()=>Command,done?:()=>void)=>void;
type Props={contextual?:boolean;app:V3Application;task:TaskRow;version:Cursor;visible:boolean;disabled:boolean;run:Run};
const Property=EditableProperty as unknown as ComponentType<{label:string;value:ReactNode;readOnly:boolean;children:ReactNode}>;
const Popover=PropertyPopover as unknown as ComponentType<{label:string;value:ReactNode;className:string;disabled:boolean;children:(close:()=>void)=>ReactNode}>;

export function advanceCommand(data:Pick<Schedule,'task'|'series'>,completedOn:string,newId:()=>EntityId=newEntityId):Command{
 const {task,series}=data;
 if(task.status!=='pending'||task.occurrence?.mode!=='completion'||!series||series.frequency!=='completion'||series.id!==task.occurrence.seriesId)throw Error('completion-occurrence-required');
 const day=series.archived?null:nextCompletionDay(series,completedOn);
 return {type:'series.advance',id:task.id,baseRevision:task.revision,seriesRevision:series.revision,completedOn,nextId:day?newId():null};
}
const reminderLabel=(when:ReminderWhen)=>when.kind==='relative'?(when.anchor==='start'?'计划开始':'截止时间')+(when.beforeMinutes?'前 '+when.beforeMinutes+' 分钟':'准时'):temporalLabel(when);
// Edit an existing rule without changing its identity, delivery history or
// enabled state. Preserve the opened revision until explicit save/cancel.
function RelativeRuleEditor({row,task,locked,execute,close}:{row:ReminderRow;task:TaskRow;locked:boolean;execute:Execute;close:()=>void}){
 const [base]=useState(row),[anchor,setAnchor]=useState<RelativeReminder['anchor']>(()=>(row.when as RelativeReminder).anchor),[offset,setOffset]=useState(()=>String((row.when as RelativeReminder).beforeMinutes));
 const stale=base.revision!==row.revision||row.when.kind!=='relative';
 const valid=/^\d+$/.test(offset)&&Number.isInteger(Number(offset))&&Number(offset)>=0&&Number(offset)<=10080;
 const rule:RelativeReminder={kind:'relative',anchor,beforeMinutes:Number(offset)};
 const at=valid?resolveReminder(rule,task):null;
 return <div className="v3-form v3-relative-rule-editor">
  {stale&&<small role="alert">提醒规则已变化，请取消后重新编辑。</small>}
  <label>提醒依据<V3Select aria-label="编辑提醒依据" disabled={locked||stale} value={anchor} onValueChange={v=>setAnchor(v as RelativeReminder['anchor'])}><V3Option value="start">计划开始</V3Option><V3Option value="deadline">截止时间</V3Option></V3Select></label>
  <label>提前分钟<input aria-label="编辑提前分钟" type="number" min={0} max={10080} step={1} value={offset} disabled={locked||stale} onChange={e=>setOffset(e.target.value)}/></label>
  <small>{!valid?'请输入 0–10080 的整数分钟':at===null?'锚点没有可唯一解析的时间；规则保留，暂不投递。':'预计提醒：'+new Date(at).toLocaleString('zh-CN',{hour12:false})}</small>
  <div className="v3-actions"><button type="button" className="secondary" onClick={close}>取消编辑提醒</button><button type="button" className="primary" disabled={locked||stale||!valid} onClick={()=>execute(()=>({type:'reminder.edit',id:base.id,baseRevision:base.revision,when:rule,enabled:base.enabled}),close)}>保存提醒规则</button></div>
 </div>
}
function Reminders({contextual,data,locked,execute,page,previous,next,close}:{contextual:boolean;data:Schedule|null;locked:boolean;execute:Execute;page:number;previous:()=>void;next:()=>void;close:()=>void}){
 const [draft,setDraft]=useState(()=>contextual&&data?.task.start?.kind==='floating'?data.task.start.dateTime:localDay()+'T09:00'),[editing,setEditing]=useState<EntityId|null>(null);
 const [relative,setRelative]=useState(false),[anchor,setAnchor]=useState<RelativeReminder['anchor']>('start'),[offset,setOffset]=useState(15);
 const rule:RelativeReminder={kind:'relative',anchor,beforeMinutes:offset};
 const preview=data?resolveReminder(rule,data.task):null;
 const start=data?.task.start;
 const startLocal=start?.kind==='floating'?start.dateTime:'';
 return <>
  <h4>提醒设置</h4>
  {!contextual&&<small>固定时间提醒不随改期移动；相对提醒跟随计划开始或截止时间。不存在或重复的本地时间不猜测投递。</small>}
  {data?.reminders.map(r=><div key={r.id} className="v3-reminder-row">
   {r.when.kind==='floating'?<DateTime label={'编辑提醒 '+reminderLabel(r.when)} value={r.when.dateTime} required disabled={locked} onChange={value=>{if(!locked&&civilDateTime(value))execute(()=>({type:'reminder.edit',id:r.id,baseRevision:r.revision,when:{kind:'floating',dateTime:value},enabled:r.enabled}))}}/>:<span>{reminderLabel(r.when)} · {r.when.kind==='relative'?(data&&resolveReminder(r.when,data.task)!==null?new Date(resolveReminder(r.when,data.task)!).toLocaleString('zh-CN',{hour12:false}):'等待有效定时锚点'):'保留原时区'}</span>}
   {r.when.kind==='relative'&&editing===r.id&&data?<RelativeRuleEditor row={r} task={data.task} locked={locked} execute={execute} close={()=>setEditing(null)}/>:null}
   {r.when.kind==='relative'&&<button type="button" className="secondary compact" disabled={locked||editing!==null} aria-label={'编辑相对提醒 '+reminderLabel(r.when)} onClick={()=>setEditing(r.id)}>编辑</button>}
   {r.when.kind==='floating'&&reminderInstant(r.when)===null&&<small className="task-warning">时间不存在或有歧义，暂不投递。</small>}
   <button type="button" className="secondary compact" aria-label={(r.enabled?'停用':'启用')+'提醒 '+reminderLabel(r.when)} disabled={locked||editing===r.id} onClick={()=>execute(()=>({type:'reminder.edit',id:r.id,baseRevision:r.revision,when:r.when,enabled:!r.enabled}))}>{r.enabled?'停用':'启用'}</button>
  </div>)}
  {!contextual&&data&&!data.reminders.length&&<small className="muted">本页暂无提醒</small>}
  {(page>1||data?.nextReminder)&&<div className="v3-actions"><small>第 {page} 页</small>{page>1&&<button type="button" className="text-link" disabled={locked} onClick={()=>{setEditing(null);previous()}}>上一页提醒</button>}{data?.nextReminder&&<button type="button" className="text-link" disabled={locked} onClick={()=>{setEditing(null);next()}}>下一页提醒</button>}</div>}
  {contextual?<div className="schedule-reminder-presets" role="group" aria-label="提醒方式">
   <button type="button" className={!relative?'primary compact':'secondary compact'} aria-pressed={!relative} disabled={locked} onClick={()=>setRelative(false)}>固定时间</button>
   {(['start','deadline'] as const).map(key=><button key={key} type="button" className={relative&&anchor===key?'primary compact':'secondary compact'} aria-pressed={relative&&anchor===key} disabled={locked} onClick={()=>{setAnchor(key);setRelative(true)}}>{key==='start'?'跟随开始':'跟随截止'}</button>)}
  </div>:<label><input type="checkbox" checked={relative} disabled={locked} onChange={e=>setRelative(e.target.checked)}/> 随任务计划移动</label>}
  {relative?<>{contextual?<div className="schedule-reminder-presets" role="group" aria-label="提前时间">
   {[0,5,15,30,60,120,1440,10080].map(minutes=><button key={minutes} type="button" disabled={locked} className={offset===minutes?'primary compact':'secondary compact'} aria-pressed={offset===minutes} onClick={()=>setOffset(minutes)}>{minutes===0?'准时':minutes<60?minutes+' 分钟':minutes<1440?minutes/60+' 小时':minutes/1440+' 天'}</button>)}
  </div>:<><label>提醒依据<V3Select aria-label="提醒依据" disabled={locked} value={anchor} onValueChange={v=>setAnchor(v as RelativeReminder['anchor'])}><V3Option value="start">计划开始</V3Option><V3Option value="deadline">截止时间</V3Option></V3Select></label><label>提前时间<V3Select aria-label="提前时间" disabled={locked} value={String(offset)} onValueChange={v=>setOffset(Number(v))}>{[0,5,15,30,60,120,1440,10080].map(m=><V3Option key={m} value={String(m)}>{m} 分钟</V3Option>)}</V3Select></label></>}
  {contextual&&<small role="status">{reminderLabel(rule)} · 改期时自动调整</small>}
  <small>{preview===null?'锚点没有可唯一解析的时间；规则保留，暂不投递。':'预计提醒：'+new Date(preview).toLocaleString('zh-CN',{hour12:false})}</small></>:<>
  {contextual&&<small>改期时保持这个提醒时间不变。</small>}
  {startLocal&&<div className="schedule-reminder-presets">{[0,5,15,60].map(m=>{const value=reminderBefore(startLocal.slice(0,10),startLocal.slice(11),m);return <button key={m} type="button" className="secondary compact" disabled={locked||!value} onClick={()=>setDraft(value)}>{m?'提前 '+m+' 分钟':'准时'}</button>})}</div>}
  <DateTime label="新提醒时间" value={draft} required disabled={locked} onChange={setDraft}/>{civilDateTime(draft)&&reminderInstant({kind:'floating',dateTime:draft})===null&&<small className="task-warning">时间不存在或有歧义，请选择其他时间。</small>}</>}
  <div className="property-popover-actions"><button type="button" className="secondary" onClick={close}>关闭</button><button type="button" className="primary" disabled={locked||!data||!relative&&(!civilDateTime(draft)||reminderInstant({kind:'floating',dateTime:draft})===null)} onClick={()=>{if(data)execute(()=>({type:'reminder.create',id:newEntityId(),taskId:data.task.id,when:relative?rule:{kind:'floating',dateTime:draft}}))}}>添加提醒</button></div>
  <small className="muted">本机通知需在通知设置中启用。</small>
 </>;
}
function RepeatInstance({data,locked,execute,close}:{data:Schedule|null;locked:boolean;execute:Execute;close:()=>void}){
 const [day,setDay]=useState<string|null>(null);
 const series=data?.series,task=data?.task;
 const completionDay=day??(series?.options?effectiveRecurrenceDay(new Date(),series.options):localDay());
 const next=series&&series.frequency==='completion'&&!series.archived&&civilDay(completionDay)?nextCompletionDay(series,completionDay):null;
 return <>
  <h4>重复规则与实例</h4>
  {series&&task?.occurrence?<><strong>当前系列：{series.title}</strong><small>{frequencyNames[series.frequency]} · 间隔 {series.interval} · 实例 {task.occurrence.day}{series.archived?' · 已归档':''}</small>
   <small>生成规则版本 {task.occurrence.ruleRevision} · 当前规则版本 {series.revision}</small>
   {task.occurrence.ruleRevision!==series.revision&&<small role="status">历史规则全文不可用；以上为当前规则，不代表生成时规则。</small>}
   <small>编辑本任务的标题、备注、优先级和计划日期仅影响本次实例；系列规则请在「重复规则」工作区编辑。</small>
   {task.occurrence.mode==='completion'&&task.status==='pending'&&<><Day label="重复完成日期" value={completionDay} disabled={locked} draftMode onChange={setDay}/><small>{!civilDay(completionDay)?'请填写有效日期':next?'下个实例：'+next:'本次完成后不再生成实例'}</small><button type="button" className="primary" disabled={locked||!civilDay(completionDay)} onClick={()=>{if(data)execute(()=>advanceCommand(data,completionDay),close)}}>完成并推进重复任务</button></>}
  </>:<small>当前任务没有绑定重复规则。原位绑定尚未开放；可在「重复规则」工作区独立新建系列（不会替换本任务）。</small>}
  <small className="muted">此处不修改整个系列的历史规则。</small>
  <button type="button" className="secondary" onClick={close}>关闭</button>
 </>;
}
// Use the same wall-clock resolver as delivery. Date-only or ambiguous times
// never produce a shortcut, and an imminent start falls back to on-time.
function suggestedRule(task:TaskRow,now:number):RelativeReminder|null{
 for(const anchor of ['start','deadline'] as const){
  const at=resolveReminder({kind:'relative',anchor,beforeMinutes:0},task);
  if(at!==null&&at>now)return {kind:'relative',anchor,beforeMinutes:at-now>15*60000?15:0};
 }
 return null;
}
function ruleDescription(when:ReminderWhen){
 if(when.kind!=='relative')return temporalLabel(when)+' 提醒';
 const label=when.anchor==='start'?'开始':'截止';
 return label+(when.beforeMinutes?'前 '+when.beforeMinutes+' 分钟':'时')+'提醒';
}
function ReminderShortcut({task,locked,execute}:{task:TaskRow;locked:boolean;execute:Execute}){
 const [clock,setClock]=useState(()=>Date.now());
 const rule=suggestedRule(task,clock);
 const at=rule?resolveReminder(rule,task):null;
 useEffect(()=>{
  if(at===null)return;
  const timer=setTimeout(()=>setClock(Date.now()),Math.min(2147483647,Math.max(1,at-Date.now()+1)));
  return()=>clearTimeout(timer);
 },[at,clock]);
 if(!rule||at===null)return null;
 return <button type="button" className="text-link v3-quick-reminder" style={{gridColumn:'1 / -1',justifySelf:'start'}} disabled={locked}
  onClick={()=>{
   const now=Date.now();
   if(at<=now){setClock(now);return}
   execute(()=>({type:'reminder.create',id:newEntityId(),taskId:task.id,when:rule}));
  }}>{ruleDescription(rule)}我</button>;
}
export function TaskScheduleProperties({contextual=false,app,task,version,visible,disabled,run}:Props){
 const [pages,setPages]=useState<(EntityId|undefined)[]>([undefined]),[retry,setRetry]=useState(0);
 const [result,setResult]=useState<{anchor:EntityId|undefined;retry:number;data:Schedule}|null>(null),[error,setError]=useState('');
 const anchor=pages.at(-1);
 useEffect(()=>{
  if(!visible)return;let active=true;setError('');
  app.taskSchedule(task.id,anchor).then(data=>{if(active)setResult({anchor,retry,data})}).catch(e=>{if(active)setError(String(e))});
  return()=>{active=false};
 },[app,task.id,version,anchor,retry,visible]);
 const data=result?.data??null;
 const current=result&&result.anchor===anchor&&result.retry===retry&&data?.viewVersion===version?data:null;
 const locked=disabled||!current||!!error;
 const execute:Execute=(fn,done)=>{if(!locked&&current)void run(()=>app.executeFromView(fn(),current.viewVersion),done)};
 const reminderCount=data?(result?.anchor===undefined&&!data.nextReminder?(data.reminders.length?data.reminders.length+' 项':'未设置'):'本页 '+data.reminders.length+' 项'):'正在读取…';
 const repeatLabel=data?.series?frequencyNames[data.series.frequency]+(data.series.archived?' · 已归档':''):task.occurrence?'重复实例':'无重复';
 if(!visible)return null;
 const onlyReminder=result?.anchor===undefined&&!data?.nextReminder&&data?.reminders.length===1?data.reminders[0]:null;
 const emptyPage=data&&result?.anchor===undefined&&!data.nextReminder&&!data.reminders.length;
 const pending=task.status==='pending';
 const summary=onlyReminder?(onlyReminder.enabled?'':'已停用 · ')+ruleDescription(onlyReminder.when)
  :emptyPage?(pending?'添加提醒':'未设置提醒'):data?'提醒 · '+reminderCount:reminderCount;
 const recurrence=data?.series||task.occurrence?repeatLabel:'不重复';
 const reminder=<Popover label="提醒" value={contextual?<span title={summary}>{summary}</span>:reminderCount} className="schedule-property-popover" disabled={locked}>{close=><Reminders contextual={contextual} data={data} locked={locked} execute={execute} page={pages.length} previous={()=>setPages(p=>p.slice(0,-1))} next={()=>{if(data?.nextReminder)setPages(p=>[...p,data.nextReminder!])}} close={close}/>}</Popover>;
 const repeat=<Popover label="重复" value={contextual?recurrence:repeatLabel} className="schedule-property-popover" disabled={locked}>{close=><RepeatInstance data={data} locked={locked} execute={execute} close={close}/>}</Popover>;
 return <>
  {contextual?<div className="property-grid v3-plan-rules" role="group" aria-label="提醒与重复" style={{gridColumn:'1 / -1'}}>
   {pending?<>{reminder}{repeat}
    {emptyPage&&<ReminderShortcut key={data.task.id} task={data.task} locked={locked} execute={execute}/>}
   </>:<><span className="property-readonly">{summary}</span><span className="property-readonly">{recurrence}</span></>}
  </div>:<>
   <Property label="提醒" value={reminderCount} readOnly={task.status!=='pending'}>{reminder}</Property>
   <Property label="重复" value={repeatLabel} readOnly={task.status!=='pending'}>{repeat}</Property>
  </>}
  {!current&&!error&&data&&<small role="status" className="v3-schedule-read-error muted">正在更新提醒与重复…</small>}{error&&<p role="alert" className="v3-schedule-read-error">{error} <button type="button" className="text-link" onClick={()=>{setPages([undefined]);setRetry(v=>v+1)}}>重新读取提醒与重复</button></p>}
 </>;
}
