import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {useEffect,useState,useCallback} from 'react';
import type {Command,Cursor,EntityId,TaskRow,FieldRow,FieldValueRow,FieldValue} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {nextCompletionDay,effectiveRecurrenceDay} from '../../../core/v3/recurrence.ts';
import {validFieldValue,canonical} from '../../../core/v3/contracts.ts';
import {newEntityId,temporalLabel} from './task-intents.ts';
import {localDay} from './workspace-metadata.ts';
import type {Run} from './TaskOrganization.tsx';
import type {AttachmentPort} from '../../../services/v3/attachment-service.ts';
import {AttachmentPanel} from './AttachmentPanel.tsx';
type Extensions=Awaited<ReturnType<V3Application['taskExtensions']>>;
type Execute=(fn:()=>Command,done?:()=>void)=>void;
export function advanceCommand(data:Pick<Extensions,'task'|'series'>,completedOn:string,newId:()=>EntityId=newEntityId):Command{
 const {task,series}=data;
 if(task.status!=='pending'||task.occurrence?.mode!=='completion'||!series||series.frequency!=='completion'||series.id!==task.occurrence.seriesId)throw Error('completion-occurrence-required');
 const day=series.archived?null:nextCompletionDay(series,completedOn);
 return {type:'series.advance',id:task.id,baseRevision:task.revision,seriesRevision:series.revision,completedOn,nextId:day?newId():null};
}
function FieldEditor({field,row,task,disabled,execute,onDirty}:{field:FieldRow;row:FieldValueRow|undefined;task:TaskRow;disabled:boolean;execute:Execute;onDirty:(id:EntityId,dirty:boolean)=>void}){
 const [draft,setDraft]=useState<FieldValue>(row?.value??null);
 const [base,setBase]=useState(()=>({identity:canonical([field,row??null]),value:row?.value??null}));
 const current=canonical([field,row??null]),stale=base.identity!==current;
 const dirty=canonical(draft)!==canonical(base.value);
 useEffect(()=>{onDirty(field.id,dirty);return()=>onDirty(field.id,false)},[field.id,dirty,onDirty]);
 const locked=disabled||field.archived||task.status!=='pending'||field.listId!==task.listId||stale;
 const save=(value:FieldValue)=>execute(()=>{
  if(!validFieldValue(field,value))throw Error('无效的自定义属性值');
  return row?{type:'field-value.edit',id:row.id,baseRevision:row.revision,fieldRevision:field.revision,value}:{type:'field-value.create',id:newEntityId(),taskId:task.id,fieldId:field.id,fieldRevision:field.revision,value};
 },()=>{setBase({identity:current,value});setDraft(value)});
 // A clean draft may follow authority. A dirty draft is never silently rebased.
 useEffect(()=>{if(stale&&canonical(draft)===canonical(base.value)){setBase({identity:current,value:row?.value??null});setDraft(row?.value??null)}},[stale,current,draft,base.value,row?.value]);
 return <div className="v3-form"><strong>{field.name}</strong>
  {field.archived||field.listId!==task.listId?<small>历史属性 · 只读：{JSON.stringify(row?.value??null)}</small>:<>
   {stale&&<div role="status">属性已变化。<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('放弃属性草稿并载入当前值？')){setDraft(row?.value??null);setBase({identity:current,value:row?.value??null})}}}>载入属性 {field.name}</button></div>}
   {field.fieldType==='boolean'?<V3Select aria-label={'属性 '+field.name} disabled={locked} value={draft===null?'':String(draft)} onValueChange={value=>setDraft(value===''?null:value==='true')}><V3Option value="">未设置</V3Option><V3Option value="true">是</V3Option><V3Option value="false">否</V3Option></V3Select>:field.fieldType==='select'?<V3Select aria-label={'属性 '+field.name} disabled={locked} value={typeof draft==='string'?draft:''} onValueChange={value=>setDraft(value||null)}><V3Option value="">未设置</V3Option>{field.options.map(o=><V3Option key={o} value={o}>{o}</V3Option>)}</V3Select>:field.fieldType==='multi'?<div className="v3-tag-options">{field.options.map(o=><label key={o}><input type="checkbox" disabled={locked} checked={Array.isArray(draft)&&draft.includes(o)} onChange={e=>{const arr=Array.isArray(draft)?draft:[];const next=field.options.filter(x=>x===o?e.target.checked:arr.includes(x));setDraft(next.length?next:null)}}/>{o}</label>)}</div>:<input aria-label={'属性 '+field.name} disabled={locked} type={field.fieldType==='date'?'date':field.fieldType==='number'?'number':'text'} step={field.fieldType==='number'?'any':undefined} value={typeof draft==='string'||typeof draft==='number'?draft:''} onChange={e=>setDraft(e.target.value===''?null:field.fieldType==='number'?(Number.isFinite(Number(e.target.value))?Number(e.target.value):null):e.target.value)}/>}
   <div className="v3-actions"><button className="secondary" disabled={locked||canonical(draft)===canonical(row?.value??null)} onClick={()=>save(draft)}>保存属性 {field.name}</button><button className="secondary" disabled={locked||row?.value==null} onClick={()=>save(null)}>清空属性 {field.name}</button></div>
  </>}
 </div>;
}
export function TaskExtensionsEditor({app,task,version,disabled,run,onDirty,attachments}:{app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;run:Run;onDirty:(dirty:boolean)=>void;attachments?:AttachmentPort}){
 const [attachmentBusy,setAttachmentBusy]=useState(false);
 const [dirtyFields,setDirtyFields]=useState<EntityId[]>([]);
 const reportDirty=useCallback((id:EntityId,dirty:boolean)=>setDirtyFields(prev=>dirty?prev.includes(id)?prev:[...prev,id]:prev.includes(id)?prev.filter(x=>x!==id):prev),[]);
 useEffect(()=>{onDirty(dirtyFields.length>0||attachmentBusy);return()=>onDirty(false)},[dirtyFields.length,attachmentBusy,onDirty]);
 const [data,setResult]=useState<Extensions|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [reminderAfter,setReminderAfter]=useState<EntityId>(),[fieldAfter,setFieldAfter]=useState<EntityId>(),[attachmentAfter,setAttachmentAfter]=useState<EntityId>();
 const [reminder,setReminder]=useState(localDay()+'T09:00'),[completedOn,setCompletedOn]=useState<string|null>(null);
 const [fieldName,setFieldName]=useState(''),[fieldType,setFieldType]=useState<FieldRow['fieldType']>('text'),[options,setOptions]=useState('');
 useEffect(()=>{
  let active=true;setLoading(true);setError('');
  app.taskExtensions(task.id,reminderAfter,fieldAfter,attachmentAfter).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,task.id,version,reminderAfter,fieldAfter,attachmentAfter]);
 const locked=disabled||loading||!!error||data?.viewVersion!==version;
 const execute:Execute=(fn,done)=>{if(!data||locked)return;void run(()=>app.executeFromView(fn(),data.viewVersion),done)};
 if(!data)return <p role={error?'alert':'status'}>{error||'正在读取高级属性…'}</p>;
 const completionDay=completedOn??(data.series?.options?effectiveRecurrenceDay(new Date(),data.series.options):localDay());
 return <section aria-label="高级任务属性" className="v3-form">
  {error&&<div role="alert">{error}<button className="secondary" disabled={dirtyFields.length>0} onClick={()=>{setReminderAfter(undefined);setFieldAfter(undefined);setAttachmentAfter(undefined)}}>返回首批</button></div>}
  {data.series&&<div className="v3-form"><h3>重复实例</h3><small>{data.series.title} · {data.series.frequency} · 实例 {task.occurrence?.day}</small>
   {task.occurrence?.mode==='completion'&&task.status==='pending'&&<><label>完成日期<input aria-label="重复完成日期" type="date" value={completionDay} onChange={e=>setCompletedOn(e.target.value)}/></label><button className="primary" disabled={locked||!completionDay} onClick={()=>execute(()=>advanceCommand(data,completionDay))}>完成并推进重复任务</button></>}
  </div>}
  <div className="v3-form"><h3>提醒设置</h3><small>同步提醒配置；本机通知需在通知设置中启用。</small>
   {data.reminders.map(r=><div className="v3-actions" key={r.id}><span>{temporalLabel(r.when)}</span><button className="secondary" disabled={locked} onClick={()=>execute(()=>({type:'reminder.edit',id:r.id,baseRevision:r.revision,when:r.when,enabled:!r.enabled}))}>{r.enabled?'停用':'启用'}提醒 {temporalLabel(r.when)}</button></div>)}
   <form className="v3-form" onSubmit={e=>{e.preventDefault();execute(()=>({type:'reminder.create',id:newEntityId(),taskId:task.id,when:{kind:'floating',dateTime:reminder}}))}}><input aria-label="新提醒时间" type="datetime-local" value={reminder} onChange={e=>setReminder(e.target.value)}/><button className="secondary" type="submit" disabled={locked||!reminder}>添加提醒</button></form>
   {data.nextReminder&&<button className="secondary" disabled={locked} onClick={()=>setReminderAfter(data.nextReminder!)}>下一页提醒</button>}{reminderAfter&&<button className="secondary" disabled={locked} onClick={()=>setReminderAfter(undefined)}>首批提醒</button>}
  </div>
  <div className="v3-form"><h3>自定义属性</h3>
   {data.fields.map(f=><FieldEditor key={f.id} field={f} row={data.values.find(v=>v.fieldId===f.id)} task={task} disabled={locked} execute={execute} onDirty={reportDirty}/>)}
   <form className="v3-form" onSubmit={e=>{e.preventDefault();execute(()=>({type:'field.create',id:newEntityId(),listId:task.listId,name:fieldName.trim(),fieldType,options:fieldType==='select'||fieldType==='multi'?options.split('\n').map(s=>s.trim()).filter(Boolean):[]}),()=>{setFieldName('');setOptions('')})}}>
    <input aria-label="新属性名称" value={fieldName} maxLength={40} onChange={e=>setFieldName(e.target.value)}/>
    <V3Select aria-label="新属性类型" value={fieldType} onValueChange={value=>setFieldType(value as FieldRow['fieldType'])}>{(['text','number','date','boolean','select','multi','url'] as const).map(t=><V3Option key={t} value={t}>{t}</V3Option>)}</V3Select>
    {(fieldType==='select'||fieldType==='multi')&&<textarea aria-label="属性选项" placeholder="每行一个选项" value={options} onChange={e=>setOptions(e.target.value)}/>}
    <button type="submit" className="secondary" disabled={locked||!fieldName.trim()}>创建属性</button>
   </form>
   {data.nextField&&<button className="secondary" disabled={locked||dirtyFields.length>0} onClick={()=>setFieldAfter(data.nextField!)}>下一页属性</button>}{fieldAfter&&<button className="secondary" disabled={locked||dirtyFields.length>0} onClick={()=>setFieldAfter(undefined)}>首批属性</button>}
  </div>
  <div className="v3-form">{attachments?<AttachmentPanel port={attachments} task={task} version={data.viewVersion} rows={data.attachments} disabled={locked} archive={a=>execute(()=>({type:'attachment.archive',id:a.id,baseRevision:a.revision,archived:!a.archived}))} onDirty={setAttachmentBusy}/>:<><h3>附件清单</h3><small>当前宿主仅提供元数据。</small>
   {data.attachments.map(a=><div className="v3-actions" key={a.id}><span>{a.name} · {a.size} 字节</span><button className="secondary" disabled={locked} onClick={()=>execute(()=>({type:'attachment.archive',id:a.id,baseRevision:a.revision,archived:!a.archived}))}>{a.archived?'恢复':'归档'}附件 {a.name}</button></div>)}</>}
   {data.nextAttachment&&<button className="secondary" disabled={locked||attachmentBusy} onClick={()=>setAttachmentAfter(data.nextAttachment!)}>下一页附件</button>}{attachmentAfter&&<button className="secondary" disabled={locked||attachmentBusy} onClick={()=>setAttachmentAfter(undefined)}>首批附件</button>}
  </div>
 </section>;
}
