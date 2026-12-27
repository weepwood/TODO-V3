import {memo,useMemo,useRef,useState} from 'react';
import {useProjectArchives} from './useProjectArchives.ts';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import {uuid} from '../../../core/v3/contracts.ts';
import {projectReviewSummary,PROJECT_ARCHIVE_LIMIT} from '../../../core/v3/project-archive.ts';
import type {ProjectArchive,ProjectArchiveTask} from '../../../core/v3/project-archive.ts';
import {readProjectArchiveMarks} from '../../../core/v3/timeline.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {Run} from './TaskOrganization.tsx';
type Props={app:V3Application;version:Cursor;scope:EntityId|null;zone:string;preferences:UiPreferences;disabled:boolean;run:Run};
const fmt=(n:number|null)=>n===null?'未知':String(Math.round(n*10)/10);
const markState:Record<string,string>={missing:'缺失',moved:'已移出',onTime:'按期完成',late:'延期完成',due:'到期未完成',upcoming:'未来节点'};
const membershipState:Record<string,string>={missing:'缺失',moved:'已移出',retained:'仍在项目'};
function exportArchive(value:ProjectArchive){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='TODO-项目'+(value.kind==='baseline'?'基线':'复盘')+'-'+value.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const planText=(t:ProjectArchiveTask|undefined)=>{
 if(!t)return '不可用';
 const temporal=(v:ProjectArchiveTask['start'])=>v===null?'未设置':v.kind==='date'?v.date:v.kind==='floating'?v.dateTime.replace('T',' '):v.timestamp;
 return '计划 '+temporal(t.start)+' · 截止 '+temporal(t.deadline)+(t.period?' · 周期 '+t.period.start+' → '+t.period.end:'')+(t.plan?.segments.length?' · '+t.plan.segments.length+' 个补充段':'')+(t.plan?.locked?' · 锁定':'');
};
function ArchiveDetails({value,disabled}:{value:ProjectArchive;disabled:boolean}){
 return <div className="review-section">
  <div className="record-row"><strong>{value.name} · {value.kind==='baseline'?'项目基线':'项目复盘'}</strong><button type="button" className="secondary compact" disabled={disabled} onClick={()=>{if(!disabled)exportArchive(value)}}>导出归档 JSON</button></div>
  <small>{value.capturedAt} · {value.zone} · 游标 {value.cursor} · 视图 {value.viewVersion}</small>
  <ArchiveBody value={value}/>
 </div>;
}
// An immutable snapshot does not depend on the next review's draft.
const ArchiveBody=memo(function ArchiveBody({value}:{value:ProjectArchive}){
 const summary=value.kind==='review'?projectReviewSummary(value):null;
 const current=new Map(value.tasks.map(t=>[t.id,t]));
 const original=new Map(value.kind==='review'?value.baseline?.tasks.map(t=>[t.id,t] as const):[]);
 return summary&&value.kind==='review'?<>
   <div className="timeline-cpm-metrics">
    <div><small>当前项目成员完成</small><strong>{summary.completed}/{summary.total} 项</strong></div>
    <div><small>当前成员预计工时</small><strong>{summary.estimate} 分钟</strong></div>
    <div><small>当前成员记录专注</small><strong>{fmt(summary.recordedFocus)} 分钟</strong><small>有有效记录 {summary.knownFocus}/{summary.total} 项</small></div>
    <div><small>相对基线新增成员</small><strong>{summary.added===null?'无基线':summary.added+' 项'}</strong></div>
   </div>
   <p className="muted small">当前归属的累计记录专注不是完整实际工时，也不代表只在该项目期间投入。基线对照仅将冻结后完成、且冻结后至完成前的有效不重叠专注作为匹配样本；缺失记录不计作零。</p>
   {value.baseline?<details><summary>原计划与结束状态对照 · {summary.rows.length} 项</summary>
    <p>原基线 {value.baseline.capturedAt} · {summary.rows.filter(r=>r.membership==='moved').length} 项移出 · {summary.rows.filter(r=>r.membership==='missing').length} 项缺失 · {summary.rows.filter(r=>r.changed===true).length} 项计划变更。</p>
    <p>匹配 {summary.matched} 项 · 原估时 {fmt(summary.matched?summary.estimated:null)} 分钟 · 记录专注 {fmt(summary.matched?summary.recorded:null)} 分钟 · 差值 {fmt(summary.bias)} 分钟。</p>
    {summary.rows.map(r=><div key={r.id} className="record-row"><div><span>{r.title}</span><small style={{display:'block'}}>原：{planText(original.get(r.id))}</small><small style={{display:'block'}}>归档：{planText(current.get(r.id))}</small></div><small>{membershipState[r.membership]} · {r.completedAfterBaseline?'冻结后完成':r.completed?'归档时已完成':'未确认完成'} · {r.originalMinutes} → {fmt(r.currentMinutes)} 分钟{r.changed?' · 计划变化':''} · 匹配专注 {fmt(r.focusMinutes)}</small></div>)}
   </details>:<p className="muted small">未冻结项目基线，不能推断原始计划及其偏差。</p>}
   {([['基线里程碑',summary.baselineMarks],['归档时里程碑',summary.marks]] as const).map(([label,rows])=><details key={label}><summary>{label} · {rows.length} 项</summary>{rows.map(r=><div key={r.taskId} className="record-row"><span>{r.title}</span><small>{r.date} · {markState[r.state]}{r.completed?' · 完成 '+r.completed:''}</small></div>)}</details>)}
   <details><summary>归档时任务及累计记录专注 · {value.tasks.length} 项</summary>{value.tasks.map((t,i)=><div key={t.id} className="record-row"><div><span>{t.title}</span><small style={{display:'block'}}>{planText(t)}</small></div><small>{t.listId!==value.listId?'已移出 · ':''}{t.status==='completed'?'已完成':'待办'} · 预计 {t.durationMinutes} · 记录专注 {fmt(value.focus[i].all)} 分钟</small></div>)}</details>
   <h4>经验总结</h4><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value.notes||'未填写总结'}</p>
  </>:<>
   <p>{value.tasks.length} 项任务 · 原估时 {value.tasks.reduce((n,t)=>n+t.durationMinutes,0)} 分钟 · {value.marks.length} 项里程碑。</p>
   <details><summary>冻结任务</summary>{value.tasks.map(t=><div key={t.id} className="record-row"><div><span>{t.title}</span><small style={{display:'block'}}>{planText(t)}</small></div><small>{t.status==='completed'?'已完成':'待办'} · {t.durationMinutes} 分钟</small></div>)}</details>
   <details><summary>冻结里程碑</summary>{value.marks.map(m=><div key={m.taskId} className="record-row"><span>{current.get(m.taskId)?.title}</span><small>{m.date}</small></div>)}</details>
  </>;
});
export function ProjectArchivePanel({app,version,scope,zone,preferences,disabled,run}:Props){
 const [open,setOpen]=useState(false),[saving,setSaving]=useState(false);
 const project=useMemo(()=>({app,scope}),[app,scope]);
 const active=useRef(project);active.current=project;
 const [draft,setDraft]=useState<{project:typeof project;notes:string}|null>(null);
 const [selection,setSelection]=useState<{project:typeof project;id:EntityId;savedFrom?:Cursor}|null>(null);
 const [failure,setFailure]=useState<{project:typeof project;error:string}|null>(null);
 const notes=draft?.project===project?draft.notes:'';
 const selected=selection?.project===project?selection.id:null;
 const {catalog,detail,entry}=useProjectArchives(app,version,open,selected);
 const data=catalog.data,value=detail.data;
 const updating=saving||!!selected&&selection?.savedFrom===version;
 const missing=!!selected&&!!data&&!entry&&!updating;
 const baseline=data?.rows.find(r=>r.kind==='baseline'&&r.listId===scope);
 const locked=disabled||updating||!scope||!data||data.pendingCount>0||data.rows.length>=PROJECT_ARCHIVE_LIMIT;
 const capture=async(kind:'baseline'|'review')=>{
  if(locked||!scope||kind==='baseline'&&baseline||kind==='review'&&baseline&&baseline.zone!==zone)return;
  try{
   const marks=readProjectArchiveMarks(preferences),id=uuid(crypto.randomUUID(),'entity');
   if(!confirm(kind==='baseline'?'冻结当前项目成员、计划及里程碑？此基线不可覆盖。':'保存当前项目复盘快照？不会删除或关闭项目，快照不可修改。'))return;
   setSaving(true);setFailure(null);
   await run(()=>app.captureProjectArchive(id,scope,kind,zone,marks,kind==='review'?notes:'',version),()=>{
    if(active.current!==project)return;
    setSelection({project,id,savedFrom:version});
    if(kind==='review')setDraft(null);
   });
  }catch(e){if(active.current===project)setFailure({project,error:String(e)})}
  finally{setSaving(false)}
 };
 return <details className="timeline-unscheduled" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>项目历史归档与复盘</summary>
  <p className="muted small">本机不可变快照，不会删除、关闭或移动真实任务。每个清单可冻结一次基线，再保存多次复盘。请选择清单创建；历史目录不依赖当前清单是否仍存在。</p>
  {failure?.project===project&&<p role="alert">{failure.error}</p>}
  {updating&&<p role="status">{saving?'正在保存项目归档…':'已保存，正在更新归档目录…'}</p>}
  {catalog.error&&<p role="alert">{catalog.error} <button type="button" className="text-link" onClick={catalog.retry}>重试</button></p>}
  {open&&!data&&!catalog.error&&!updating&&<p role="status">正在读取归档目录…</p>}
  {data&&<>
   <small>已保存 {data.rows.length}/{PROJECT_ARCHIVE_LIMIT} 份本机归档{data.pendingCount?' · 请先同步 '+data.pendingCount+' 项待确认操作后保存':''}</small>
   {scope&&<div className="v3-form">
    {baseline?<small>基线已冻结：{baseline.capturedAt}</small>:<button type="button" className="secondary compact" disabled={locked} onClick={()=>void capture('baseline')}>冻结项目基线</button>}
    <label>经验总结（仅写入本次复盘，离开页面或切换项目不保留草稿）<textarea aria-label="项目复盘总结" maxLength={8000} value={notes} disabled={locked} onChange={e=>setDraft({project,notes:e.target.value})}/></label>
    {!baseline&&<small>没有基线也可保存现状，但不生成原计划偏差。</small>}
    <button type="button" className="primary compact" disabled={locked||!!baseline&&baseline.zone!==zone} onClick={()=>void capture('review')}>保存项目复盘</button>
    {baseline&&baseline.zone!==zone&&<small>请切换到基线原时区 {baseline.zone} 后保存复盘。</small>}
   </div>}
   {!scope&&<small>选择单个项目清单后可冻结或保存。</small>}
   <details open={selected!==null||undefined}><summary>全部归档目录 · {data.rows.length} 份</summary>
    {data.rows.map(r=><div className="record-row" key={r.id}><button type="button" className="text-link" aria-pressed={selected===r.id} disabled={updating} onClick={()=>{if(!updating&&r.id!==selected)setSelection({project,id:r.id})}}>{r.name} · {r.kind==='baseline'?'基线':'复盘'}</button><small>{r.capturedAt} · {r.taskCount} 项</small></div>)}
   </details>
   {missing&&<p role="alert">当前目录没有这份归档，请重新选择。<button type="button" className="text-link" onClick={catalog.retry}>重试</button></p>}
   {detail.error&&<p role="alert">{detail.error} <button type="button" className="text-link" onClick={detail.retry}>重试</button></p>}
   {entry&&!value&&!detail.error&&<small role="status">正在读取快照…</small>}
   {value&&<ArchiveDetails value={value} disabled={updating}/>}
  </>}
 </details>;
}
