import {useRetainedDialog} from './useRetainedDialog.ts';
import {useEffect,useState} from 'react';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Command,Cursor,FocusRow,EntityId,FocusCycleConfig,FocusQueueMember} from '../../../core/v3/contracts.ts';
import {habitCreditIssue} from './habit-entry-ui.ts';
import {canonical,focusActiveMs} from '../../../core/v3/contracts.ts';
const localDate=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
import {newEntityId} from './task-intents.ts';
const Select=V3Select,Option=V3Option;
type HabitOptions=Awaited<ReturnType<V3Application['focusHabitOptions']>>;
type Request={focusId:EntityId|null;day:string;query:string;session:number};
function useHabitOptions(app:V3Application,version:Cursor,request:Request|null,enabled:boolean){
 const [snapshot,setSnapshot]=useState<{app:V3Application;scope:string;data:HabitOptions}|null>(null);
 const [settled,setSettled]=useState<{app:V3Application;scope:string;version:Cursor;retry:number;error:string}|null>(null),[retry,setRetry]=useState(0);
 const scope=request?canonical([request.focusId,request.day,request.query,request.session]):'';
 const model=snapshot?.app===app&&snapshot.scope===scope?snapshot.data:null;
 const result=settled?.app===app&&settled.scope===scope&&settled.version===version&&settled.retry===retry?settled:null;
 const focusId=request?.focusId??null,day=request?.day,query=request?.query??'';
 useEffect(()=>{
  if(!enabled||!day)return;
  const abort=new AbortController();
  app.focusHabitOptions(focusId,day,version,query,abort.signal).then(data=>{
   if(abort.signal.aborted)return;
   if(data.viewVersion!==version||data.day!==day)throw Error('习惯候选已变化，请重新读取');
   setSnapshot({app,scope,data});setSettled({app,scope,version,retry,error:''});
  }).catch(e=>{if(!abort.signal.aborted)setSettled({app,scope,version,retry,error:String(e)})});
  return()=>abort.abort();
 },[app,version,scope,focusId,day,query,enabled,retry]);
 return {model,current:enabled&&!!result&&!result.error&&model?.viewVersion===version,error:result?.error??'',loading:enabled&&!result,retry:()=>setRetry(n=>n+1)};
}
export function FocusHabitFinish({app,row,version,disabled,execute,onDirty}:{app:V3Application;row:FocusRow|null;version:Cursor;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const [draft,setDraft]=useState<{app:V3Application;row:FocusRow;endedAt:string;day:string}|null>(null),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[choice,setChoice]=useState('');
 const presence=useRetainedDialog(draft),shown=presence.value;
 const key='focus-habit-finish';
 useEffect(()=>{if(draft&&(row?.id!==draft.row.id||draft.app!==app))setDraft(null)},[draft,row?.id,app]);
 useEffect(()=>{onDirty(key,!!draft);return()=>onDirty(key,false)},[key,!!draft,onDirty]);
 const {model,current,error,loading,retry}=useHabitOptions(app,version,shown&&shown.app===app?{focusId:shown.row.id,day:shown.day,query,session:presence.session}:null,!!draft&&draft.app===app&&row?.id===draft.row.id);
 const selected=model?.rows.find(x=>x.habit.id===choice);
 const sameTimer=!!row&&!!draft&&draft.app===app&&canonical(row)===canonical(draft.row);
 const ready=sameTimer&&current&&!!model?.fence&&!!selected?.ready&&!disabled;
 useEffect(()=>{if(current&&choice&&!selected&&!draft?.row.habitBinding)setChoice('')},[current,choice,selected,draft?.row.habitBinding]);
 const minutes=shown?Math.floor(focusActiveMs(shown.row,Date.parse(shown.endedAt))/60000):0;
 const validElapsed=!!shown&&focusActiveMs(shown.row,Date.parse(shown.endedAt))>=60000&&focusActiveMs(shown.row,Date.parse(shown.endedAt))<=86400000;
 const creditIssue=selected?habitCreditIssue(selected.checkin,minutes):'';
 const open=()=>{if(!row||disabled)return;setChoice(row.habitBinding?.habitId??'');setSearch('');setQuery('');setDraft({app,row,endedAt:new Date().toISOString(),day:row.habitBinding?.day??localDate(new Date(row.startedAt))})};
 return <>{row&&<button type="button" className="secondary" disabled={disabled} onClick={open}>{row.habitBinding?'结束并计入绑定习惯':'保存专注并计入习惯'}</button>}{shown&&<SharedDialog key={presence.session} open={presence.open} onExited={presence.onExited} onPresented={presence.onPresented} layout="structured" title="专注计入习惯" onClose={()=>setDraft(null)}>
 <p>将本次有效专注 {minutes} 分钟计入 {shown.day} 的定量习惯。结束时刻已冻结；取消此弹窗则计时继续。</p>
 <p className="muted small">仅支持单位为“分钟”的进行中习惯。计时和打卡必须均已确认；休息与暂停不计入有效时长。以当前设备时区的专注开始日归属，跨日不拆分。只增加实际整数分钟，不自动完成任务。</p>
 {presence.open&&canonical(row)!==canonical(shown.row)&&<p role="alert">计时已变化，请取消后重新打开。</p>}{error&&<p role="alert">{error}<button type="button" className="text-link" onClick={retry} disabled={!presence.open}>重新读取习惯</button></p>}
 {loading&&<p role="status">{model?'正在更新习惯与打卡，暂不可提交…':'正在读取习惯与打卡…'}</p>}{current&&model&&!model.fence&&<p role="status">当前计时尚未同步确认，请同步后再保存。</p>}
 {!shown.row.habitBinding&&<form onSubmit={e=>{e.preventDefault();if(!presence.open)return;if(query!==search.trim()){setChoice('');setQuery(search.trim());retry()}else retry()}}><input aria-label="搜索计时习惯" maxLength={200} disabled={!presence.open} value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" className="secondary" disabled={!presence.open}>搜索习惯</button></form>}
 <small>显示 {model?.rows.length??0}/{model?.matched??0} 项候选。</small><Select aria-label="选择计时习惯" value={choice} onValueChange={setChoice} disabled={!presence.open||disabled||!current||!!shown.row.habitBinding}><Option value="">选择习惯</Option>{model?.rows.map(x=><Option key={x.habit.id} value={x.habit.id}>{x.habit.name}{x.ready?'':'（待确认）'}</Option>)}</Select>
 {shown.row.habitBinding&&current&&!selected&&<p role="alert">绑定习惯目前不可打卡，可直接仅保存本次专注。</p>}
 {selected&&<p>{selected.habit.name}：{selected.checkin?.amount??0} → {(selected.checkin?.amount??0)+minutes} 分钟</p>}{creditIssue&&<p role="alert">{creditIssue}</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDraft(null)}>取消</button><button type="button" className="secondary" disabled={!sameTimer||disabled||!validElapsed} onClick={()=>{if(!draft||!sameTimer||disabled||!validElapsed)return;execute(()=>({type:'focus.finish',id:draft.row.id,baseRevision:draft.row.revision,endedAt:draft.endedAt}),()=>setDraft(null))}}>仅保存本次专注</button><button type="button" className="primary" disabled={!ready||!validElapsed||!!creditIssue} onClick={()=>{if(!draft||!row||!ready||!validElapsed||!selected||creditIssue)return;execute(()=>({type:'focus.finishHabit',id:draft.row.id,baseRevision:draft.row.revision,endedAt:draft.endedAt,habitId:selected.habit.id,habitRevision:selected.habit.revision,day:draft.day,checkinId:selected.checkin?.id??newEntityId(),checkinRevision:selected.checkin?.revision??null}),()=>setDraft(null))}}>确认保存并打卡</button></div>
 </SharedDialog>}</>;
}

export function FocusHabitStart({app,version,taskId,targetMinutes,cycle,queueMembers,queueSplit,disabled,execute,onDirty,available=true}:{app:V3Application;version:Cursor;taskId:EntityId|null;targetMinutes?:number;cycle?:FocusCycleConfig;queueMembers?:FocusQueueMember[];queueSplit?:true;available?:boolean;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const planKey=canonical([taskId,targetMinutes??null,cycle??null,queueMembers??null,queueSplit??null]);
 const dirtyKey=queueMembers?'focus-queue-habit-start':'focus-habit-start';
 const [draft,setDraft]=useState<{app:V3Application;day:string;planKey:string}|null>(null),[choice,setChoice]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[dateError,setDateError]=useState('');
 const presence=useRetainedDialog(draft),shown=presence.value,day=draft?.day;
 useEffect(()=>{if(draft&&(!available||draft.app!==app))setDraft(null)},[available,draft,app]);
 useEffect(()=>{onDirty(dirtyKey,!!draft);return()=>onDirty(dirtyKey,false)},[draft,onDirty,dirtyKey]);
 const {model,current,error,loading,retry}=useHabitOptions(app,version,shown&&shown.app===app?{focusId:null,day:shown.day,query,session:presence.session}:null,!!draft&&draft.app===app&&available);
 const selected=model?.rows.find(r=>r.habit.id===choice);
 const ready=available&&!!draft&&draft.app===app&&current&&!!model?.fence&&!!selected?.ready&&!dateError&&!disabled&&draft.planKey===planKey;
 useEffect(()=>{if(current&&choice&&!selected)setChoice('')},[current,choice,selected]);
 const start=()=>{if(!ready||!selected||!day)return;const now=new Date();if(localDate(now)!==day){setDateError('日期已变化，请取消后重新选择。');return}const id=newEntityId();execute(()=>({type:'focus.start',id,taskId,startedAt:now.toISOString(),...(targetMinutes!==undefined?{targetMinutes}:{}),...(cycle?{cycle}:{}),...(queueMembers?{queuePlan:{sessionId:id,members:queueMembers,...(queueSplit?{split:queueSplit}:{})}}:{}),habitBinding:{habitId:selected.habit.id,day},habitRevision:selected.habit.revision}),()=>setDraft(null))};
 return <>{available&&<button className="secondary" type="button" disabled={disabled} onClick={()=>{setDateError('');setChoice('');setSearch('');setQuery('');setDraft({app,day:localDate(new Date()),planKey})}}>{queueMembers?'绑定习惯并启动连续会话':'绑定习惯后开始'}</button>}{shown&&<SharedDialog key={presence.session} open={presence.open} onExited={presence.onExited} onPresented={presence.onPresented} layout="structured" title={queueMembers?'绑定习惯并启动连续会话':'绑定习惯并开始专注'} onClose={()=>setDraft(null)}>
 <p>本次计时固定关联所选分钟型习惯，打卡归属 {shown.day}。{cycle?'每个完整专注阶段自动计入，休息不计入；习惯失效或冲突时停止自动推进，可仅保存计时。':'结束时可确认计入或仅保存专注，取消计时不会贡献数量。'}</p>
 {presence.open&&shown.planKey!==planKey&&<p role="alert">会话计划已变化，请取消后重新选择。</p>}{queueMembers&&<p>共 {new Set(queueMembers.map(m=>m.taskId)).size} 项任务、{queueMembers.length} 个专注阶段，计划有效专注 {queueMembers.reduce((sum,m)=>sum+(m.minutes??cycle?.focusMinutes??0),0)} 分钟。</p>}
 <form onSubmit={e=>{e.preventDefault();if(!presence.open)return;if(query!==search.trim()){setChoice('');setQuery(search.trim());retry()}else retry()}}><input aria-label="搜索绑定习惯" maxLength={200} disabled={!presence.open} value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" className="secondary" disabled={!presence.open}>搜索习惯</button></form>
 {dateError&&<p role="alert">{dateError}</p>}{error&&<p role="alert">{error}<button type="button" className="text-link" onClick={retry} disabled={!presence.open}>重新读取习惯</button></p>}{loading&&<p role="status">{model?'正在更新习惯候选，暂不可提交…':'正在读取习惯…'}</p>}{current&&model&&!model.fence&&<p role="status">当前存在进行中的计时，暂不可启动。</p>}
 <small>显示 {model?.rows.length??0}/{model?.matched??0} 项候选。</small>
 <Select aria-label="选择绑定习惯" value={choice} onValueChange={setChoice} disabled={!presence.open||!current||disabled}><Option value="">选择习惯</Option>{model?.rows.map(r=><Option key={r.habit.id} value={r.habit.id}>{r.habit.name}{r.ready?'':'（待确认）'}</Option>)}</Select>
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDraft(null)}>取消</button><button type="button" className="primary" disabled={!ready} onClick={start}>确认绑定并开始</button></div>
 </SharedDialog>}</>;
}
