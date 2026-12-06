import {useEffect,useRef,useState} from 'react';
import {Download,Upload} from 'lucide-react';
import {ARCHIVE_LIMIT,createContentArchive,inspectContentArchive,compareContent} from '../../core/v3/content-archive.ts';
import type {ContentArchive} from '../../core/v3/content-archive.ts';
import type {V3Application} from '../../services/v3/web-session.ts';
type Comparison=ReturnType<typeof compareContent>;
const labels:Record<string,string>={task:'任务',list:'清单',folder:'文件夹',tag:'标签',section:'分组',habit:'习惯',checkin:'打卡',focus:'专注',calendar:'日历事件',series:'重复规则',reward:'奖励',redemption:'兑换',template:'模板',field:'自定义字段','field-value':'字段值',checklist:'检查项',reminder:'提醒',attachment:'附件元数据','smart-list':'智能清单'};
export function ContentArchivePanel({app}:{app:V3Application}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[archive,setArchive]=useState<ContentArchive|null>(null),[diff,setDiff]=useState<Comparison|null>(null),[comparedVersion,setComparedVersion]=useState(''),[stale,setStale]=useState(false);
 const active=useRef<AbortController|null>(null),input=useRef<HTMLInputElement>(null);
 useEffect(()=>{const off=app.subscribe(()=>setStale(true));return()=>{off();active.current?.abort();active.current=null}},[app]);
 const run=async(fn:(signal:AbortSignal)=>Promise<void>)=>{
  if(active.current)return;
  const controller=new AbortController();active.current=controller;setBusy(true);setError('');setNotice('');
  try{await fn(controller.signal)}catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:String(e))}
  finally{if(active.current===controller){active.current=null;setBusy(false)}}
 };
 const exportData=()=>void run(async signal=>{
  const image=await app.contentImage(signal),text=await createContentArchive(image,new Date().toISOString());signal.throwIfAborted();
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));try{const a=document.createElement('a');a.href=url;a.download='todo-v3-content-'+new Date().toISOString().slice(0,10)+'.json';a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
  setNotice('已请求下载 '+image.rows.length+' 条记录。请确认文件已保存。');
 });
 const compare=async(candidate:ContentArchive,signal:AbortSignal)=>{
  setDiff(null);setComparedVersion('');setStale(false);
  const current=await app.contentImage(signal);signal.throwIfAborted();
  if(current.workspaceId!==candidate.image.workspaceId){setNotice('归档属于其他工作空间，仅检查内容，不进行 ID 差异比较。');return}
  setDiff(compareContent(current,candidate.image));setComparedVersion(current.viewVersion);
 };
 return <div className="archive-panel">
 <p className="muted">导出当前本机完整业务记录，包括尚未同步的本机可见修改和附件元数据。不包含凭据、同步操作队列、冲突日志、外观配置、自动化本机设置或附件文件。未加密，请妥善保管；这不是可直接恢复的数据库备份。</p>
 <div className="button-grid"><button className="primary" disabled={busy} onClick={exportData}><Download size={16}/> 导出 V3 内容归档</button><button className="secondary" disabled={busy} onClick={()=>input.current?.click()}><Upload size={16}/> 检查 V3 内容归档</button></div>
 <input hidden ref={input} type="file" accept=".json,application/json" aria-label="V3 内容归档文件" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setArchive(null);setDiff(null);void run(async signal=>{if(file.size>ARCHIVE_LIMIT)throw Error('归档超过 24 MiB 安全上限');const candidate=await inspectContentArchive(await file.text());signal.throwIfAborted();setArchive(candidate);await compare(candidate,signal)})}}/>
 {busy&&<p role="status">正在处理归档…</p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 {archive&&<div className="archive-summary"><strong>归档内容与 SHA-256 校验通过</strong><span>归档时间：{new Date(archive.createdAt).toLocaleString()} · {archive.image.rows.length} 条记录 · 当时待同步 {archive.image.pendingCount} 项</span><details><summary>SHA-256 校验值</summary><code className="archive-hash">{archive.sha256}</code></details><p className="muted small">校验仅验证内容完整性，不证明归档来源或真实性。</p>
 {diff&&<div className="professional-preview" role="region" aria-label="V3 归档差异预览"><strong>按记录 ID 比较（当前 → 归档）</strong><p className="muted small">{stale?'当前本机数据可能已更新，请重新比较。':'本机视图版本 '+comparedVersion} · 仅预览，未执行恢复；差异包括记录版本变化。</p>{diff.map(r=><div className="record-row" key={r.kind}><span>{labels[r.kind]??r.kind}</span><small>新增 {r.added} · 移除 {r.removed} · 变化 {r.changed} · 不变 {r.unchanged}</small></div>)}</div>}
 <button type="button" className="secondary" disabled={busy} onClick={()=>void run(signal=>compare(archive,signal))}>重新比较</button></div>}
 <p className="muted small">恢复、导入和附件追加尚未接入。不会覆盖当前工作空间或重放历史操作。</p></div>;
}
