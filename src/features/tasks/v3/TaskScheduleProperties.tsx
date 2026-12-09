import {useEffect,useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {EditableProperty,PropertyPopover} from '../../../components/EditableProperty.jsx';
import {DateTimeControl} from '../../../components/DateTimeControl.jsx';
import {DateControl} from '../../../components/DatePicker.jsx';
import {nextCompletionDay,effectiveRecurrenceDay,civilDay} from '../../../core/v3/recurrence.ts';
import {civilDateTime} from '../../../core/v3/temporal.ts';
import {reminderBefore} from '../../../core/civil-reminder.ts';
import type {Command,Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {frequencyNames} from './RecurrenceControls.tsx';
import {newEntityId,temporalLabel} from './task-intents.ts';
import {localDay} from './workspace-metadata.ts';

type Schedule=Awaited<ReturnType<V3Application['taskSchedule']>>;
type Execute=(command:()=>Command,done?:()=>void)=>void;
type Props={app:V3Application;task:TaskRow;version:Cursor;visible:boolean;disabled:boolean;run:Run};
const Property=EditableProperty as unknown as ComponentType<{label:string;value:ReactNode;readOnly:boolean;children:ReactNode}>;
const Popover=PropertyPopover as unknown as ComponentType<{label:string;value:ReactNode;className:string;disabled:boolean;children:(close:()=>void)=>ReactNode}>;
const DateTime=DateTimeControl as unknown as ComponentType<{label:string;value:string;onChange:(value:string)=>void;required:boolean;disabled:boolean;defaultDate?:string}>;
const Day=DateControl as unknown as ComponentType<{label:string;value:string;onChange:(value:string)=>void;disabled:boolean;draftMode?:boolean}>;

export function advanceCommand(data:Pick<Schedule,'task'|'series'>,completedOn:string,newId:()=>EntityId=newEntityId):Command{
 const {task,series}=data;
 if(task.status!=='pending'||task.occurrence?.mode!=='completion'||!series||series.frequency!=='completion'||series.id!==task.occurrence.seriesId)throw Error('completion-occurrence-required');
 const day=series.archived?null:nextCompletionDay(series,completedOn);
 return {type:'series.advance',id:task.id,baseRevision:task.revision,seriesRevision:series.revision,completedOn,nextId:day?newId():null};
}
function Reminders({data,locked,execute,page,previous,next,close}:{data:Schedule|null;locked:boolean;execute:Execute;page:number;previous:()=>void;next:()=>void;close:()=>void}){
 const [draft,setDraft]=useState(()=>localDay()+'T09:00');
 const start=data?.task.start;
 const startLocal=start?.kind==='floating'?start.dateTime:'';
 return <>
  <h4>提醒设置</h4>
  <small>提醒时间独立于任务计划，修改计划不会自动移动提醒。</small>
  {data?.reminders.map(r=><div key={r.id} className="v3-reminder-row">
   {r.when.kind==='floating'?<DateTime label={'编辑提醒 '+temporalLabel(r.when)} value={r.when.dateTime} required disabled={locked} onChange={value=>{if(!locked&&civilDateTime(value))execute(()=>({type:'reminder.edit',id:r.id,baseRevision:r.revision,when:{kind:'floating',dateTime:value},enabled:r.enabled}))}}/>:<span>{temporalLabel(r.when)} · 保留原时区</span>}
   <button type="button" className="secondary compact" aria-label={(r.enabled?'停用':'启用')+'提醒 '+temporalLabel(r.when)} disabled={locked} onClick={()=>execute(()=>({type:'reminder.edit',id:r.id,baseRevision:r.revision,when:r.when,enabled:!r.enabled}))}>{r.enabled?'停用':'启用'}</button>
  </div>)}
  {data&&!data.reminders.length&&<small className="muted">本页暂无提醒</small>}
  {(page>1||data?.nextReminder)&&<div className="v3-actions"><small>第 {page} 页</small>{page>1&&<button type="button" className="text-link" disabled={locked} onClick={previous}>上一页提醒</button>}{data?.nextReminder&&<button type="button" className="text-link" disabled={locked} onClick={next}>下一页提醒</button>}</div>}
  {startLocal&&<div className="schedule-reminder-presets">{[0,5,15,60].map(m=>{const value=reminderBefore(startLocal.slice(0,10),startLocal.slice(11),m);return <button key={m} type="button" className="secondary compact" disabled={locked||!value} onClick={()=>setDraft(value)}>{m?'提前 '+m+' 分钟':'准时'}</button>})}</div>}
  <DateTime label="新提醒时间" value={draft} required disabled={locked} onChange={setDraft}/>
  <div className="property-popover-actions"><button type="button" className="secondary" onClick={close}>关闭</button><button type="button" className="primary" disabled={locked||!data||!civilDateTime(draft)} onClick={()=>{if(data)execute(()=>({type:'reminder.create',id:newEntityId(),taskId:data.task.id,when:{kind:'floating',dateTime:draft}}))}}>添加提醒</button></div>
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
  {series&&task?.occurrence?<><strong>{series.title}</strong><small>{frequencyNames[series.frequency]} · 间隔 {series.interval} · 实例 {task.occurrence.day}{series.archived?' · 已归档':''}</small>
   {task.occurrence.mode==='completion'&&task.status==='pending'&&<><Day label="重复完成日期" value={completionDay} disabled={locked} draftMode onChange={setDay}/><small>{!civilDay(completionDay)?'请填写有效日期':next?'下个实例：'+next:'本次完成后不再生成实例'}</small><button type="button" className="primary" disabled={locked||!civilDay(completionDay)} onClick={()=>{if(data)execute(()=>advanceCommand(data,completionDay),close)}}>完成并推进重复任务</button></>}
  </>:<small>当前任务没有绑定重复规则。可在「重复规则」工作区新建或管理系列。</small>}
  <small className="muted">此处不修改整个系列的历史规则。</small>
  <button type="button" className="secondary" onClick={close}>关闭</button>
 </>;
}
export function TaskScheduleProperties({app,task,version,visible,disabled,run}:Props){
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
 const reminderLabel=data?(result?.anchor===undefined&&!data.nextReminder?(data.reminders.length?data.reminders.length+' 项':'未设置'):'本页 '+data.reminders.length+' 项'):'正在读取…';
 const repeatLabel=data?.series?frequencyNames[data.series.frequency]+(data.series.archived?' · 已归档':''):task.occurrence?'重复实例':'无重复';
 if(!visible)return null;
 return <>
  <Property label="提醒" value={reminderLabel} readOnly={task.status!=='pending'}><Popover label="提醒" value={reminderLabel} className="schedule-property-popover" disabled={locked}>{close=><Reminders data={data} locked={locked} execute={execute} page={pages.length} previous={()=>setPages(p=>p.slice(0,-1))} next={()=>{if(data?.nextReminder)setPages(p=>[...p,data.nextReminder!])}} close={close}/>}</Popover></Property>
  <Property label="重复" value={repeatLabel} readOnly={task.status!=='pending'}><Popover label="重复" value={repeatLabel} className="schedule-property-popover" disabled={locked}>{close=><RepeatInstance data={data} locked={locked} execute={execute} close={close}/>}</Popover></Property>
  {!current&&!error&&data&&<small role="status" className="v3-schedule-read-error muted">正在更新提醒与重复…</small>}{error&&<p role="alert" className="v3-schedule-read-error">{error} <button type="button" className="text-link" onClick={()=>{setPages([undefined]);setRetry(v=>v+1)}}>重新读取提醒与重复</button></p>}
 </>;
}
