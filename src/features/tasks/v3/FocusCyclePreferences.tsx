import {useState} from 'react';
import {NumberField} from '../../../ui.jsx';
import type {ComponentType} from 'react';
import type {FocusCycleConfig} from '../../../core/v3/contracts.ts';
import type {UiPreferences} from './ui-preferences.ts';
import {defaultFocusCycle,readFocusCycle,saveFocusCycle} from './focus-preferences.ts';
const NumberControl=NumberField as unknown as ComponentType<Record<string,unknown>>;
const fields:[keyof FocusCycleConfig,string,number,number,string][]=[['focusMinutes','专注时长',1,180,'分钟'],['shortBreakMinutes','短休息',1,60,'分钟'],['longBreakMinutes','长休息',1,180,'分钟'],['longEvery','长休息间隔',2,10,'轮'],['rounds','连续专注轮数',1,20,'轮']];
export function FocusCyclePreferences({storage}:{storage:UiPreferences}){
 const [value,setValue]=useState(()=>readFocusCycle(storage)),[error,setError]=useState('');
 const save=(next:FocusCycleConfig)=>{try{setValue(saveFocusCycle(storage,next));setError('')}catch(e){setError(String(e))}};
 return <div className="pomodoro-preferences"><h3>连续番茄周期</h3>{fields.map(([key,label,min,max,unit])=><div className="task-preference-row" key={key}><strong>{label}</strong><NumberControl label={label} min={min} max={max} unit={unit} value={value[key]} onCommit={(n:number)=>save({...value,[key]:n})}/></div>)}<button className="secondary" onClick={()=>save({...defaultFocusCycle})}>恢复番茄默认设置</button>{error&&<p role="alert">{error}</p>}<p className="muted small">仅影响未来显式启动的连续周期；进行中周期使用已同步的启动设置。休息不计入专注统计，不自动完成任务。</p></div>;
}
