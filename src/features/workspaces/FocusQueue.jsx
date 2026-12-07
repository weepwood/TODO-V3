import {AnimatedDetails} from '../../components/AnimatedDetails.jsx';
import {NumberField} from '../../ui.jsx';
import {id} from '../../core/domain.js';
import React,{useState,useEffect,useMemo} from 'react';
import {SearchSelect} from '../../components/SearchSelect.jsx';
import {SelectOption} from '../../components/SmartSelect.jsx';
import {FocusQueueRows} from './FocusQueueRows.jsx';
import {FOCUS_QUEUE_KEY,readFocusQueue,queueItems,moveQueue,previousQueue,carryQueue,makeQueueRun,queueRunProgress} from '../../core/focus-queue.ts';
import {startFocusTimer,startQueueRun} from '../../core/focus-engine.js';
import {durationText} from '../tasks/PomodoroPlan.jsx';
export function FocusQueue({data,update,today,storage,onBind}){
 const read=()=>{try{return {queue:readFocusQueue(storage,today),error:''}}catch{return {queue:{date:today,items:[]},error:'队列读取失败，原数据保留'}}};
 const [state,setState]=useState(read),[choice,setChoice]=useState(''),[message,setMessage]=useState(''),[goal,setGoal]=useState(90);
 useEffect(()=>{setState(read());setChoice('')},[storage,today]);
 const queue=state.queue,items=useMemo(()=>queueItems(queue,data),[queue,data.tasks,data.sessions,data.focusConfig,data.timer]);
 const save=next=>{if(data.timer?.queueRun){setMessage('连续会话进行中，请先结束会话再编辑队列');return}try{storage.setItem(FOCUS_QUEUE_KEY,JSON.stringify(next));setState({queue:next,error:''});setMessage('')}catch{setMessage('队列保存失败，原队列保留')}};
 const choices=data.tasks.filter(t=>t.status==='pending'&&!t.deletedAt&&!queue.items.some(i=>i.id===t.id));
 function add(ids){if(state.error)return;const unique=[...new Set([...queue.items.map(i=>i.id),...ids])];if(unique.length>100){setMessage('最多100项任务');return}save({...queue,items:unique.map(id=>queue.items.find(i=>i.id===id)||{id,skipped:false})});setChoice('')}
 function start(item){if(data.timer||!item.eligible)return;onBind(item.id);update(d=>{const current=queueItems({items:[item]},d)[0];return current?.eligible?startFocusTimer(d,{mode:'focus',minutes:d.focusConfig.focus,taskId:item.id,now:Date.now(),planned:true}):d})}
 let previous=null;try{previous=previousQueue(storage,today)}catch{}
 const run=data.timer?.queueRun,runProgress=run?queueRunProgress(run,data):null;
 function startContinuous(){const plan=makeQueueRun(queue,data,goal*60,id());if(!plan||data.timer){setMessage('没有至少1分钟的可执行预算，或已有活动计时');return}const at=Date.now();update(d=>startQueueRun(d,plan,at))}
 const [expanded,setExpanded]=useState(!!run);
 useEffect(()=>{if(run)setExpanded(true)},[!!run]);
 const budget=items.reduce((n,i)=>n+i.budget,0),actual=items.reduce((n,i)=>n+Math.min(i.actual,i.budget),0),next=items.find(i=>i.eligible);
 return <section className="review-section focus-queue-section" aria-label="今日专注队列"><AnimatedDetails className="focus-queue-disclosure" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}><summary><span>今日专注队列</span><small>{items.filter(i=>i.done).length}/{items.length} 项预算已达{run?' · 连续会话进行中':''}</small></summary><p className="muted small">按任务已保存专注统计；默认手动切换，连续会话需显式启动，不自动完成任务。队列仅本机保存。</p>
 {previous&&queue.items.length===0&&<button className="secondary" onClick={()=>save(carryQueue(previous,data,today))}>恢复 {previous.date} 未完成队列</button>}
 {runProgress?<p className="muted small">连续会话 · {durationText(runProgress.actual)} / {durationText(run.goal)} · 自然到期继续，手动保存结束或重置停止；会话使用启动时的队列快照，执行期间不可编辑队列。</p>:<div className="workspace-actions queue-goal"><span className="muted small">会话目标</span><NumberField label="会话目标分钟" unit="分钟" min={1} max={1440} value={goal} onCommit={setGoal}/><button className="secondary" disabled={!!data.timer||!next} onClick={startContinuous}>启动连续会话</button></div>}
 {budget>0&&<><progress aria-label="队列预算进度" max={budget} value={actual}/><small>{durationText(actual)} / {durationText(budget)}</small></>}
 {state.error?<p role="alert">{state.error}</p>:<><div className="workspace-actions"><SearchSelect aria-label="选择队列任务" value={choice} onValueChange={setChoice}><SelectOption value="">选择任务</SelectOption>{choices.map(t=><SelectOption key={t.id} value={t.id}>{t.title}</SelectOption>)}</SearchSelect><button className="secondary" disabled={!choice||!!run} onClick={()=>add([choice])}>加入队列</button><button className="secondary" disabled={!!run} onClick={()=>add(choices.filter(t=>t.date&&t.date<=today).map(t=>t.id))}>加入今日与积压</button><button className="primary" disabled={!!data.timer||!next} onClick={()=>start(next)}>启动下一任务</button></div>
 <FocusQueueRows items={items.map(i=>({...i,title:i.task?.title||'已移除任务',summary:(i.active?'当前计时':i.skipped?'已跳过':i.done?'预算已达':!i.eligible?'不可执行':i.plan?.segments.length+' 个待执行番茄')+' · '+durationText(i.actual)+' / '+durationText(i.budget)}))} locked={!!run} running={!!data.timer} onMove={(id,delta)=>save(moveQueue(queue,id,delta))} onSkip={id=>save({...queue,items:queue.items.map(x=>x.id===id?{...x,skipped:!x.skipped}:x)})} onStart={start} onRemove={id=>save({...queue,items:queue.items.filter(x=>x.id!==id)})}/>

 {!items.length&&<p className="muted small">尚未加入任务。</p>}</>}{(data.queueHistory||[]).length>0&&<AnimatedDetails className="queue-history"><summary>连续会话历史 · {data.queueHistory.length} 次</summary>{data.queueHistory.slice(0,20).map(r=><div key={r.id} className="record-row"><span>{new Date(r.startedAt).toLocaleString()}<small>{r.tasks} 项 · {({goal:'达到目标',exhausted:'无可执行预算',manual:'手动结束',discard:'重置',sleep:'延迟恢复'})[r.reason]}</small></span><small>{durationText(r.actual)} / {durationText(r.goal)}</small></div>)}</AnimatedDetails>}{message&&<p role="alert">{message}</p>}</AnimatedDetails></section>
}
