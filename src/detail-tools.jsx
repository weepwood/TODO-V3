import {noteTextIssue} from './core/note-draft.ts';
import {useDialogPresence} from './design-system/useDialogPresence.js';
import {FieldMessage} from './design-system/FieldFeedback.jsx';
import React,{useState,lazy,Suspense,useId} from 'react';
import {safeLink} from './core/productivity.js';
import {PropertyPopover} from './components/EditableProperty.jsx';
import {ExternalLink,Link2,FileText,Eye,Plus,Maximize2,Bold,Code,List,Trash2} from 'lucide-react';
const MarkdownPreview=lazy(()=>import('./markdown-preview.jsx'));
const NoteWorkbench=lazy(()=>import('./note-workbench.jsx'));
export function MarkdownNotes({value,onChange,locked,storage,taskId,showHeading=true,label="任务备注",maxLength=/** @type {number|undefined} */(undefined),onExpandedChange=/** @type {((open:boolean)=>void)|undefined} */(undefined)}){
 const [formatWarning,setFormatWarning]=useState('');
 const feedback=useId();
 const issue=React.useMemo(()=>maxLength===undefined?'':noteTextIssue(value,maxLength),[value,maxLength]);
 const [preview,setPreview]=useState(false),[expanded,setExpanded]=useState(false);const presence=useDialogPresence(expanded,{requireMount:true});const toggleExpanded=next=>{setFormatWarning('');setExpanded(next);onExpandedChange?.(next)};
 function format(before,after=''){
  const node=document.getElementById('task-note-input');
  if(!node||locked)return;
  const start=node.selectionStart,end=node.selectionEnd;
  const next=value.slice(0,start)+before+value.slice(start,end)+after+value.slice(end);
  if(maxLength!==undefined&&noteTextIssue(next,maxLength)){
   setFormatWarning('添加格式会超出备注限制，原文已保留。');
   return;
  }
  setFormatWarning('');
  onChange(next);
  requestAnimationFrame(()=>{node.focus();node.setSelectionRange(start+before.length,end+before.length)});
 }
 return <section className="notes-section inspector-notes"><div className="inspector-subhead">{showHeading&&<h3>备注</h3>}<div className="inspector-note-tools">
 {!locked&&!preview&&<div className="note-format" role="group" aria-label="备注格式"><button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>format('**','**')} aria-label="粗体" title="粗体"><Bold size={14}/></button><button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>format(String.fromCharCode(96),String.fromCharCode(96))} aria-label="行内代码" title="行内代码"><Code size={14}/></button><button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>format(String.fromCharCode(10)+'- ')} aria-label="列表" title="列表"><List size={14}/></button></div>}
 <button type="button" className="icon-button" aria-label={preview?'编辑':'预览'} title={preview?'编辑备注':'预览备注'} aria-pressed={preview} onClick={()=>setPreview(v=>!v)}>{preview?<FileText size={15}/>:<Eye size={15}/>}</button><button type="button" className="icon-button" aria-label="展开编辑" title="展开编辑" onClick={()=>toggleExpanded(true)}><Maximize2 size={14}/></button></div></div>
 {preview?<div className="markdown-preview inspector-note-preview">{value?<Suspense fallback={<p className="muted">加载预览…</p>}><MarkdownPreview value={value}/></Suspense>:<span className="muted small">暂无备注</span>}</div>:<textarea id="task-note-input" className="notes" aria-label={label} aria-invalid={!!issue||undefined} aria-describedby={issue||formatWarning?feedback:undefined} placeholder="点击添加备注…" value={value} readOnly={locked} rows={value?3:1} onChange={e=>{setFormatWarning('');onChange(e.target.value)}}/>}
 {(issue||formatWarning)&&<small className="sync-error" id={feedback} role="alert">{issue||formatWarning}</small>}
 {presence.present&&<Suspense fallback={<p className="muted small">加载编辑器…</p>}><NoteWorkbench key={presence.session} maxLength={maxLength} open={expanded} onPresented={presence.onPresented} onExited={presence.onExited} value={value} onApply={onChange} storage={storage} taskId={taskId} onClose={()=>toggleExpanded(false)} locked={locked}/></Suspense>}</section>
}
export function TaskLinks({task,patch,locked,compact=false}){
 const [url,setUrl]=useState(''),[name,setName]=useState(''),[error,setError]=useState('');const links=task.links||[],errorId=useId();
 function add(e,close){e.preventDefault();const link=safeLink(url);if(!link){setError('请输入有效的 HTTP 或 HTTPS 链接');return}if(links.some(l=>l.url===link)){setError('链接已存在');return}if(links.length>=30){setError('最多 30 个关联链接');return}patch({links:[...links,{name:name.trim().slice(0,100),url:link}]});setName('');setUrl('');setError('');close()}
 return <section className="detail-extra inspector-resources"><div className="inspector-subhead"><h3><Link2 size={14}/>关联链接 <small>{links.length||''}</small></h3>{!locked&&<PropertyPopover label="添加链接" dialogLabel="添加关联链接" chevron={false} triggerClassName="inspector-add-action" value={<Plus size={15}/>}>{close=><><h4>添加关联链接</h4><form className="link-add inspector-link-form" onSubmit={e=>add(e,close)}><input aria-label="链接地址" placeholder="https://…" value={url} onChange={e=>{setUrl(e.target.value);setError('')}} aria-invalid={!!error||undefined} aria-describedby={error?errorId:undefined} required maxLength={2048}/><input aria-label="链接名称" placeholder="名称（可选）" value={name} onChange={e=>setName(e.target.value)}/><FieldMessage id={errorId} error={error}/><div className="property-popover-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="submit" className="primary">添加链接</button></div></form></>}</PropertyPopover>}</div>
 {!links.length&&<p className="muted small inspector-empty">暂无链接</p>}{links.map(l=><div key={l.url} className="record-row inspector-resource-row"><Link2 size={14} aria-hidden="true"/><a className="inspector-resource-name" href={safeLink(l.url)||undefined} target="_blank" rel="noopener noreferrer" aria-label={'打开 '+(l.name||l.url)} title={l.url}>{l.name||l.url}</a><ExternalLink size={13} aria-hidden="true"/>{!locked&&<button type="button" className="icon-button" aria-label={'移除链接 '+(l.name||l.url)} title="移除链接" onClick={()=>patch({links:links.filter(x=>x.url!==l.url)})}><Trash2 size={14}/></button>}</div>)}</section>
}
