import {CalendarDays,Flag,Gift} from 'lucide-react';
import type {singleCapturePreview} from './task-defaults.ts';
export function CapturePreview({preview,literal,onToggle,disabled,id}:{preview:ReturnType<typeof singleCapturePreview>;literal:boolean;onToggle:()=>void;disabled:boolean;id:string}){
 if(!preview)return null;
 return <div className="v3-capture-preview" id={id} aria-label="智能录入预览">
  <div className="v3-capture-preview-main" role="status" aria-live="polite">{literal?<span>将按原文创建，不提取日期或属性</span>:preview.error?<span className="task-warning">{preview.error}</span>:<><span className="v3-capture-preview-title">{preview.parsed.title}</span><span className="v3-capture-chips">{preview.parsed.date&&<span><CalendarDays size={13}/>{preview.parsed.date}{preview.parsed.time?' '+preview.parsed.time:''}</span>}{preview.parsed.priority>0&&<span><Flag size={13}/>{['','低优先级','中优先级','高优先级'][preview.parsed.priority]}</span>}{preview.parsed.points!==undefined&&<span><Gift size={13}/>{preview.parsed.points} 积分</span>}{preview.reminder&&<span>含默认提醒</span>}</span></>}</div>
  <button type="button" className="text-link" disabled={disabled} onClick={onToggle}>{literal?'恢复识别':'保留原文'}</button>
 </div>
}
