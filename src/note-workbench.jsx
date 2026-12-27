import {noteTextIssue} from './core/note-draft.ts';
import {unicodeLength} from './core/text-validation.ts';
import {NoteDraftControls} from './components/NoteDraftControls.tsx';
import React,{useState,useEffect,useMemo,lazy,Suspense} from 'react';
import MDEditor from '@uiw/react-md-editor/nohighlight';
import * as commands from '@uiw/react-md-editor/commands-cn';
import '@uiw/react-md-editor/markdown-editor.css';
import MarkdownPreview from './markdown-preview.jsx';
import {Modal} from './ui.jsx';
const VisualNotes=lazy(()=>import('./visual-notes.jsx'));
export default function NoteWorkbench({value,onApply,onClose,locked,storage,taskId,maxLength=/** @type {number|undefined} */(undefined),open=true,onPresented,onExited}){
 const [original]=useState(value),[immersive,setImmersive]=useState(false),[draft,setDraft]=useState(value),[split,setSplit]=useState(()=>!matchMedia('(max-width: 700px)').matches),[reading,setReading]=useState(false),[visual,setVisual]=useState(false),[visualInitial,setVisualInitial]=useState("");
 const [dark,setDark]=useState(()=>document.documentElement.dataset.theme==='dark'||document.documentElement.dataset.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);
 useEffect(()=>{const query=matchMedia('(prefers-color-scheme: dark)'),update=()=>setDark(document.documentElement.dataset.theme==='dark'||document.documentElement.dataset.theme==='system'&&query.matches);const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});query.addEventListener('change',update);return()=>{observer.disconnect();query.removeEventListener('change',update)}},[]);
 const stale=open&&value!==original,changed=draft!==original;
 const {issue,characters,lines}=useMemo(()=>{
  let lines=1;
  for(let i=draft.indexOf('\n');i!==-1;i=draft.indexOf('\n',i+1))lines++;
  return {issue:noteTextIssue(draft,maxLength),characters:maxLength===undefined?draft.length:unicodeLength(draft),lines};
 },[draft,maxLength]);

 function close(){if(open&&(!changed||confirm('放弃未应用的备注草稿？')))onClose()}
 return <Modal open={open} onPresented={onPresented} onExited={onExited} onClose={close} title="备注编辑工作台" className={'note-editor-dialog'+(immersive?' note-immersive':'')}><div className="note-workbench" data-color-mode={dark?'dark':'light'}>
 <div className="note-workbench-top"><span className="note-draft-status"><i data-changed={changed||undefined}/>{changed?"未应用草稿":"原始备注"} · {characters} 字符 · {lines} 行</span><div className="note-mode"><button type="button" className="secondary compact note-immersive-toggle" aria-pressed={immersive} onClick={()=>setImmersive(v=>!v)}>{immersive?"退出沉浸":"沉浸模式"}</button><button type="button" className="secondary compact" aria-pressed={reading} onClick={()=>{if(!reading&&visual)setVisualInitial(draft);setReading(v=>!v)}}>{reading?"返回编辑":"阅读模式"}</button>{!reading&&<><button className="secondary compact" aria-pressed={visual} onClick={()=>{if(!visual)setVisualInitial(draft);setVisual(v=>!v)}}>{visual?"返回源码":"可视化编辑"}</button>{!visual&&<button className="secondary compact" aria-pressed={split} onClick={()=>setSplit(v=>!v)}>{split?'仅编辑':'并排预览'}</button>}</>}</div></div>
 {storage&&taskId&&!locked&&<NoteDraftControls maxLength={maxLength} invalid={!!issue} storage={storage} taskId={taskId} original={original} draft={draft} stale={stale} open={open} onRestore={text=>{setVisual(false);setDraft(text)}}/>}
 {issue&&<p className="sync-error" role="alert">{issue}</p>}
 {stale&&<p className="sync-error" role="alert">任务备注已在其他操作中变化。为防止覆盖，请复制当前草稿并重新打开编辑器。</p>}
 {reading?<article className="markdown-preview note-reading" aria-label="备注阅读预览"><MarkdownPreview value={draft}/></article>:visual?<Suspense fallback={<p className="muted">加载可视化编辑器…</p>}><VisualNotes initial={visualInitial} onChange={setDraft} locked={locked}/></Suspense>:<div className={'note-workbench-grid '+(split?'split':'')}>
 <MDEditor value={draft} onChange={v=>setDraft(v??'')} preview="edit" highlightEnable={false} defaultTabEnable visibleDragbar={false} height={immersive?"max(360px, calc(100dvh - 250px))":360} readOnly={locked} commands={['bold','italic','strike','title','quote','code','codeBlock','unorderedListCommand','orderedListCommand','checkedListCommand','table','link'].map(k=>commands[k]).filter(Boolean)} extraCommands={[]} textareaProps={{'aria-label':'工作台备注源码','aria-invalid':!!issue||undefined,placeholder:'输入 Markdown…',readOnly:locked}}/>
 {split&&<div className="markdown-preview note-live-preview"><MarkdownPreview value={draft}/></div>}
 </div>}<p className="muted small">{visual?"直接编辑格式化内容，应用前仍保存为 Markdown；复杂内容请使用源码模式。":"源文与预览分离，保留原 Markdown，不加载远程图片或执行 HTML。"}</p>
 <div className="dialog-actions"><button className="secondary" onClick={close}>取消</button><button className="primary" disabled={locked||stale||!changed||!!issue} onClick={()=>{if(!open||locked||stale||!changed||issue)return;onApply(draft,original);onClose()}}>应用备注</button></div>
 </div></Modal>
}
