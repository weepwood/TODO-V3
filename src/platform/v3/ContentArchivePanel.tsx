import {ArchiveImportTasks} from './ArchiveImportTasks.tsx';
import {ArchiveRestoreFields} from './ArchiveRestoreFields.tsx';
import type {Cursor,EntityId} from '../../core/v3/contracts.ts';
import {useEffect,useRef,useState} from 'react';
import {Download,Upload} from 'lucide-react';
import {ARCHIVE_LIMIT,createContentArchive,inspectContentArchive,compareContent,archiveRestoreCandidates,archiveImportCandidates} from '../../core/v3/content-archive.ts';
import type {ContentArchive,RestoreSelection} from '../../core/v3/content-archive.ts';
import type {V3Application} from '../../services/v3/web-session.ts';
type Comparison=ReturnType<typeof compareContent>;
const labels:Record<string,string>={task:'任务',list:'清单',folder:'文件夹',tag:'标签',section:'分组',habit:'习惯',checkin:'打卡',focus:'专注',calendar:'日历事件',series:'重复规则',reward:'奖励',redemption:'兑换',template:'模板',field:'自定义字段','field-value':'字段值',checklist:'检查项',reminder:'提醒',attachment:'附件元数据','smart-list':'智能清单'};
export function ContentArchivePanel({app}:{app:V3Application}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[archive,setArchive]=useState<ContentArchive|null>(null),[diff,setDiff]=useState<Comparison|null>(null),[comparedVersion,setComparedVersion]=useState<Cursor|null>(null),[stale,setStale]=useState(false);
 const [restore,setRestore]=useState<ReturnType<typeof archiveRestoreCandidates>|null>(null),[selected,setSelected]=useState<RestoreSelection[]>([]),[pending,setPending]=useState(false),[comparisonEpoch,setComparisonEpoch]=useState(0);
 const [importPreview,setImportPreview]=useState<Awaited<ReturnType<typeof archiveImportCandidates>>|null>(null),[importError,setImportError]=useState('');
 const active=useRef<AbortController|null>(null),input=useRef<HTMLInputElement>(null),comparison=useRef<Awaited<ReturnType<V3Application['archiveRestoreStatus']>>|null>(null);
 useEffect(()=>{const off=app.subscribe(()=>{
  const expected=comparison.current;if(!expected)return;
  void app.archiveRestoreStatus().then(now=>{if(comparison.current===expected&&(now.viewVersion!==expected.viewVersion||now.pendingCount!==expected.pendingCount||now.hasConflicts!==expected.hasConflicts))setStale(true)}).catch(()=>{if(comparison.current===expected)setStale(true)});
 });return()=>{off();comparison.current=null;active.current?.abort();active.current=null}},[app]);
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
  comparison.current=null;setDiff(null);setComparedVersion(null);setRestore(null);setImportPreview(null);setImportError('');setSelected([]);setComparisonEpoch(n=>n+1);setStale(false);
  const current=await app.contentImage(signal);signal.throwIfAborted();
  const same=current.workspaceId===candidate.image.workspaceId;
  let preview:Awaited<ReturnType<typeof archiveImportCandidates>>|null=null;
  try{preview=await archiveImportCandidates(current,candidate.image,signal)}catch(e){signal.throwIfAborted();setImportError(e instanceof Error?e.message:String(e))}
  const status=await app.archiveRestoreStatus();signal.throwIfAborted();
  if(status.viewVersion!==current.viewVersion||status.pendingCount!==current.pendingCount)throw Error('本机数据已变化，请重新比较');
  comparison.current=status;setComparedVersion(current.viewVersion);setImportPreview(preview);setPending(status.pendingCount!==0||status.hasConflicts);
  if(same){setDiff(compareContent(current,candidate.image));setRestore(archiveRestoreCandidates(current,candidate.image))}else setNotice('归档属于其他工作空间，不按 ID 比较或恢复旧属性；仅可复制符合条件的任务。');
 };
 const applyRestore=()=>void run(async signal=>{
  if(!archive||!comparedVersion||stale||pending||!selected.length)throw Error('请重新比较并选择恢复属性');
  signal.throwIfAborted();await app.restoreArchiveFields(archive,selected,comparedVersion);
  signal.throwIfAborted();comparison.current=null;setSelected([]);setRestore(null);setImportPreview(null);setDiff(null);setComparedVersion(null);setStale(true);
  setNotice('所选属性已作为单个事务保存到本机；远端仍需同步确认。请重新比较查看结果。');
 });
 const applyImport=(ids:EntityId[],target:EntityId)=>void run(async signal=>{
  if(!archive||!comparedVersion||stale||pending||!ids.length)throw Error('请重新比较并选择导入任务');
  signal.throwIfAborted();await app.importArchiveTasks(archive,ids,target,comparedVersion);
  signal.throwIfAborted();comparison.current=null;setSelected([]);setRestore(null);setImportPreview(null);setDiff(null);setComparedVersion(null);setStale(true);
  setNotice('所选 '+ids.length+' 个任务已作为新记录保存到本机；远端仍需同步确认。请重新比较查看结果。');
 });
 return <div className="archive-panel">
 <p className="muted">导出当前本机完整业务记录，包括尚未同步的本机可见修改和附件元数据。不包含凭据、同步操作队列、冲突日志、外观配置、自动化本机设置或附件文件。未加密，请妥善保管；这不是可直接恢复的数据库备份。</p>
 <div className="button-grid"><button className="primary" disabled={busy} onClick={exportData}><Download size={16}/> 导出 V3 内容归档</button><button className="secondary" disabled={busy} onClick={()=>input.current?.click()}><Upload size={16}/> 检查 V3 内容归档</button></div>
 <input hidden ref={input} type="file" accept=".json,application/json" aria-label="V3 内容归档文件" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;comparison.current=null;setArchive(null);setDiff(null);setRestore(null);setImportPreview(null);setImportError('');setSelected([]);setComparedVersion(null);void run(async signal=>{if(file.size>ARCHIVE_LIMIT)throw Error('归档超过 24 MiB 安全上限');const candidate=await inspectContentArchive(await file.text());signal.throwIfAborted();setArchive(candidate);await compare(candidate,signal)})}}/>
 {busy&&<p role="status">正在处理归档…</p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
 {archive&&<div className="archive-summary"><strong>归档内容与 SHA-256 校验通过</strong><span>归档时间：{new Date(archive.createdAt).toLocaleString()} · {archive.image.rows.length} 条记录 · 当时待同步 {archive.image.pendingCount} 项</span><details><summary>SHA-256 校验值</summary><code className="archive-hash">{archive.sha256}</code></details><p className="muted small">校验仅验证内容完整性，不证明归档来源或真实性。</p>
 {diff&&<div className="professional-preview" role="region" aria-label="V3 归档差异预览"><strong>按记录 ID 比较（当前 → 归档）</strong><p className="muted small">{stale?'当前本机数据可能已更新，请重新比较。':'本机视图版本 '+comparedVersion} · 仅预览，未执行恢复；差异包括记录版本变化。</p>{diff.map(r=><div className="record-row" key={r.kind}><span>{labels[r.kind]??r.kind}</span><small>新增 {r.added} · 移除 {r.removed} · 变化 {r.changed} · 不变 {r.unchanged}</small></div>)}</div>}
 {comparedVersion&&pending&&<p className="muted small">有待同步或冲突操作，请处理后重新比较。</p>}{comparedVersion&&stale&&<p className="muted small">预览已过期，请重新比较。</p>}{restore&&comparedVersion&&<><ArchiveRestoreFields key={comparisonEpoch} candidates={restore.candidates} excluded={restore.excluded} disabled={busy||stale||pending} selected={selected} onSelection={setSelected} onRestore={applyRestore}/></>}
 {importError&&<p role="alert">{importError}</p>}{importPreview&&comparedVersion&&<ArchiveImportTasks key={comparisonEpoch} preview={importPreview} disabled={busy||stale||pending} onImport={applyImport}/>}
 <button type="button" className="secondary" disabled={busy} onClick={()=>void run(signal=>compare(archive,signal))}>重新比较</button></div>}
 <p className="muted small">目前仅支持上述选择性属性恢复与普通待办任务复制；完整数据库恢复、其他领域导入及附件追加尚未接入。不会覆盖工作空间或重放历史操作。</p></div>;
}
