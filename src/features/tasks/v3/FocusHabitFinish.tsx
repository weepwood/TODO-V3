import {useRetainedDialog} from './useRetainedDialog.ts';
import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Command,Cursor,FocusRow,EntityId,FocusCycleConfig,FocusQueueMember} from '../../../core/v3/contracts.ts';
import {canonical,focusActiveMs} from '../../../core/v3/contracts.ts';
const localDate=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
import {newEntityId} from './task-intents.ts';
const Select=V3Select,Option=V3Option;
export function FocusHabitFinish({app,row,version,disabled,execute,onDirty}:{app:V3Application;row:FocusRow|null;version:Cursor;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const [draft,setDraft]=useState<{row:FocusRow;endedAt:string;day:string}|null>(null),[model,setModel]=useState<Awaited<ReturnType<V3Application['focusHabitOptions']>>|null>(null),[error,setError]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[choice,setChoice]=useState('');
 const presence=useRetainedDialog(draft),shown=presence.value;
 const key='focus-habit-finish';
 useEffect(()=>{if(draft&&row?.id!==draft.row.id)setDraft(null)},[draft,row?.id]);
 useEffect(()=>{onDirty(key,!!draft);return()=>onDirty(key,false)},[key,!!draft,onDirty]);
 useEffect(()=>{if(!draft||row?.id!==draft.row.id)return;const abort=new AbortController();setModel(null);setError('');app.focusHabitOptions(draft.row.id,draft.day,version,query,abort.signal).then(v=>{if(!abort.signal.aborted)setModel(v)}).catch(e=>{if(!abort.signal.aborted)setError(String(e))});return()=>abort.abort()},[app,row?.id,draft,version,query]);
 const selected=model?.rows.find(x=>x.habit.id===choice),ready=!!row&&!!draft&&!!model&&model.viewVersion===version&&model.day===draft.day&&canonical(row)===canonical(draft.row)&&model.fence&&!!selected?.ready&&!disabled&&!error;
 const minutes=shown?Math.floor(focusActiveMs(shown.row,Date.parse(shown.endedAt))/60000):0;
 const open=()=>{if(!row||disabled)return;setModel(null);setError('');setChoice(row.habitBinding?.habitId??'');setSearch('');setQuery('');setDraft({row,endedAt:new Date().toISOString(),day:row.habitBinding?.day??localDate(new Date(row.startedAt))})};
 return <>{row&&<button type="button" className="secondary" disabled={disabled} onClick={open}>{row.habitBinding?'结束并计入绑定习惯':'保存专注并计入习惯'}</button>}{shown&&<SharedDialog key={presence.session} open={presence.open} onExited={presence.onExited} onPresented={presence.onPresented} layout="structured" title="专注计入习惯" onClose={()=>setDraft(null)}>
 <p>将本次有效专注 {minutes} 分钟计入 {shown.day} 的定量习惯。结束时刻已冻结；取消此弹窗则计时继续。</p>
 <p className="muted small">仅支持单位为“分钟”的进行中习惯。计时和打卡必须均已确认；休息与暂停不计入有效时长。以当前设备时区的专注开始日归属，跨日不拆分。只增加实际整数分钟，不自动完成任务。</p>
 {presence.open&&canonical(row)!==canonical(shown.row)&&<p role="alert">计时已变化，请取消后重新打开。</p>}{error&&<p role="alert">{error}</p>}
 {!model&&!error&&<p role="status">正在读取习惯与打卡…</p>}{model&&!model.fence&&<p role="status">当前计时尚未同步确认，请同步后再保存。</p>}
 {!shown.row.habitBinding&&<form onSubmit={e=>{e.preventDefault();if(!presence.open)return;setChoice('');setQuery(search.trim())}}><input aria-label="搜索计时习惯" maxLength={200} disabled={!presence.open} value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" className="secondary" disabled={!presence.open}>搜索习惯</button></form>}
 <small>显示 {model?.rows.length??0}/{model?.matched??0} 项候选。</small><Select aria-label="选择计时习惯" value={choice} onValueChange={setChoice} disabled={!presence.open||disabled||!model||!!shown.row.habitBinding}><Option value="">选择习惯</Option>{model?.rows.map(x=><Option key={x.habit.id} value={x.habit.id}>{x.habit.name}{x.ready?'':'（待确认）'}</Option>)}</Select>
 {shown.row.habitBinding&&model&&!selected&&<p role="alert">绑定习惯目前不可打卡，可取消后仅保存专注。</p>}
 {selected&&<p>{selected.habit.name}：{selected.checkin?.amount??0} → {(selected.checkin?.amount??0)+minutes} 分钟</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDraft(null)}>取消</button><button type="button" className="primary" disabled={!ready||minutes<1||minutes>1440||(selected?.checkin?.amount??0)+minutes>1000000000} onClick={()=>{if(!draft||!row||!ready||!selected)return;execute(()=>({type:'focus.finishHabit',id:draft.row.id,baseRevision:draft.row.revision,endedAt:draft.endedAt,habitId:selected.habit.id,habitRevision:selected.habit.revision,day:draft.day,checkinId:selected.checkin?.id??newEntityId(),checkinRevision:selected.checkin?.revision??null}),()=>setDraft(null))}}>确认保存并打卡</button></div>
 </SharedDialog>}</>;
}

export function FocusHabitStart({app,version,taskId,targetMinutes,cycle,queueMembers,queueSplit,disabled,execute,onDirty,available=true}:{app:V3Application;version:Cursor;taskId:EntityId|null;targetMinutes?:number;cycle?:FocusCycleConfig;queueMembers?:FocusQueueMember[];queueSplit?:true;available?:boolean;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const [snapshot,setSnapshot]=useState('');
 const planKey=canonical([taskId,targetMinutes??null,cycle??null,queueMembers??null,queueSplit??null]);
 const dirtyKey=queueMembers?'focus-queue-habit-start':'focus-habit-start';
 const [day,setDay]=useState<string|null>(null),[model,setModel]=useState<Awaited<ReturnType<V3Application['focusHabitOptions']>>|null>(null),[choice,setChoice]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[error,setError]=useState('');
 const presence=useRetainedDialog(day),shown=presence.value;
 useEffect(()=>{if(!available&&day)setDay(null)},[available,day]);
 useEffect(()=>{onDirty(dirtyKey,day!==null);return()=>onDirty(dirtyKey,false)},[day,onDirty,dirtyKey]);
 useEffect(()=>{if(!day||!available)return;const abort=new AbortController();setModel(null);setError('');app.focusHabitOptions(null,day,version,query,abort.signal).then(v=>{if(!abort.signal.aborted)setModel(v)}).catch(e=>{if(!abort.signal.aborted)setError(String(e))});return()=>abort.abort()},[app,day,version,query,available]);
 const selected=model?.rows.find(r=>r.habit.id===choice);
 const ready=available&&!!day&&model?.viewVersion===version&&model.day===day&&model.fence&&!!selected?.ready&&!error&&!disabled&&snapshot===planKey;
 const start=()=>{if(!ready||!selected||!day)return;const now=new Date();if(localDate(now)!==day){setError('日期已变化，请取消后重新选择。');return}const id=newEntityId();execute(()=>({type:'focus.start',id,taskId,startedAt:now.toISOString(),...(targetMinutes!==undefined?{targetMinutes}:{}),...(cycle?{cycle}:{}),...(queueMembers?{queuePlan:{sessionId:id,members:queueMembers,...(queueSplit?{split:queueSplit}:{})}}:{}),habitBinding:{habitId:selected.habit.id,day},habitRevision:selected.habit.revision}),()=>setDay(null))};
 return <>{available&&<button className="secondary" type="button" disabled={disabled} onClick={()=>{setModel(null);setError('');setChoice('');setSearch('');setQuery('');setSnapshot(planKey);setDay(localDate(new Date()))}}>{queueMembers?'绑定习惯并启动连续会话':'绑定习惯后开始'}</button>}{shown&&<SharedDialog key={presence.session} open={presence.open} onExited={presence.onExited} onPresented={presence.onPresented} layout="structured" title={queueMembers?'绑定习惯并启动连续会话':'绑定习惯并开始专注'} onClose={()=>setDay(null)}>
 <p>本次计时固定关联所选分钟型习惯，打卡归属 {shown}。{cycle?'每个完整专注阶段自动计入，休息不计入；习惯失效或冲突时停止自动推进，可仅保存计时。':'结束时可确认计入或仅保存专注，取消计时不会贡献数量。'}</p>
 {presence.open&&snapshot!==planKey&&<p role="alert">会话计划已变化，请取消后重新选择。</p>}{queueMembers&&<p>共 {new Set(queueMembers.map(m=>m.taskId)).size} 项任务、{queueMembers.length} 个专注阶段，计划有效专注 {queueMembers.reduce((sum,m)=>sum+(m.minutes??cycle?.focusMinutes??0),0)} 分钟。</p>}
 <form onSubmit={e=>{e.preventDefault();if(!presence.open)return;setChoice('');setQuery(search.trim())}}><input aria-label="搜索绑定习惯" maxLength={200} disabled={!presence.open} value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" className="secondary" disabled={!presence.open}>搜索习惯</button></form>
 {error&&<p role="alert">{error}</p>}{!model&&!error&&<p role="status">正在读取习惯…</p>}
 <small>显示 {model?.rows.length??0}/{model?.matched??0} 项候选。</small>
 <Select aria-label="选择绑定习惯" value={choice} onValueChange={setChoice} disabled={!presence.open||!model||disabled}><Option value="">选择习惯</Option>{model?.rows.map(r=><Option key={r.habit.id} value={r.habit.id}>{r.habit.name}{r.ready?'':'（待确认）'}</Option>)}</Select>
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDay(null)}>取消</button><button type="button" className="primary" disabled={!ready} onClick={start}>确认绑定并开始</button></div>
 </SharedDialog>}</>;
}
