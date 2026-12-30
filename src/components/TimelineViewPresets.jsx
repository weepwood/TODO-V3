import React,{useRef,useState} from 'react';
import {Check,Plus,Pencil,RefreshCw,Trash2} from 'lucide-react';
import {Modal,Field} from '../ui.jsx';
import {id} from '../core/domain.js';
import {BUILTIN_TIMELINE_VIEWS,MAX_TIMELINE_PRESETS,normalizeTimelineView,saveTimelinePreset,matchesTimelineView} from '../core/timeline-view-presets.js';
export default function TimelineViewPresets({prefs,compact,onChange}){
 const [open,setOpen]=useState(false),[edit,setEdit]=useState(null),[name,setName]=useState(''),[confirm,setConfirm]=useState(null),[error,setError]=useState(''),trigger=useRef(null);
 const rows=prefs.presets,matches=rows.filter(p=>matchesTimelineView(prefs,p.view)),match=matches.length===1?matches[0]:matches.length===0?BUILTIN_TIMELINE_VIEWS.find(p=>matchesTimelineView(prefs,p.view)):null;
 const reset=()=>{setEdit(null);setConfirm(null);setError('')},close=()=>{setOpen(false);reset()};
 const begin=p=>{reset();setEdit(p||{id:id(),view:normalizeTimelineView(prefs)});setName(p?.name||'')};
 const save=()=>{const next=saveTimelinePreset(rows,{...edit,name});if(next===rows||!onChange({presets:next})){setError('保存失败，请检查名称或本机存储。');return}reset()};
 const apply=p=>{if(onChange(normalizeTimelineView(p.view)))close();else setError('应用失败，原配置未改变。')};
 const applyConfirmation=()=>{const next=confirm.kind==='remove'?rows.filter(p=>p.id!==confirm.row.id):saveTimelinePreset(rows,{...confirm.row,view:normalizeTimelineView(prefs)});if(onChange({presets:next}))reset();else setError('保存失败，原配置未改变。')};
 const row=(p,builtin=false)=><div key={(builtin?'builtin:':'saved:')+p.id} className="timeline-preset-row"><button type="button" className="secondary timeline-preset-apply" aria-label={'应用时间线 '+p.name} onClick={()=>apply(p)}><span>{p.name}</span>{matchesTimelineView(prefs,p.view)&&<Check size={15} aria-label="匹配当前配置"/>}</button>{!builtin&&<><button type="button" className="icon-button" aria-label={'重命名时间线 '+p.name} onClick={()=>begin(p)}><Pencil size={15}/></button><button type="button" className="icon-button" aria-label={'更新时间线 '+p.name} onClick={()=>{reset();setConfirm({kind:'update',row:p})}}><RefreshCw size={15}/></button><button type="button" className="icon-button" aria-label={'删除时间线 '+p.name} onClick={()=>{reset();setConfirm({kind:'remove',row:p})}}><Trash2 size={15}/></button></>}</div>;
 return <><button ref={trigger} type="button" className="secondary compact timeline-preset-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>时间线预设{match?' · '+match.name:''}</button>
 <Modal open={open} title="时间线预设" className="task-period-dialog" sheet={compact} dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>
 <div className="custom-field-form"><small className="muted">仅保存尺度、倍率及显示选项，不保存清单、日期、任务或里程碑标记。</small>
 <strong>内置组合</strong>{BUILTIN_TIMELINE_VIEWS.map(p=>row(p,true))}
 <strong>我的预设 · {rows.length}/{MAX_TIMELINE_PRESETS}</strong>{rows.map(p=>row(p))}
 {!rows.length&&<small className="muted">暂无自定义预设</small>}
 {edit?<div className="board-preset-edit"><Field label="预设名称"><input autoFocus aria-label="时间线预设名称" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></Field><div className="dialog-actions"><button type="button" className="secondary" onClick={reset}>取消编辑</button><button type="button" className="primary" disabled={!name.trim()||rows.some(p=>p.name===name.trim()&&p.id!==edit.id)} onClick={save}>保存预设</button></div></div>:<button type="button" className="secondary" disabled={rows.length>=MAX_TIMELINE_PRESETS} onClick={()=>begin(null)}><Plus size={15}/>保存当前时间线</button>}
 {confirm&&<div className="board-preset-edit"><p>{confirm.kind==='remove'?'删除':'用当前显示配置覆盖'}「{confirm.row.name}」？任务和里程碑标记不会改变。</p><div className="dialog-actions"><button type="button" className="secondary" onClick={reset}>取消操作</button><button type="button" className={confirm.kind==='remove'?'primary danger':'primary'} onClick={applyConfirmation}>{confirm.kind==='remove'?'确认删除预设':'确认更新预设'}</button></div></div>}
 {error&&<p role="alert">{error}</p>}</div></Modal></>;
}
