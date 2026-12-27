import {FocusHabitStart} from './FocusHabitFinish.tsx';
import {createFocusQueueStore} from './focus-queue-store.ts';
import {useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import type {ComponentType} from 'react';
import {useFocusClock} from '../../../components/useFocusClock.js';
import {AnimatedDetails} from '../../../components/AnimatedDetails.jsx';
import {FocusQueueRows} from '../../workspaces/FocusQueueRows.jsx';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Cursor,Command,EntityId,FocusRow} from '../../../core/v3/contracts.ts';
import {focusActiveMs} from '../../../core/v3/contracts.ts';
import {newEntityId} from './task-intents.ts';
import {moveQueue,queueEligible,queueStartCommand,queueSessionCommand,queueSessionPlan,queueSessionRounds} from './focus-queue.ts';
import type {Queue} from './focus-queue.ts';
import type {UiPreferences} from './ui-preferences.ts';
import {readFocusCycle} from './focus-preferences.ts';
const Details=AnimatedDetails as unknown as ComponentType<Record<string,unknown>>,Rows=FocusQueueRows as unknown as ComponentType<Record<string,unknown>>,Select=V3Select,Option=V3Option;
type Model=Awaited<ReturnType<V3Application['focusQueueModel']>>;
const duration=(s:number)=>Math.floor(s/60)+' 分钟'+(s%60?' '+s%60+' 秒':'');
export function FocusQueueWorkspace({app,storage,version,today,running,device,disabled,execute,onDirty}:{app:V3Application;storage:UiPreferences;version:Cursor;today:string;running:FocusRow|null;device:string;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const store=useMemo(()=>createFocusQueueStore(storage,today),[storage,today]);
 const state=useSyncExternalStore(store.subscribe,store.snapshot);
 const [snapshot,setSnapshot]=useState<{app:V3Application;storage:UiPreferences;scope:string;model:Model}|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[choice,setChoice]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[expanded,setExpanded]=useState(false),[split,setSplit]=useState(false),[retry,setRetry]=useState(0);
 const q=state.queue,previous=q.date!==today,now=useFocusClock(expanded?running:null);
 // Preserve the last matching result during a version refresh, never across
 // application/storage identities, dates, queue edits or search queries.
 const scope=JSON.stringify([q,today,query]);
 const model=snapshot?.app===app&&snapshot.storage===storage&&snapshot.scope===scope?snapshot.model:null;
 const selected=model?.choices.find(t=>t.id===choice);
 useEffect(()=>{setChoice('')},[storage,today,app]);
 // A peer can edit a different row while this tab is choosing a task.
 // Only clear a selection when the new result actually excludes it.
 useEffect(()=>{
  if(choice&&model?.viewVersion===version&&!selected)setChoice('');
 },[choice,model,version,selected]);
 useEffect(()=>{if(!expanded)return;const abort=new AbortController();setLoading(true);setError('');app.focusQueueModel(q.items.map(i=>i.id),today,Intl.DateTimeFormat().resolvedOptions().timeZone,query,version,abort.signal).then(r=>{if(!abort.signal.aborted)setSnapshot({app,storage,scope,model:r})}).catch(e=>{if(!abort.signal.aborted)setError(String(e))}).finally(()=>{if(!abort.signal.aborted)setLoading(false)});return()=>abort.abort()},[app,storage,q,today,query,version,expanded,scope,retry]);
 const ready=!!model&&model.viewVersion===version&&!loading&&!error&&!disabled&&!state.error&&!state.saving;
 const submit:typeof execute=(command,done)=>{
  if(ready&&store.current(state))execute(command,done);
 };
 const items=(model?.rows??[]).map(r=>{const item={...r,skipped:q.items.find(i=>i.id===r.id)?.skipped??false,active:running?.taskId===r.id};const eligible=queueEligible(item),done=r.budget>0&&r.actual>=r.budget;
 return {...item,eligible,done,summary:(item.active?'当前计时':item.skipped?'已跳过':done?'预算已达':'held' in r&&r.held?'等待或暂缓中':r.blocked?'依赖未完成':!eligible?'不可执行':'待执行')+' · '+duration(r.actual)+' / '+duration(r.budget)}});
 const save=(next:Queue)=>{if(ready&&!running?.cycle)void store.save(state,next)};
 const add=(ids:EntityId[])=>{if(previous)return;const unique=[...new Set([...q.items.map(i=>i.id),...ids])];if(unique.length>100){setError('最多100项任务，请缩小范围');return}save({...q,items:unique.map(id=>q.items.find(i=>i.id===id)??{id,skipped:false})})};
 const canSwitch=!!model?.switchReady&&!!running&&!running.cycle&&running.ownerDeviceId===device&&focusActiveMs(running,now)>=60000&&focusActiveMs(running,now)<=86400000;
 const start=(id:EntityId)=>{const item=items.find(i=>i.id===id);if(!ready||previous||!item?.eligible||item.active||running&&!canSwitch)return;submit(()=>queueStartCommand(item,running,device,readFocusCycle(storage).focusMinutes,newEntityId(),new Date().toISOString()))};
 const sessionItems=items.filter(i=>i.eligible),config=readFocusCycle(storage),rounds=queueSessionRounds(sessionItems,config,split),sessionReady=rounds<=20&&ready&&!previous&&!running&&sessionItems.length>=2&&sessionItems.length<=20&&sessionItems.every(i=>i.confirmed);
 const sessionPlan=rounds<=20&&sessionItems.length>=2&&sessionItems.length<=20&&sessionItems.every(i=>i.confirmed)?queueSessionPlan(sessionItems,config,split):null;
 const next=items.find(i=>i.eligible&&!i.active),budget=items.reduce((n,i)=>n+i.budget,0),actual=items.reduce((n,i)=>n+Math.min(i.actual,i.budget),0);
 return <section className="review-section focus-queue-section" aria-label="今日专注队列"><Details className="focus-queue-disclosure" open={expanded} onToggle={(e:{currentTarget:{open:boolean}})=>setExpanded(e.currentTarget.open)}><summary><span>今日专注队列</span><small>{items.filter(i=>i.done).length}/{q.items.length} 项预算已达</small></summary><p className="muted small">仅本机保存队列顺序；预算按任务全部已保存专注计算（含暂停扣除，不含休息）。手动启动下一任务；已同步确认的同设备普通计时可原子结束并切换，不自动完成任务。连续会话冻结已确认的任务顺序及版本，可选择每任务一轮或拆分多个阶段，每次最多20轮，前台联网时自动推进，任务或依赖失效即停止。</p>
 {ready&&running&&running.ownerDeviceId===device&&!running.cycle&&!model?.switchReady&&<p className="muted small" role="status">当前计时尚未同步确认，暂不可原子切换任务。</p>}
 {(state.error||error)&&<p role="alert">{state.error||error}<button type="button" className="text-link" disabled={loading||state.saving} onClick={()=>{store.reload();setRetry(n=>n+1)}}>重新读取队列</button></p>}
 {loading&&<p role="status">{model?'正在更新专注预算，暂不可操作…':'正在读取真实任务与专注预算…'}</p>}
 {previous&&<button className="secondary" disabled={!ready||!!running?.cycle} onClick={()=>save({date:today,items:items.filter(i=>i.eligible).map(i=>({id:i.id,skipped:false}))})}>恢复 {q.date} 未完成队列</button>}
 {running?.queuePlan&&<p role="status">连续队列 · 第 {running.cycle?.round}/{running.queuePlan.members.length} {running.queuePlan.split?'轮':'项'} · {running.cycle?.phase==='break'?'休息':'专注'}</p>}
 {budget>0&&<><progress aria-label="队列预算进度" max={budget} value={actual}/><small>{duration(actual)} / {duration(budget)}</small></>}
 {!previous&&<><label><input type="checkbox" checked={split} disabled={!ready||!!running} onChange={e=>setSplit(e.target.checked)}/> 按剩余预算拆分多轮</label>{split&&rounds>20&&<p role="alert">预计 {rounds} 轮，超过20轮上限，请缩小队列或调整单轮时长。</p>}<form className="workspace-actions" onSubmit={e=>{e.preventDefault();setChoice('');setQuery(search.trim())}}><input aria-label="搜索队列候选任务" maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/><button className="secondary" disabled={loading}>搜索任务</button></form><small className="muted">显示 {model?.choices.length??0}/{model?.matched??0} 项候选，搜索可查找其他任务。</small><div className="workspace-actions"><Select aria-label="选择队列任务" value={choice} onValueChange={setChoice} disabled={!ready||!!running?.cycle}><Option value="">选择任务</Option>{model?.choices.map(t=><Option key={t.id} value={t.id}>{t.title}</Option>)}</Select><button className="secondary" disabled={!ready||!selected||!!running?.cycle} onClick={()=>{if(selected)add([selected.id])}}>加入队列</button><button className="secondary" disabled={!ready||!!running?.cycle||!model?.backlogCount||model.backlogCount>100-q.items.length} onClick={()=>add(model?.backlog??[])}>加入今日与积压</button><button className="primary" disabled={!ready||!next||!!running&&!canSwitch} onClick={()=>next&&start(next.id)}>{running?'结束并切换下一任务':'启动下一任务'}</button><button className="secondary" disabled={!sessionReady} onClick={()=>{if(!sessionReady)return;const config=readFocusCycle(storage),plan=queueSessionPlan(sessionItems,config,split),minutes=plan.members.map(m=>m.minutes).join(' / ');if(window.confirm('按当前顺序执行 '+sessionItems.length+' 项任务，各轮 '+minutes+' 分钟；任务变化时停止。开始连续会话？'))submit(()=>queueSessionCommand(sessionItems,config,newEntityId(),new Date().toISOString(),split))}}>启动连续会话</button><FocusHabitStart app={app} version={version} taskId={sessionPlan?.members[0].taskId??null} targetMinutes={sessionPlan?.members[0].minutes} cycle={sessionPlan?.cycle} queueMembers={sessionPlan?.members??[]} queueSplit={sessionPlan?.split} disabled={!sessionReady} execute={submit} onDirty={onDirty}/></div>{sessionPlan&&<small>计划专注：{sessionPlan.members.map(m=>m.minutes+' 分钟').join(' / ')}</small>}</>}
 <Rows items={items} locked={!ready||previous||!!running?.cycle} running={!ready||previous||!!running&&!canSwitch} startLabel={running?'结束并切换到':'开始队列任务'} canStart={(i:{active:boolean})=>!i.active} onMove={(id:EntityId,d:-1|1)=>save(moveQueue(q,id,d))} onSkip={(id:EntityId)=>save({...q,items:q.items.map(i=>i.id===id?{...i,skipped:!i.skipped}:i)})} onStart={(i:{id:EntityId})=>start(i.id)} onRemove={(id:EntityId)=>save({...q,items:q.items.filter(i=>i.id!==id)})}/>
 {!q.items.length&&!loading&&!state.error&&<p className="muted small">尚未加入任务。</p>}
 </Details></section>;
}
