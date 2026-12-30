import {useEffect,useState} from 'react';
import {Bell,ChevronLeft,ChevronRight,List,Tag,Timer} from 'lucide-react';
import type {EntityId} from '../../../core/v3/contracts.ts';
import {TASK_NOTES_LIMIT} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {draftConflict,draftFromTask,draftStatus,persistDraft,rebaseDraft,type TaskDraft} from '../../tasks/v3/task-draft.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import type {WorkspaceContext} from './useMobileTasks.ts';
import {PhoneProperties} from './PhoneProperties.tsx';
import {PhoneChecklist} from './PhoneChecklist.tsx';
import {PhoneSubtasks} from './PhoneSubtasks.tsx';
import {useGrowingInput} from './useGrowingInput.ts';
import {PhoneDialog} from './PhoneDialog.tsx';

type Detail=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type Props={app:V3Application;id:EntityId;context?:WorkspaceContext;refresh:()=>void;guard:LeaveGuard;back:()=>void;openFocus:()=>void;openMove:()=>void;openTags:()=>void;openReminders:()=>void;saved:()=>void};
type ConflictState=
 |{kind:'needs-read'}
 |{kind:'choice';latest:Detail}
 |{kind:'blocked';latest:Detail}
 |{kind:'unavailable';deleted:boolean};

