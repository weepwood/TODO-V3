import {useState} from 'react';
import type {ComponentType,ReactNode} from 'react';
import {EditableProperty,PropertyPopover} from '../../../components/EditableProperty.jsx';
import {SharedDateControl as Day} from '../../../components/TypedControls.ts';
import {validExecutionHold} from '../../../core/v3/contracts.ts';
import type {Cursor,TaskRow,ExecutionHold} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {executionHoldLabel} from '../../../core/v3/next-action.ts';
import {localDay} from './workspace-metadata.ts';
import type {Run} from './TaskOrganization.tsx';
type Props={app:V3Application;task:TaskRow;version:Cursor;disabled:boolean;run:Run};
const Property=EditableProperty as unknown as ComponentType<{label:string;value:ReactNode;readOnly:boolean;children:ReactNode}>;
const Popover=PropertyPopover as unknown as ComponentType<{label:string;value:ReactNode;className:string;disabled:boolean;children:(close:()=>void)=>ReactNode}>;
function HoldForm({app,task,version,disabled,run,close}:Props&{close:()=>void}){
 const [initial]=useState(()=>({version,revision:task.revision,id:task.id}));
 const [kind,setKind]=useState<ExecutionHold['kind']|'none'>(task.executionHold?.kind??'none');
 const [date,setDate]=useState(task.executionHold?.date??localDay());
 const [reason,setReason]=useState(task.executionHold?.reason??'');
 const stale=initial.version!==version||initial.revision!==task.revision||initial.id!==task.id;
 const locked=disabled||stale||task.status!=='pending';
 const hold=kind==='none'?null:{kind,date,reason:reason.trim()};
 const valid=hold===null||validExecutionHold(hold);
 return <form onSubmit={e=>{e.preventDefault();if(!locked&&valid)void run(()=>app.executeFromView({type:'task.patch',id:initial.id,baseRevision:initial.revision,patch:{executionHold:hold}},initial.version),close)}}>
  <h4>执行状态</h4>
  <div className="v3-form"><label>执行方式<select aria-label="执行方式" value={kind} disabled={locked} onChange={e=>setKind(e.target.value as typeof kind)}><option value="none">正常执行</option><option value="waiting">等待外部事项</option><option value="snoozed">暂缓</option></select></label>
  {kind!=='none'&&<><Day label={kind==='waiting'?'跟进日期':'恢复日期'} value={date} disabled={locked} draftMode onChange={setDate}/><label>{kind==='waiting'?'等待原因（必填）':'暂缓原因（可选）'}<input aria-label="执行搁置原因" maxLength={500} value={reason} disabled={locked} onChange={e=>setReason(e.target.value)}/></label></>}
  <small>{kind==='waiting'?'跟进日到期后进入待跟进队列，需主动恢复执行。启用本机通知后，当天09:00起提醒一次。':kind==='snoozed'?'到期后重新参与行动建议，仍遵守计划日期及依赖。':'正常参与行动建议。'} 不改变计划、截止时间或已有提醒。</small>
  {stale&&<small role="alert">任务已变化，请关闭后重新打开。</small>}
  <div className="property-popover-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="submit" className="primary" disabled={locked||!valid}>保存执行状态</button></div></div>
 </form>;
}
export function TaskExecutionHold(props:Props){
 const {task,disabled}=props,label=executionHoldLabel(task,localDay())??'正常执行';
 return <Property label="执行状态" value={label} readOnly={task.status!=='pending'}><Popover label="执行状态" value={label} className="schedule-property-popover" disabled={disabled}>{close=><HoldForm {...props} close={close}/>}</Popover></Property>;
}
