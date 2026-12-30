import React,{useRef,useState} from 'react';
import {Check,Plus,Pencil,Trash2} from 'lucide-react';
import {Modal,Field} from '../ui.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {CheckInput} from '../design-system/Controls.jsx';
import {id} from '../core/domain.js';
import {MAX_BOARD_PRESETS,MAX_BOARD_COLUMNS,matchingBoardPresets,saveBoardPreset} from '../core/board-preferences.js';

export function BoardPresetControls({prefs,presets,compact,onChange,description="保存分组、清单、排序、卡片字段和 WIP 设置。应用预设不会修改任务。"}){
 const [open,setOpen]=useState(false),[edit,setEdit]=useState(null),[name,setName]=useState(''),[remove,setRemove]=useState(null),[error,setError]=useState(''),trigger=useRef(null);
 const matches=matchingBoardPresets(prefs,presets);
 const close=()=>{setOpen(false);setEdit(null);setRemove(null);setError('')};
 const begin=p=>{setEdit(p||{id:id(),prefs});setName(p?.name||'');setRemove(null);setError('')};
 const save=()=>{const next=saveBoardPreset(presets,{...edit,name});if(next===presets){setError('名称不能为空、重复或超过容量。');return}if(onChange(prefs,next)){setEdit(null);setError('')}else setError('保存失败，原配置未改变。')};
 return <>
 <button ref={trigger} className="secondary compact" type="button" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>看板预设{matches.length===1?' · '+matches[0].name:''}</button>
 <Modal open={open} title="看板预设" className="task-period-dialog board-preset-dialog" sheet={compact} dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>
 <div className="custom-field-form">
 <p className="muted small">{description}</p>
 {presets.map(p=><div className="board-preset-row" key={p.id}>
 <button type="button" className="secondary board-preset-apply" aria-label={'应用看板 '+p.name} onClick={()=>{if(onChange(p.prefs,presets))close();else setError('应用失败，原配置未改变。')}}><span>{p.name}</span>{matches.some(m=>m.id===p.id)&&<Check size={15} aria-label="匹配当前配置"/>}</button>
 <button type="button" className="icon-button" aria-label={'重命名看板 '+p.name} onClick={()=>begin(p)}><Pencil size={15}/></button>
 <button type="button" className="icon-button" aria-label={'删除看板 '+p.name} onClick={()=>{setRemove(p);setEdit(null);setError('')}}><Trash2 size={15}/></button>
 </div>)}
 {!presets.length&&<small className="muted">暂无预设，可保存当前配置。</small>}
 {edit?<div className="board-preset-edit"><Field label="预设名称"><input autoFocus aria-label="看板预设名称" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></Field><div className="dialog-actions"><button type="button" className="secondary" onClick={()=>{setEdit(null);setError('')}}>取消编辑</button><button type="button" className="primary" disabled={!name.trim()||presets.some(p=>p.id!==edit.id&&p.name===name.trim())} onClick={save}>保存预设</button></div></div>:<button type="button" className="secondary" disabled={presets.length>=MAX_BOARD_PRESETS} onClick={()=>begin(null)}><Plus size={15}/> 保存当前看板</button>}
 {remove&&<div className="board-preset-edit"><p>删除「{remove.name}」预设？当前看板和任务不会改变。</p><div className="dialog-actions"><button className="secondary" type="button" onClick={()=>setRemove(null)}>取消删除</button><button className="secondary danger" type="button" onClick={()=>{if(onChange(prefs,presets.filter(p=>p.id!==remove.id)))setRemove(null);else setError('删除失败。')}}>确认删除预设</button></div></div>}
 {error&&<p role="alert">{error}</p>}
 </div></Modal></>;
}
export function BoardCustomColumns({lists,columns,onChange}){
 const [listId,setListId]=useState(''),list=lists.find(l=>l.id===listId);
 const fields=(list?.customFields||[]).filter(f=>!f.archived);
 return <div className="board-custom-columns">
 <div className="board-custom-columns-heading"><span>自定义属性</span><small className="muted">{columns.length}/{MAX_BOARD_COLUMNS} 项</small></div>
 <SmartSelect aria-label="卡片属性清单" value={list?.id||''} onValueChange={setListId}><SelectOption value="">选择属性所属清单</SelectOption>{lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect>
 {fields.map(f=>{const selected=columns.some(c=>c.listId===list.id&&c.fieldId===f.id);return <label key={f.id} className="custom-field-choice"><CheckInput checked={selected} disabled={!selected&&columns.length>=MAX_BOARD_COLUMNS} onChange={e=>onChange(e.target.checked?[...columns,{listId:list.id,fieldId:f.id}]:columns.filter(c=>!(c.listId===list.id&&c.fieldId===f.id)))}/>{f.name}</label>})}
 {list&&!fields.length&&<small className="muted">此清单暂无可用属性</small>}
 {columns.map(c=>{const owner=lists.find(l=>l.id===c.listId),f=owner?.customFields?.find(f=>f.id===c.fieldId&&!f.archived);return <div className="board-selected-column" key={JSON.stringify(c)}><small>{owner?.name||'原清单已移除'} · {f?.name||'已归档或不可用'}</small><button type="button" className="text-link" aria-label={'移除卡片属性 '+(f?.name||c.fieldId)} onClick={()=>onChange(columns.filter(x=>x!==c))}>移除</button></div>})}
 </div>;
}