export default function PhoneDetail({app,id,context,refresh,guard,back,saved,openFocus,openMove,openTags,openReminders}:Props){
 const [detail,setDetail]=useState<Detail>(),[draft,setDraft]=useState<TaskDraft>();
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[attempt,retry]=useState(0);
 const [editingStep,stepDirty]=useState(false);
 const [item,onItem]=useState(''),[checking,setChecking]=useState(false);
 const checkPending=(value:boolean)=>{guard.current.busy=value;setChecking(value)};
 const [invalid,onInvalid]=useState(false);
 const [conflict,setConflict]=useState<ConflictState>();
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
 guard.current.dirty=!!status?.dirty||invalid||!!item.trim()||editingStep;
 const tags=detail?.assignedTags.map(tag=>tag.name).join('、');
 const location=detail&&[detail.list.name,detail.section?.name].filter(Boolean).join(' / ');
 const reload=()=>{
  if(guard.current.dirty&&!window.confirm('放弃当前编辑并读取最新内容？'))return;
  setError('');setConflict(undefined);stepDirty(false);onItem('');onInvalid(false);setDraft(undefined);setDetail(undefined);retry(n=>n+1);
 };
 const readLatest=async()=>{
  if(!draft||busy||checking)return;
  setChecking(true);setError('');
  try{
   const latest=await app.taskDetail(id);
   if(!latest){
    setConflict({kind:'unavailable',deleted:false});
    setError('未读取到最新版，任务可能已删除。草稿仍保留，不能写回，请重试读取。');
    return;
   }
   if(latest.task.status==='deleted'){
    setConflict({kind:'unavailable',deleted:true});
    setError('任务已删除，草稿仍保留，不能写回。请重试读取确认。');
    return;
   }
   const compared=draftConflict(draft,latest.task);
   setDetail(latest);
   if(compared.changed.other){
    setConflict({kind:'blocked',latest});
    setError('最新版还修改了优先级、计划、积分、进度、清单或任务状态等内容。为避免覆盖，请退出后重新编辑。');
    return;
   }
   if(compared.sameAsDraft.title&&compared.sameAsDraft.notes){
    setDraft(rebaseDraft(draft,latest.task,'keep-mine'));
    setConflict(undefined);setError('');
    return;
   }
   setConflict({kind:'choice',latest});
   setError('');
  }catch{
   setConflict({kind:'unavailable',deleted:false});
   setError('读取最新版失败，草稿仍保留。请重试读取。');
  }finally{setChecking(false)}
 };
 const adoptConflict=(choice:'keep-mine'|'use-latest')=>{
  if(!draft||!conflict||conflict.kind!=='choice')return;
  setDraft(rebaseDraft(draft,conflict.latest.task,choice));
  setDetail(conflict.latest);setConflict(undefined);setError('');
 };
 const save=async()=>{
  if(!draft||!detail||conflict||editingStep||invalid||!status?.valid||!status.dirty||guard.current.busy||item.trim())return;
  guard.current.busy=true;setBusy(true);setError('');
  try{
   await persistDraft(app,draft,detail.viewVersion);
   guard.current.dirty=false;saved();
  }catch(reason){
   const changed=reason instanceof Error&&reason.message==='view-changed';
   if(changed)setConflict({kind:'needs-read'});
   setError(changed?'这项任务已在其他地方修改。你的编辑仍在这里，请读取新版并核对后再保存。':'保存失败，已保留编辑。请检查内容后重试。');
  }finally{guard.current.busy=false;setBusy(false)}
 };
 return <PhoneDialog title="任务详情" back={back}>
  <section className="phone-detail">
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy||checking} aria-label="返回"><ChevronLeft size={24}/>返回</button>
    <h2 data-initial-focus tabIndex={-1}>任务详情</h2>
    <button type="button" disabled={busy||checking||editingStep||!!item.trim()||invalid||!status?.valid||!status.dirty||!!conflict} onClick={()=>void save()}>{busy?'保存中':'保存'}</button>
   </header>
   {detail&&<p className="phone-save-state" role="status">
    <span data-attention={!!conflict||undefined}>{busy?'正在保存…':conflict?'请核对修改':guard.current.dirty?'有未保存的修改':'已存于本机'}</span>
    {context&&<span data-attention={!!context.rejection||undefined}>{context.rejection?'同步异常，请在桌面端处理':context.pendingCount?'工作区待同步 '+context.pendingCount+' 项':'工作区无待同步操作'}</span>}
   </p>}
   <div className="phone-editor phone-task-editor">
    {error&&<div role="alert">{error}{(!draft||conflict)&&<button type="button" disabled={checking} onClick={conflict?readLatest:reload}>{conflict?'读取新版':'重试'}</button>}</div>}
    {!draft&&!error&&<p role="status">正在读取任务…</p>}
    {draft&&detail&&<>
     <fieldset className="phone-card" disabled={busy||checking}>
      {detail.task.status==='pending'?<button type="button" className="phone-location" aria-label="移动任务"
       aria-description={location} disabled={busy||checking||!!conflict||guard.current.dirty} onClick={openMove}>
       <List size={16}/><span>{location}</span><span className="phone-move-label">移动</span><ChevronRight size={16}/>
      </button>:<div className="phone-location"><List size={16}/>{location} · 已完成</div>}
      <textarea className="phone-edit-title" rows={1} ref={titleInput} aria-label="任务标题" value={draft.fields.title} maxLength={2000}
       onChange={e=>setDraft({...draft,fields:{...draft.fields,title:e.target.value}})}/>
      {!status?.valid&&<p role="alert">{!status?.validNotes?'请检查备注内容。':'请输入有效的任务标题。'}</p>}
      <PhoneProperties draft={draft} update={setDraft} invalid={invalid} onInvalid={onInvalid}/>
      {detail.task.status==='pending'&&<button type="button" className="phone-task-tags" aria-label="管理提醒"
       disabled={busy||checking||!!conflict||guard.current.dirty} onClick={openReminders}>
       <Bell size={18}/>提醒<span>管理提醒</span><ChevronRight size={18}/>
      </button>}
      {detail.task.status==='pending'?<button type="button" className="phone-task-tags" aria-label="编辑标签"
       aria-description={tags||'未选择标签'} disabled={busy||checking||!!conflict||guard.current.dirty} onClick={openTags}>
       <Tag size={18}/>标签<span>{tags||'添加标签'}</span><ChevronRight size={18}/>
      </button>:tags&&<p className="phone-meta">标签　{tags}</p>}
      {detail.task.status==='pending'&&<button type="button" className="phone-open-focus"
       disabled={busy||checking||guard.current.dirty} onClick={openFocus}>
       <Timer size={18}/>前往专注<ChevronRight size={18}/>
      </button>}
     </fieldset>
     {/* Keep checklist pagination and editor state stable while task fields re-read. */}
     <PhoneChecklist key={detail.task.id} app={app} initial={detail} pending={busy||checking}
      onPending={checkPending} stepDirty={stepDirty} text={item} onText={onItem}/>
     {status?.dirty&&editingStep&&<p className="phone-meta">请先保存或取消检查项修改，再保存任务。</p>}
     {status?.dirty&&!!item.trim()&&<p className="phone-meta">先添加或清空新检查项，再保存任务。</p>}
     <PhoneSubtasks app={app} id={id} version={context?.viewVersion??detail.viewVersion} refresh={refresh}/>
     {(conflict?.kind==='choice'||conflict?.kind==='blocked')&&<div className="phone-detail-compare" role="group" aria-label="任务详情冲突核对">
      <span role="status">请核对任务标题和备注的最新内容</span>
      <div className="phone-detail-compare-grid">
       <div><strong>我的标题</strong><p>{draft.fields.title||'（空）'}</p><strong>我的备注</strong><p>{draft.fields.notes||'（空）'}</p></div>
       <div><strong>最新版标题</strong><p>{conflict.latest.task.title||'（空）'}</p><strong>最新版备注</strong><p>{conflict.latest.task.notes||'（空）'}</p></div>
      </div>
      {conflict.kind==='choice'&&<div className="phone-detail-compare-actions">
       <button type="button" disabled={busy||checking} onClick={()=>adoptConflict('use-latest')}>使用最新版</button>
       <button type="button" disabled={busy||checking} onClick={()=>adoptConflict('keep-mine')}>保留我的修改</button>
      </div>}
     </div>}
     <fieldset className="phone-card" disabled={busy||checking}>
      <label className="phone-note">备注
       <textarea rows={5} placeholder="补充任务细节…" aria-label="任务备注" maxLength={TASK_NOTES_LIMIT*2} value={draft.fields.notes}
        onChange={e=>setDraft({...draft,fields:{...draft.fields,notes:e.target.value}})}/>
      </label>
     </fieldset>
     {detail.blockers.length>0&&<p className="phone-warning">还有 {detail.blockers.length} 项前置任务未完成</p>}
    </>}
   </div>
  </section>
 </PhoneDialog>;
}
