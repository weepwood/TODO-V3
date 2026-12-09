import {useState} from 'react';
import type {ComponentType} from 'react';
import {Modal} from '../../../ui.jsx';
import {TimeControl} from '../../../components/TimeControl.jsx';
import {readPlannerPreferences,writePlannerPreferences,validWorkHours,readWorkHours,saveWorkHours,deleteWorkHours} from '../../../core/planner-preferences.js';
import {readWeek} from '../../../core/v3/weekly-planning.ts';
import {civilWeekday} from '../../../core/civil-date.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {DialogPresentation} from './useRetainedDialog.ts';

export type PlannerPreferences=ReturnType<typeof readPlannerPreferences>;
type Hours={start:string;end:string};
type Preset=Hours&{name:string};
const Time=TimeControl as unknown as ComponentType<{label:string;value:string;required:boolean;onChange:(v:string)=>void}>;
const Dialog=Modal as unknown as ComponentType<Record<string,unknown>>;
export function PlannerHoursDialog({open,onExited,onPresented,storage,value,day,onSave,onClose}:DialogPresentation&{storage:UiPreferences;value:PlannerPreferences;day:string;onSave:(v:PlannerPreferences)=>void;onClose:()=>void}){
 const [hours,setHours]=useState<Hours>({start:value.workStart,end:value.workEnd}),[name,setName]=useState('');
 const [presets,setPresets]=useState<Preset[]>(()=>{try{return readWorkHours(storage)}catch{return []}});
 const [message,setMessage]=useState(()=>{try{readWorkHours(storage);return ''}catch(e){return String(e)}});
 const valid=validWorkHours(hours.start,hours.end),changed=hours.start!==value.workStart||hours.end!==value.workEnd;
 const close=()=>{if(open&&(!changed||window.confirm('放弃未保存的工作时段调整？')))onClose()};
 const useWeek=()=>{try{const week=readWeek(storage);if(!week)throw Error('请先保存工作周配置');const row=week[civilWeekday(day)];if(!row.enabled)throw Error('选定日期为休息日，原时段未改变');setHours({start:row.start,end:row.end});setMessage('已载入当日工作周时段')}catch(e){setMessage(String(e))}};
 return <Dialog open={open} onExited={onExited} onPresented={onPresented} title="工作时段与模板" className="professional-form-dialog" onClose={close}>
  <fieldset disabled={!open} className="planning-preview-fields">
   <p className="muted small">用于时间轴显示范围及智能安排的单日备选时段。已保存工作周优先；不会修改现有任务或事件。</p>
   <div className="workspace-actions"><label>工作开始<Time label="工作开始时间" value={hours.start} required onChange={v=>setHours(h=>({...h,start:v}))}/></label><label>工作结束<Time label="工作结束时间" value={hours.end} required onChange={v=>setHours(h=>({...h,end:v}))}/></label></div>
   {!valid&&<p role="alert">工作结束时间须晚于开始时间。</p>}
   <button type="button" className="secondary compact" onClick={useWeek}>使用当日工作周时段</button>
   <h3>工作时段模板</h3>
   <div className="workspace-actions"><input aria-label="时段模板名称" maxLength={40} placeholder="模板名称" value={name} onChange={e=>setName(e.target.value)}/><button type="button" className="secondary" disabled={!valid||!name.trim()} onClick={()=>{try{setPresets(saveWorkHours(storage,name,hours.start,hours.end));setName('');setMessage('模板已保存')}catch(e){setMessage(String(e))}}}>保存当前时段为模板</button></div>
   {presets.map(row=><div className="record-row" key={row.name}><span>{row.name} · {row.start}–{row.end}</span><button type="button" className="secondary compact" onClick={()=>setHours({start:row.start,end:row.end})}>应用 {row.name}</button><button type="button" className="text-link" aria-label={'删除时段模板 '+row.name} onClick={()=>{if(window.confirm('删除时段模板？'))try{setPresets(deleteWorkHours(storage,row.name));setMessage('模板已删除')}catch(e){setMessage(String(e))}}}>删除</button></div>)}
   {message&&<p role="status">{message}</p>}
  </fieldset>
  <div className="dialog-actions"><button type="button" className="secondary" disabled={!open} onClick={close}>取消</button><button type="button" className="primary" disabled={!open||!valid} onClick={()=>{try{onSave(writePlannerPreferences(storage,{...value,workStart:hours.start,workEnd:hours.end}));onClose()}catch(e){setMessage(String(e))}}}>保存工作时段</button></div>
 </Dialog>;
}
