import {useEffect,useRef,useState} from 'react';
import {Paperclip,Plus,Download,Upload,File,Archive,Undo2} from 'lucide-react';
import type {AttachmentPort} from '../../../services/v3/attachment-service.ts';
import type {AttachmentRow,Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
export function AttachmentPanel({port,task,version,rows,disabled,archive,onDirty}:{port:AttachmentPort;task:TaskRow;version:Cursor;rows:AttachmentRow[];disabled:boolean;archive:(row:AttachmentRow)=>void;onDirty:(dirty:boolean)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(''),[refresh,setRefresh]=useState(0),[local,setLocal]=useState<Record<string,{local:string;confirmed:boolean}>>({});
 const input=useRef<HTMLInputElement>(null),recover=useRef<EntityId|null>(null),active=useRef(true),gate=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false}},[]);
 useEffect(()=>{let live=true;const available=rows.filter(r=>!r.archived);void Promise.all(available.map(async r=>{try{return [r.id,await port.inspect(r.id)] as const}catch{return [r.id,{local:'unknown',confirmed:false}] as const}})).then(items=>{if(live)setLocal(Object.fromEntries(items))});return()=>{live=false}},[port,rows,version,refresh]);
 const run=async(fn:()=>Promise<void>)=>{
  if(gate.current||disabled)return;gate.current=true;setBusy(true);onDirty(true);setError('');setStatus('');
  try{await fn()}catch(e){if(active.current)setError(String(e))}
  finally{gate.current=false;if(active.current){setBusy(false);onDirty(false);setRefresh(n=>n+1)}}
 };
 const choose=(id:EntityId|null)=>{recover.current=id;input.current?.click()};
 return <section className="detail-extra inspector-resources" aria-label="附件管理">
  <div className="inspector-subhead"><h3><Paperclip size={14}/>附件 <small>{rows.length||''}</small></h3>{task.status==='pending'&&<button type="button" className="icon-button inspector-add-action" aria-label="添加附件" title="添加附件" disabled={disabled||busy} onClick={()=>choose(null)}><Plus size={15}/></button>}</div>
  <input ref={input} type="file" aria-label="选择附件文件" hidden onChange={e=>{const file=e.target.files?.[0],id=recover.current;e.target.value='';if(!file)return;
   void run(async()=>{if(id){await port.recoverLocal(id,file);if(active.current)setStatus('已校验并恢复本机文件')}
    else{const result=await port.attach(task.id,file,version);if(active.current){if(result.warning)setError(result.warning);else setStatus('清单及文件已保存本机，请同步附件上传文件。')}}})}}/>
  <p className="muted small">单文件最多 10 MiB；清单确认与文件上传分开，离线时可先保存本机。未确认云端文件前请保留原文件。</p>
  {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
  {!rows.length&&<p className="muted small inspector-empty">暂无附件</p>}
  {rows.map(row=><div className="record-row inspector-resource-row v3-attachment-row" key={row.id}><File size={14}/><div className="v3-attachment-name"><strong>{row.name}</strong><small>{(row.size/1024).toFixed(1)} KiB · {row.archived?'已归档':local[row.id]?.local==='local-verified'?'本机已校验':'本机文件未确认'}{!row.archived&&local[row.id]?.confirmed?' · 清单已确认':''}</small></div>
   {!row.archived&&<><button type="button" className="icon-button" disabled={disabled||busy} title="下载" aria-label={'下载附件 '+row.name} onClick={()=>void run(async()=>{const result=await port.download(row.id);if(!active.current)return;const url=URL.createObjectURL(result.blob);const a=document.createElement('a');a.href=url;a.download=result.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus(result.cached?'文件已校验':'已下载，缓存容量不足')})}><Download size={15}/></button><button type="button" className="icon-button" title="同步附件" aria-label={'同步附件 '+row.name} disabled={disabled||busy} onClick={()=>void run(async()=>{await port.upload(row.id);if(active.current)setStatus('文件已由云端确认')})}><Upload size={15}/></button>{local[row.id]?.local!=='local-verified'&&<button type="button" className="text-link" disabled={disabled||busy} onClick={()=>choose(row.id)}>重新选择原文件</button>}</>}
   <button type="button" className="icon-button" aria-label={(row.archived?'恢复':'归档')+'附件 '+row.name} title={row.archived?'恢复':'归档'} disabled={disabled||busy} onClick={()=>archive(row)}>{row.archived?<Undo2 size={15}/>:<Archive size={15}/>}</button>
  </div>)}
 </section>;
}
