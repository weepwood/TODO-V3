import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {useEffect,useState,useCallback} from 'react';
import type {Command,Cursor,EntityId,TaskRow,FieldRow,FieldValueRow,FieldValue} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {validFieldValue,canonical} from '../../../core/v3/contracts.ts';
import {newEntityId} from './task-intents.ts';
import type {Run} from './TaskOrganization.tsx';
import type {AttachmentPort} from '../../../services/v3/attachment-service.ts';
import {AttachmentPanel} from './AttachmentPanel.tsx';
type Extensions=Awaited<ReturnType<V3Application['taskResources']>>;
type Execute=(fn:()=>Command,done?:()=>void)=>void;
export {advanceCommand} from './TaskScheduleProperties.tsx';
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
export function TaskExtensionsEditor({app,task,version,disabled,run,onDirty,attachments,contextual=false,visible=true}:{app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;run:Run;onDirty:(dirty:boolean)=>void;attachments?:AttachmentPort;contextual?:boolean;visible?:boolean}){
 const [createField,setCreateField]=useState(false);
 const [attachmentBusy,setAttachmentBusy]=useState(false);
 const [dirtyFields,setDirtyFields]=useState<EntityId[]>([]);
 const reportDirty=useCallback((id:EntityId,dirty:boolean)=>setDirtyFields(prev=>dirty?prev.includes(id)?prev:[...prev,id]:prev.includes(id)?prev.filter(x=>x!==id):prev),[]);
 const [data,setResult]=useState<Extensions|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [fieldAfter,setFieldAfter]=useState<EntityId>(),[attachmentAfter,setAttachmentAfter]=useState<EntityId>();
 const [fieldName,setFieldName]=useState(''),[fieldType,setFieldType]=useState<FieldRow['fieldType']>('text'),[options,setOptions]=useState('');
 useEffect(()=>{onDirty(dirtyFields.length>0||attachmentBusy||contextual&&!!(fieldName.trim()||options.trim()));return()=>onDirty(false)},[dirtyFields.length,attachmentBusy,onDirty,contextual,fieldName,options]);
 useEffect(()=>{
  if(!visible)return;
  let active=true;setLoading(true);setError('');
  app.taskResources(task.id,fieldAfter,attachmentAfter).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,task.id,version,fieldAfter,attachmentAfter,visible]);
 const locked=disabled||loading||!!error||data?.viewVersion!==version;
 const execute:Execute=(fn,done)=>{if(!data||locked)return;void run(()=>app.executeFromView(fn(),data.viewVersion),done)};
 if(!data)return <p role={error?'alert':'status'}>{error||'正在读取高级属性…'}</p>;
 const attributes=<div className="v3-form"><h3>自定义属性</h3>
   {data.fields.map(f=><FieldEditor key={f.id} field={f} row={data.values.find(v=>v.fieldId===f.id)} task={task} disabled={locked} execute={execute} onDirty={reportDirty}/>)}
   {contextual&&!createField?<button type="button" className="text-link" disabled={locked} onClick={()=>setCreateField(true)}>添加自定义属性</button>:<form className="v3-form" onSubmit={e=>{e.preventDefault();execute(()=>({type:'field.create',id:newEntityId(),listId:task.listId,name:fieldName.trim(),fieldType,options:fieldType==='select'||fieldType==='multi'?options.split('\n').map(s=>s.trim()).filter(Boolean):[]}),()=>{setFieldName('');setOptions('');setCreateField(false)})}}>
    <input aria-label="新属性名称" value={fieldName} maxLength={40} onChange={e=>setFieldName(e.target.value)}/>
    <V3Select aria-label="新属性类型" value={fieldType} onValueChange={value=>setFieldType(value as FieldRow['fieldType'])}>{(['text','number','date','boolean','select','multi','url'] as const).map(t=><V3Option key={t} value={t}>{t}</V3Option>)}</V3Select>
    {(fieldType==='select'||fieldType==='multi')&&<textarea aria-label="属性选项" placeholder="每行一个选项" value={options} onChange={e=>setOptions(e.target.value)}/>}
    <button type="submit" className="secondary" disabled={locked||!fieldName.trim()}>创建属性</button>
    {contextual&&<button type="button" className="text-link" onClick={()=>{if(!(fieldName.trim()||options.trim())||window.confirm('放弃新属性草稿？')){setFieldName('');setOptions('');setCreateField(false)}}}>取消添加</button>}
   </form>}
   {data.nextField&&<button className="secondary" disabled={locked||dirtyFields.length>0} onClick={()=>setFieldAfter(data.nextField!)}>下一页属性</button>}{fieldAfter&&<button className="secondary" disabled={locked||dirtyFields.length>0} onClick={()=>setFieldAfter(undefined)}>首批属性</button>}
  </div>;
 const files=<div className="v3-form">{attachments?<AttachmentPanel port={attachments} task={task} version={data.viewVersion} rows={data.attachments} disabled={locked} archive={a=>execute(()=>({type:'attachment.archive',id:a.id,baseRevision:a.revision,archived:!a.archived}))} onDirty={setAttachmentBusy}/>:<><h3>附件清单</h3><small>当前宿主仅提供元数据。</small>
   {data.attachments.map(a=><div className="v3-actions" key={a.id}><span>{a.name} · {a.size} 字节</span><button className="secondary" disabled={locked} onClick={()=>execute(()=>({type:'attachment.archive',id:a.id,baseRevision:a.revision,archived:!a.archived}))}>{a.archived?'恢复':'归档'}附件 {a.name}</button></div>)}</>}
   {data.nextAttachment&&<button className="secondary" disabled={locked||attachmentBusy} onClick={()=>setAttachmentAfter(data.nextAttachment!)}>下一页附件</button>}{attachmentAfter&&<button className="secondary" disabled={locked||attachmentBusy} onClick={()=>setAttachmentAfter(undefined)}>首批附件</button>}
  </div>;
 return <section aria-label="高级任务属性" className="v3-form">
  {error&&<div role="alert">{error}<button className="secondary" disabled={dirtyFields.length>0} onClick={()=>{setFieldAfter(undefined);setAttachmentAfter(undefined)}}>返回首批</button></div>}
  {contextual?<>{files}{attributes}</>:<>{attributes}{files}</>}
 </section>;
}
