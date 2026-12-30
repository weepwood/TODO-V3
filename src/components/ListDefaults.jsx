import {TimeControl} from './TimeControl.jsx';
import {MAX_POINTS} from '../core/points.ts';
import React,{useState} from 'react';
import {Field,NumberField} from '../ui.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {normalizeTaskDefaults} from '../core/task-defaults.ts';
export function ListDefaults({lists,viewPrefs,basicOnly=false,captureOnly=false}){
 const [listId,setListId]=useState('inbox'),list=lists.find(l=>l.id===listId)||lists[0];
 if(!list)return null;
 const value=normalizeTaskDefaults(viewPrefs.taskDefaults[list.id]),save=patch=>viewPrefs.setTaskDefaults(list.id,{...value,...patch});
 const hasSection=list.sections?.some(s=>s.id===value.sectionId);
 const missing=captureOnly&&value.sectionId&&!hasSection;
 return <div className="list-defaults">
  <h3>清单新任务默认属性</h3><p className="muted small">{captureOnly?'适用于本机的清单录入、快捷录入、批量录入和手机录入，不修改历史任务、模板或子任务。':basicOnly?'仅影响本机清单录入栏与快捷录入的新任务；不修改历史任务、模板或子任务。':'仅影响本机新建的普通任务；明确输入的日期、优先级与积分优先。不会修改历史任务或模板。'}</p>
  <Field label="配置清单"><SmartSelect aria-label="配置清单" value={list.id} onValueChange={setListId}>{lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect></Field>
  <Field label="默认预计分钟"><NumberField key={list.id+'duration'} label="默认预计分钟" min={1} max={1440} unit="分钟" value={value.duration} onCommit={duration=>save({duration})}/></Field>
  <Field label="默认优先级"><SmartSelect aria-label="默认优先级" value={value.priority} onValueChange={v=>save({priority:+v})}>{['无优先级','低优先级','中优先级','高优先级'].map((n,i)=><SelectOption key={i} value={i}>{n}</SelectOption>)}</SmartSelect></Field>
  <Field label="默认积分"><NumberField key={list.id+'points'} label="默认积分" min={-MAX_POINTS} max={MAX_POINTS} value={value.points} onCommit={points=>save({points})}/></Field>
  <Field label="默认计划日期"><SmartSelect aria-label="默认计划日期" value={value.date} onValueChange={date=>save({date})}>{[['none','不安排'],['today','今天'],['tomorrow','明天']].map(([v,n])=><SelectOption key={v} value={v}>{n}</SelectOption>)}</SmartSelect></Field>
  {!basicOnly&&<>
   <Field label="默认提醒时间"><TimeControl key={list.id} label="默认提醒时间" value={value.reminderTime} onChange={reminderTime=>save({reminderTime})}/></Field>
   <p className="muted small">仅在新任务有计划日期且提醒时间尚未过去时设置提醒；未安排或已经过去则不添加。</p>
   <Field label="默认分组">
    <SmartSelect aria-label="默认分组" value={missing?'':hasSection?value.sectionId:'none'} onValueChange={v=>save({sectionId:v==='none'?null:v})}>
     {missing&&<SelectOption value="" disabled>分组已失效</SelectOption>}
     <SelectOption value="none">未分组</SelectOption>
     {(list.sections||[]).map(s=><SelectOption key={s.id} value={s.id}>{s.name}</SelectOption>)}
    </SmartSelect>
   </Field>
   {missing&&<p role="alert">默认分组已失效。请选择未分组或其他分组后再录入任务。</p>}
  </>}
  <button className="secondary" onClick={()=>viewPrefs.setTaskDefaults(list.id,null)}>恢复此清单默认属性</button>
 </div>
}
