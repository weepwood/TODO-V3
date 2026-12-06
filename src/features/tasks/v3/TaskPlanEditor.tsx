import {useState} from 'react';
import type {TaskRow,Cursor,TaskPlan} from '../../../core/v3/contracts.ts';
import {canonical,validateTaskPlan} from '../../../core/v3/contracts.ts';
import {currentPlan,resolvedWall} from '../../../core/v3/plan-blocks.ts';
import {Modal} from '../../../ui.jsx';
import {newEntityId} from './task-intents.ts';
import type {Run} from './TaskOrganization.tsx';
import type {V3Application} from '../../../services/v3/web-session.ts';
export function TaskPlanEditor({app,task,version,currentVersion,disabled,run,onClose}:{app:V3Application;task:TaskRow;version:Cursor;currentVersion:Cursor;disabled:boolean;run:Run;onClose:()=>void}){
 const [draft,setDraft]=useState<TaskPlan>(()=>currentPlan(task)),[error,setError]=useState('');
 const original=currentPlan(task),changed=canonical(draft)!==canonical(original),stale=currentVersion!==version;
 const locked=original.locked;
 const close=()=>{if(disabled)return;if(!changed||window.confirm('放弃尚未保存的时间块？'))onClose()};
 const save=()=>void run(async()=>{
  try{
   if(stale||disabled)throw Error('任务已变化，请重新打开时间块编辑');
   validateTaskPlan(draft);
   for(const s of draft.segments)if(!original.segments.some(p=>p.id===s.id&&p.dateTime===s.dateTime)&&!resolvedWall(s.dateTime))throw Error('当地时间不存在或不能唯一解析');
   await app.executeFromView({type:'task.plan',id:task.id,baseRevision:task.revision,plan:draft},version);
  }catch(e){setError(String(e));throw e}
 },onClose);
 return <Modal title="规划时间块" open onClose={close} onExited={undefined} description={undefined} onCloseAutoFocus={undefined} onPresented={undefined}>
  <p className="muted">预计时长 {task.durationMinutes} 分钟；实际日程占用独立设置。补充时间段使用本地浮动时间。</p>
  {stale&&<p role="alert">任务数据已变化，请取消并重新打开。</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="v3-form">
   <label>主时间块长度（分钟）<input aria-label="主时间块长度" type="number" min={1} max={1440} placeholder={'默认 '+task.durationMinutes} disabled={disabled||locked||stale} value={draft.minutes??''} onChange={e=>setDraft(p=>({...p,minutes:e.target.value===''?null:Number(e.target.value)}))}/></label>
   <label><input aria-label="锁定计划" type="checkbox" disabled={disabled||stale} checked={draft.locked} onChange={e=>setDraft(p=>({...p,locked:e.target.checked,minutes:e.target.checked?p.minutes??task.durationMinutes:p.minutes}))}/> 锁定计划（禁止改期、调整时间块）</label>
   {locked&&<p className="muted">先保存解锁，再修改时间块。</p>}
   {draft.segments.map((s,i)=><div className="v3-form" key={s.id}>
    <label>补充时间段 {i+1}<input aria-label={'补充时间 '+(i+1)} type="datetime-local" value={s.dateTime} disabled={disabled||locked||stale} onChange={e=>setDraft(p=>({...p,segments:p.segments.map(r=>r.id===s.id?{...r,dateTime:e.target.value}:r)}))}/></label>
    <label>占用分钟<input aria-label={'补充时长 '+(i+1)} type="number" min={1} max={1440} value={s.minutes} disabled={disabled||locked||stale} onChange={e=>setDraft(p=>({...p,segments:p.segments.map(r=>r.id===s.id?{...r,minutes:Number(e.target.value)}:r)}))}/></label>
    <button className="secondary" disabled={disabled||locked||stale} onClick={()=>setDraft(p=>({...p,segments:p.segments.filter(r=>r.id!==s.id)}))}>删除补充段 {i+1}</button>
   </div>)}
   <button className="secondary" disabled={disabled||locked||stale||draft.segments.length>=30} onClick={()=>setDraft(p=>({...p,segments:[...p.segments,{id:newEntityId(),dateTime:task.start?.kind==='floating'?task.start.dateTime:'',minutes:30}]}))}>添加补充时间段</button>
  </div>
  <div className="dialog-actions"><button className="secondary" disabled={disabled} onClick={close}>取消</button><button className="primary" disabled={disabled||stale||!changed} onClick={save}>保存时间块</button></div>
 </Modal>;
}
