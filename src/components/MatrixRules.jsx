import React,{useRef,useState} from 'react';
import {Modal,Field} from '../ui.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {defaultMatrix,normalizeMatrix,matrixRuleAvailable} from '../core/matrix-preferences.js';
export function MatrixRules({data,value,onChange,compact,error,referenceDay}){
 const [draft,setDraft]=useState(null),[shown,setShown]=useState(false),trigger=useRef(null),open=()=>{setDraft({...value});setShown(true)},close=()=>setShown(false);
 const valid=draft&&matrixRuleAvailable(draft,data),available=matrixRuleAvailable(value,data);
 const rule=available?value:{...value,importance:'priority'};
 const importance=rule.importance==='priority'?(referenceDay?['','低优先级及以上','中优先级及以上','高优先级'][rule.priority]:'优先级 ≥ '+['无','低','中','高'][rule.priority]):rule.importance==='tag'?'标签：'+data.tags.find(t=>t.id===rule.tagId)?.name:'清单：'+data.lists.find(l=>l.id===rule.listId)?.name;
 const urgency={plan:'计划日期',deadline:'截止期限',either:'计划日期或截止期限'}[rule.urgency];
 return <div className="matrix-rule-bar">
 <button type="button" ref={trigger} className="secondary compact" aria-haspopup="dialog" aria-expanded={shown} onClick={open}>象限规则</button>
 <small className="muted">{importance} · {urgency}{referenceDay?'在 '+referenceDay+' 或之前':' ≤ '+(rule.days?'未来 '+rule.days+' 天':'今天')}</small>
 {!available&&<small role="status" className="muted">找不到所选清单或标签，暂按优先级分类。已保留原设置。</small>}{error&&<small role="alert">规则保存失败</small>}
 <Modal open={shown} onExited={()=>setDraft(null)} title="四象限规则" sheet={compact} className="task-period-dialog" dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>{draft&&<div className="custom-field-form">
 <p className="muted small">规则只改变分类，不修改任务。非默认规则通过任务详情编辑属性，不能直接跨象限移动。</p>
 <Field label="重要性依据"><SmartSelect aria-label="重要性依据" value={draft.importance} onValueChange={importance=>setDraft(v=>({...v,importance}))}><SelectOption value="priority">优先级</SelectOption><SelectOption value="tag">指定标签</SelectOption><SelectOption value="list">指定清单</SelectOption></SmartSelect></Field>
 {draft.importance==='priority'?<Field label="最低重要优先级"><SmartSelect aria-label="最低重要优先级" value={String(draft.priority)} onValueChange={v=>setDraft(d=>({...d,priority:Number(v)}))}>{[[1,'低'],[2,'中'],[3,'高']].map(([k,n])=><SelectOption key={k} value={String(k)}>{n}</SelectOption>)}</SmartSelect></Field>:draft.importance==='tag'?<Field label="重要标签"><SmartSelect aria-label="重要标签" value={draft.tagId} onValueChange={tagId=>setDraft(d=>({...d,tagId}))}><SelectOption value="">选择标签</SelectOption>{data.tags.map(t=><SelectOption key={t.id} value={t.id}>{t.name}</SelectOption>)}</SmartSelect></Field>:<Field label="重要清单"><SmartSelect aria-label="重要清单" value={draft.listId} onValueChange={listId=>setDraft(d=>({...d,listId}))}><SelectOption value="">选择清单</SelectOption>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect></Field>}
 <Field label="紧急性依据"><SmartSelect aria-label="紧急性依据" value={draft.urgency} onValueChange={urgency=>setDraft(d=>({...d,urgency}))}><SelectOption value="plan">计划日期</SelectOption><SelectOption value="deadline">截止期限</SelectOption><SelectOption value="either">任一日期满足</SelectOption></SmartSelect></Field>
 <Field label="紧急时间范围"><SmartSelect aria-label="紧急时间范围" value={String(draft.days)} onValueChange={v=>setDraft(d=>({...d,days:Number(v)}))}>{[0,1,3,7,14,30].map(k=><SelectOption key={k} value={String(k)}>{k?'未来 '+k+' 天（含当天）':'今天及以前'}</SelectOption>)}</SmartSelect></Field>
 <small className="muted">逾期日期也计入紧急；没有对应日期的任务不紧急。</small>
 {!valid&&<p role="alert">请选择仍存在的标签或清单。</p>}
 <div className="dialog-actions"><button className="secondary" type="button" onClick={close}>取消</button><button className="secondary" type="button" onClick={()=>setDraft(defaultMatrix())}>恢复默认</button><button className="primary" type="button" disabled={!valid} onClick={()=>{if(onChange(normalizeMatrix(draft)))close()}}>应用规则</button></div>
 </div>}</Modal>
 </div>;
}
