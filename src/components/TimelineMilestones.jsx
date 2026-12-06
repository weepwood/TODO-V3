import React,{useState} from 'react';
import {Diamond} from 'lucide-react';
import {Modal,Field} from '../ui.jsx';
import {DateControl} from './DatePicker.jsx';
import {validDate} from '../core/domain.js';
import {MAX_MILESTONES,setMilestone,removeMilestone} from '../core/timeline-milestone-preferences.js';

function MilestoneDialog({marks,tasks,today,compact,onChange,draft,open,onExited,onClose,onRestoreFocus,missingLabel='原任务已不存在'}){
 const taskMap=new Map(tasks.map(t=>[t.id,t])),task=draft&&taskMap.get(draft.taskId),existing=draft&&marks.find(m=>m.taskId===draft.taskId);
 const [date,setDate]=useState(draft?.date||today),[error,setError]=useState('');
 const eligible=task&&!task.deletedAt&&['pending','completed'].includes(task.status);
 const save=()=>{const next=setMilestone(marks,draft.taskId,date);if(next===marks){setError('日期未改变或里程碑已达容量。');return}if(onChange(next))onClose();else setError('保存失败，原标记未改变。')};
 const remove=()=>{if(onChange(removeMilestone(marks,draft.taskId)))onClose();else setError('移除失败。')};
 return <Modal open={open} onExited={onExited} title="编辑里程碑" className="task-period-dialog" sheet={compact} dismissOnOutside={false} onClose={onClose} onCloseAutoFocus={e=>{e.preventDefault();onRestoreFocus()}}>
 <div className="custom-field-form"><strong>{task?.title||missingLabel}</strong>
 <p className="muted small">里程碑是当前设备的日期标记，不改变任务计划、截止期限或完成状态，不同步到其他设备。</p>
 <Field label="交付节点日期"><DateControl label="里程碑日期" value={date} onChange={setDate} draftMode/></Field>
 {!eligible&&<p role="status">原任务不可用，仅可移除标记。</p>}{error&&<p role="alert">{error}</p>}
 <div className="dialog-actions">{existing&&<button type="button" className="secondary" onClick={remove}>移除标记</button>}<button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!eligible||!validDate(date)||existing?.date===date||!existing&&marks.length>=MAX_MILESTONES} onClick={save}>保存里程碑</button></div>
 </div></Modal>;
}
export function MilestoneManager({marks,tasks,scope,today,compact,onChange,draft,open,session,onExited,onClose,onOpen,onRestoreFocus,missingLabel='原任务已不存在'}){
 const taskMap=new Map(tasks.map(t=>[t.id,t])),rows=marks.filter(m=>!scope||!taskMap.has(m.taskId)||taskMap.get(m.taskId).listId===scope);
 return <>
 {draft&&<MilestoneDialog key={session} {...{marks,tasks,today,compact,onChange,draft,open,onExited,onClose,onRestoreFocus,missingLabel}}/>}
 <details className="timeline-unscheduled timeline-milestone-manager"><summary>管理里程碑 · {rows.length} 项</summary>
 <small className="muted">当前清单范围的本机标记；可编辑范围外日期，移除标记不会删除任务。</small>
 <div>{rows.map(m=>{const t=taskMap.get(m.taskId);return <button type="button" key={m.taskId} className="secondary timeline-unplanned-task" onClick={e=>onOpen(m.taskId,m.date,e.currentTarget)}><Diamond size={14}/><span>{t?.title||missingLabel}{t?.deletedAt?'（回收站）':''}</span><small>{m.date}</small></button>})}</div>
 {!rows.length&&<small className="muted">点击时间线任务旁的菱形按钮添加。</small>}
 </details></>;
}
export function PhaseSummary({phase,showProgress}){
 return <div className="timeline-phase-summary">
 <strong>{phase.label}</strong><span>{phase.completed}/{phase.total} 项完成 · {phase.completion}%</span>
 <span>{phase.start?phase.start+' — '+phase.end:'未安排日期'}{phase.unscheduled?' · '+phase.unscheduled+' 项未安排':''}</span>
 {showProgress&&<span>已记录进度均值 {phase.recordedProgress===null?'—':phase.recordedProgress+'%'}（{phase.known}/{phase.total} 项有进度）</span>}
 </div>;
}
