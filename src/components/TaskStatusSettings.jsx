import {useDialogPresence} from '../design-system/useDialogPresence.js';
import React,{useState,useRef,useEffect} from 'react';
import {SettingsGroup} from './SettingsLayout.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {id} from '../core/domain.js';
import {STATUS_COLORS,validStatusConfig,saveStatusConfig} from '../core/task-status.ts';
import {Modal,Field} from '../ui.jsx';
import {canonical,validateStatusConfig} from '../core/v3/contracts.ts';
export function TaskStatusSettings({data,update,disabled=false,hideTrigger=false,openSignal=0,v3=/** @type {{version:string|undefined,save:(listId:string,config:import("../core/v3/contracts.ts").StatusConfig,version:string)=>Promise<boolean>}|undefined} */(undefined)}){
 const [saving,setSaving]=useState(false),[fence,setFence]=useState(undefined);
 const [listId,setListId]=useState('inbox'),[draft,setDraft]=useState(null),[expected,setExpected]=useState(null),[error,setError]=useState(''),[editListId,setEditListId]=useState(null),[shown,setShown]=useState(false);const presence=useDialogPresence(shown);const close=()=>{if(!saving)setShown(false)};
 const list=data.lists.find(l=>l.id===listId)||data.lists[0];
 const open=()=>{if(disabled)return;setFence(v3?.version);setEditListId(list.id);setDraft(structuredClone(list.statusConfig||{rows:[],defaultId:null}));setExpected(list.statusConfig??null);setError('');setShown(true)};
 const previousSignal=useRef(openSignal);useEffect(()=>{if(previousSignal.current!==openSignal){previousSignal.current=openSignal;open()}},[openSignal]);
 function patch(row,fields){setDraft(d=>({...d,rows:d.rows.map(r=>r.id===row.id?{...r,...fields}:r),defaultId:fields.stage==='doing'&&d.defaultId===row.id?null:d.defaultId}))}
 function move(i,delta){setDraft(d=>{const rows=[...d.rows];[rows[i],rows[i+delta]]=[rows[i+delta],rows[i]];return {...d,rows}})}
 let valid=draft&&validStatusConfig(draft);
 if(v3&&valid){try{validateStatusConfig(draft)}catch{valid=false}}
 const stale=!!v3&&(fence!==v3.version||v3.version==null);
 const save=async()=>{
  if(!valid||saving||disabled||stale)return;
  if(list.id!==editListId||canonical(list.statusConfig??null)!==canonical(expected)){setError('配置已变化，请重新打开编辑');return}
  if(!v3){update(s=>saveStatusConfig(s,editListId,draft.rows.length?draft:undefined,expected));close();return}
  setSaving(true);setError('');
  try{if(await v3.save(editListId,structuredClone(draft),fence))setShown(false);else setError('未保存状态配置，请检查冲突或重新打开编辑')}
  catch(e){setError(String(e?.message??e))}
  finally{setSaving(false)}
 };
 const body=<>
 {!hideTrigger&&<div className="quantity-habit-actions">{!v3&&<SmartSelect aria-label="状态配置清单" value={list.id} onValueChange={setListId}>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect>}<button className="secondary" disabled={disabled} onClick={open}>编辑清单状态</button></div>}
 {!v3&&<small className="muted">{list.statusConfig?.rows.length||0} 个自定义状态</small>}
 {draft&&presence.present&&<Modal open={shown} onExited={()=>{presence.onExited();setDraft(null)}} title={list.name+' · 自定义状态'} onClose={close}>
 <p className="muted small">固定保留进行中和完成操作。默认待处理阶段可替换为自定义状态；删除或修改状态类别时，相关任务回退至原基础阶段，不删除任务。</p>
 <fieldset disabled={saving} style={{border:0,padding:0,margin:0,minWidth:0}}><div className="custom-status-rows">{draft.rows.map((r,i)=><div className="custom-status-row" key={r.id}>
 <input aria-label={'状态名称 '+(i+1)} maxLength={30} value={r.name} onChange={e=>patch(r,{name:e.target.value})}/>
 <SmartSelect aria-label={'状态类别 '+(i+1)} value={r.stage} onValueChange={stage=>patch(r,{stage})}><SelectOption value="todo">待处理类</SelectOption><SelectOption value="doing">进行中类</SelectOption></SmartSelect>
 <SmartSelect aria-label={'状态颜色 '+(i+1)} value={r.color} onValueChange={color=>patch(r,{color})}>{STATUS_COLORS.map((c,j)=><SelectOption value={c} key={c}><span className="custom-status-label"><i style={{background:c}}/>{['灰','蓝','紫','橙','绿','红'][j]}</span></SelectOption>)}</SmartSelect>
 <div className="quantity-habit-actions"><button className="secondary compact" disabled={i===0} aria-label={'上移状态 '+(i+1)} onClick={()=>move(i,-1)}>↑</button><button className="secondary compact" disabled={i===draft.rows.length-1} aria-label={'下移状态 '+(i+1)} onClick={()=>move(i,1)}>↓</button><button className="text-link" aria-label={'删除状态 '+(i+1)} onClick={()=>setDraft(d=>({...d,rows:d.rows.filter(x=>x.id!==r.id),defaultId:d.defaultId===r.id?null:d.defaultId}))}>删除</button></div>
 </div>)}</div>
 <button className="secondary" disabled={draft.rows.length>=12} onClick={()=>setDraft(d=>({...d,rows:[...d.rows,{id:'custom:'+id(),name:'',stage:'doing',color:STATUS_COLORS[1]}]}))}>添加状态</button>
 <Field label="默认待处理状态"><SmartSelect aria-label="默认待处理状态" value={draft.defaultId||''} onValueChange={v=>setDraft(d=>({...d,defaultId:v||null}))}><SelectOption value="">待处理</SelectOption>{draft.rows.filter(r=>r.stage==='todo').map(r=><SelectOption key={r.id} value={r.id}>{r.name||'未命名'}</SelectOption>)}</SmartSelect></Field>
 </fieldset>{stale&&<p role="alert">数据已变化，请取消并重新打开配置。</p>}{!valid&&<small className="muted">状态名称不能为空、重复或使用内置名称。</small>}{error&&<p role="alert">{error}</p>}
 <div className="dialog-actions"><button className="secondary" disabled={saving} onClick={close}>取消</button><button className="primary" disabled={!valid||saving||disabled||stale} onClick={()=>void save()}>保存状态配置</button></div>
 </Modal>}
 </>;
 return v3?body:<SettingsGroup title="清单自定义状态" description="各清单独立配置待办阶段。完成任务仍使用原有完成操作。">{body}</SettingsGroup>;
}
