import {useEffect,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronDown,Clock3,Flag,List,Timer} from 'lucide-react';
import type {EntityId} from '../../../core/v3/contracts.ts';
import {TASK_NOTES_LIMIT} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {draftFromTask,draftStatus,persistDraft,type TaskDraft} from '../../tasks/v3/task-draft.ts';
import {canScheduleRow} from '../../tasks/v3/row-presentation.ts';
import {priorityFromInput,temporalLabel} from '../../tasks/v3/task-intents.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneChecklist} from './PhoneChecklist.tsx';
import {useGrowingInput} from './useGrowingInput.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import {priorityNames} from './PhoneRows.tsx';

type Detail=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type Props={app:V3Application;id:EntityId;guard:LeaveGuard;back:()=>void;saved:()=>void};

export default function PhoneDetail({app,id,guard,back,saved}:Props){
 const [detail,setDetail]=useState<Detail>(),[draft,setDraft]=useState<TaskDraft>();
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[attempt,retry]=useState(0);
 const [item,onItem]=useState(''),[checking,setChecking]=useState(false);
 const checkPending=(value:boolean)=>{guard.current.busy=value;setChecking(value)};
 const [conflict,setConflict]=useState(false);
 useEffect(()=>{
  let live=true;
  app.taskDetail(id).then(result=>{
   if(!live)return;
   if(!result||result.task.status==='deleted'){setError('任务已移除。');return}
   setDetail(result);setDraft(draftFromTask(result.task));
  }).catch(()=>{if(live)setError('任务详情读取失败。')});
  return ()=>{live=false};
 },[app,id,attempt]);
 const titleInput=useGrowingInput(draft?.fields.title);
 const status=draft&&draftStatus(draft);
 guard.current.dirty=!!status?.dirty||!!item.trim();
 const reload=()=>{
  if(guard.current.dirty&&!window.confirm('放弃当前编辑并读取最新内容？'))return;
  setError('');setConflict(false);onItem('');setDraft(undefined);setDetail(undefined);retry(n=>n+1);
 };
 const save=async()=>{
  if(!draft||!detail||!status?.valid||!status.dirty||guard.current.busy||item.trim())return;
  guard.current.busy=true;setBusy(true);setError('');
  try{
   await persistDraft(app,draft,detail.viewVersion);
   guard.current.dirty=false;saved();
  }catch(reason){
   const changed=reason instanceof Error&&reason.message==='view-changed';
   setConflict(changed);
   setError(changed?'这项任务已在其他地方修改。你的编辑仍在这里，复制需要的内容后再读取新版。':'保存失败，已保留编辑。请检查内容后重试。');
  }finally{guard.current.busy=false;setBusy(false)}
 };
 const timing=draft?.timing;
 const start=timing?.start,deadline=timing?.deadline;
 return <PhoneDialog title="任务详情" back={back}>
  <section className="phone-detail">
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy||checking} aria-label="返回"><ChevronLeft size={24}/>返回</button>
    <h2 data-initial-focus tabIndex={-1}>任务详情</h2>
    <button type="button" disabled={busy||checking||!!item.trim()||!status?.valid||!status.dirty||conflict} onClick={()=>void save()}>{busy?'保存中':'保存'}</button>
   </header>
   <div className="phone-editor">
    {error&&<div role="alert">{error}{(!draft||conflict)&&<button type="button" disabled={checking} onClick={reload}>{conflict?'读取新版':'重试'}</button>}</div>}
    {!draft&&!error&&<p role="status">正在读取任务…</p>}
    {draft&&detail&&timing&&<>
     <fieldset disabled={busy}>
      <div className="phone-location"><List size={16}/>{detail.list.name}{detail.task.status==='completed'?' · 已完成':''}</div>
      <textarea className="phone-edit-title" rows={1} ref={titleInput} aria-label="任务标题" value={draft.fields.title} maxLength={2000}
       onChange={e=>setDraft({...draft,fields:{...draft.fields,title:e.target.value}})}/>
      {!status?.valid&&<p role="alert">{!status?.validNotes?'请检查备注内容。':'请输入有效的任务标题。'}</p>}
      <div className="phone-properties">
       <label><span><CalendarDays size={18}/>计划日期</span>
        {canScheduleRow(draft.base)&&(!start||start.kind==='date')?
         <input aria-label="计划日期" type="date" min="1900-01-01" max="9998-12-31" value={start?.date??''}
          onChange={e=>setDraft({...draft,timing:{...timing,start:e.target.value?{kind:'date',date:e.target.value}:null}})}/>
         :<span>{temporalLabel(start??null)}</span>}
       </label>
       {deadline&&<div><span><Timer size={18}/>截止</span><span>{temporalLabel(deadline)}</span></div>}
       <label><span><Flag size={18}/>优先级</span>
        <span className="phone-choice"><select aria-label="优先级" value={draft.fields.priority} onChange={e=>setDraft({...draft,fields:{...draft.fields,priority:priorityFromInput(e.target.value)}})}>
         {priorityNames.map((name,i)=><option key={i} value={i}>{name}</option>)}
        </select><ChevronDown size={18}/></span>
       </label>
       <div><span><Clock3 size={18}/>预计时长</span><span>{timing.durationMinutes} 分钟</span></div>
      </div>
     </fieldset>
     <PhoneChecklist key={detail.task.id} app={app} initial={detail} pending={busy||checking}
      onPending={checkPending} text={item} onText={onItem}/>
     {status?.dirty&&!!item.trim()&&<p className="phone-meta">先添加或清空新检查项，再保存任务。</p>}
     <fieldset disabled={busy}>
      <label className="phone-note">备注
       <textarea rows={5} placeholder="补充任务细节…" aria-label="任务备注" maxLength={TASK_NOTES_LIMIT*2} value={draft.fields.notes}
        onChange={e=>setDraft({...draft,fields:{...draft.fields,notes:e.target.value}})}/>
      </label>
     </fieldset>
     {detail.blockers.length>0&&<p className="phone-warning">还有 {detail.blockers.length} 项前置任务未完成</p>}
     {detail.assignedTags.length>0&&<p className="phone-meta">标签　{detail.assignedTags.map(tag=>tag.name).join('、')}</p>}
    </>}
   </div>
  </section>
 </PhoneDialog>;
}
