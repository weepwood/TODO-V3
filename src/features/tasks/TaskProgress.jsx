import React from 'react';
import {PropertyPopover} from '../../components/EditableProperty.jsx';
import {NumberField} from '../../ui.jsx';
import {taskProgress,tracksProgress,taskProgressQA} from '../../core/task-progress.ts';

// V3 passes exact aggregate counts rather than a fabricated legacy checklist.
function progressValue(task,summary){
 if(task.status==='completed')return 100;
 if(task.status==='skipped')return null;
 if(task.manualProgress!==undefined)return taskProgress(task);
 if(summary===undefined)return taskProgress(task);
 return summary?.total?Math.floor(100*summary.done/summary.total):null;
}
export function ProgressValue({task,compact=false,summary=/** @type {{total:number,done:number}|null|undefined} */(undefined)}){
 const value=progressValue(task,summary);
 if(value===null)return <span className="muted">{summary===null?"检查项过多，自动进度暂不可计算":"未记录"}</span>;
 return <span className={'task-progress-value'+(compact?' compact':'')} title={(task.status==='completed'?'已完成':task.manualProgress!==undefined?'手动进度':'检查清单进度')+' '+value+'%'}><progress aria-label={task.title+' 任务进度'} max={100} value={value}/><span>{value}%</span></span>;
}
export function TaskProgressEditor({task,onChange,editable=taskProgressQA,disabled=false,summary=/** @type {{total:number,done:number}|null|undefined} */(undefined)}){
 const manual=task.manualProgress!==undefined;
 if(!editable||disabled)return <ProgressValue task={task} summary={summary}/>;
 return <PropertyPopover label="任务进度" value={<ProgressValue task={task} summary={summary}/>}>{close=><div className="task-progress-editor">
 <p className="muted small">进度与任务完成独立。100% 不会自动完成任务。</p>
 <button type="button" className="secondary compact" aria-pressed={!manual} onClick={()=>onChange(undefined,task.manualProgress)}>自动 · 检查清单</button>
 <button type="button" className="secondary compact" aria-pressed={manual} disabled={!manual&&summary===null} onClick={()=>onChange(progressValue(task,summary)??0,task.manualProgress)}>手动 · 百分比</button>
 {manual&&<NumberField label="手动任务进度" value={task.manualProgress} min={0} max={100} unit="%" onCommit={value=>onChange(value,task.manualProgress)}/>}
 {!manual&&(summary===undefined?!tracksProgress(task):summary!==null&&summary.total===0)&&<p className="muted small">添加检查项后自动计算进度。</p>}
 <button className="primary compact" type="button" onClick={close}>完成设置</button>
 </div>}</PropertyPopover>;
}
