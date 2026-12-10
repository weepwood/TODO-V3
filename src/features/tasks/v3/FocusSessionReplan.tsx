import {useEffect,useState} from 'react';
import type {DialogPresentation} from './useRetainedDialog.ts';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import type {Cursor,Command,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from './ui-preferences.ts';
import {readFocusCycle} from './focus-preferences.ts';
import {recoveryQueueFacts,recoveryStartCommand,queueSessionRounds,queueSessionPlan} from './focus-queue.ts';
import {newEntityId} from './task-intents.ts';

type Model=Awaited<ReturnType<V3Application['focusRecoveryModel']>>;
export function FocusSessionReplan({app,version,sessionId,today,storage,disabled,execute,onClose,onDirty,open,onExited,onPresented}:DialogPresentation&{app:V3Application;version:Cursor;sessionId:EntityId;today:string;storage:UiPreferences;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onClose:()=>void;onDirty:(id:string,dirty:boolean)=>void}){
 type Draft={app:V3Application;storage:UiPreferences;sessionId:EntityId;today:string;model:Model;order:EntityId[];excluded:EntityId[]};
 const [draft,setDraft]=useState<Draft|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[split,setSplit]=useState(true),[retry,setRetry]=useState(0);
 const matches=(d:Draft|null):d is Draft=>!!d&&d.app===app&&d.storage===storage&&d.sessionId===sessionId&&d.today===today;
 const visible=matches(draft)?draft:null,model=visible?.model??null,order=visible?.order??[],excluded=visible?.excluded??[];
 useEffect(()=>{onDirty('focus-session-replan',open);return()=>onDirty('focus-session-replan',false)},[open,onDirty]);
 useEffect(()=>{if(!open)return;const abort=new AbortController();setLoading(true);setError('');app.focusRecoveryModel(sessionId,today,Intl.DateTimeFormat().resolvedOptions().timeZone,version,abort.signal).then(r=>{
  if(abort.signal.aborted)return;
  setDraft(old=>{
   const prior=matches(old)?old:null,ids=r.rows.map(row=>row.id),known=new Set(prior?.order??[]);
   // Keep explicit order and opt-outs. A newly available task is never
   // silently opted back in after it was unavailable or absent.
   const order=[...(prior?.order??[]).filter(id=>ids.includes(id)),...ids.filter(id=>!known.has(id))];
   const excluded=r.rows.filter(row=>row.reason!==null||row.remaining<60||prior&&(prior.excluded.includes(row.id)||!known.has(row.id))).map(row=>row.id);
   return {app,storage,sessionId,today,model:r,order,excluded};
  });
 }).catch(e=>{if(!abort.signal.aborted)setError(String(e))}).finally(()=>{if(!abort.signal.aborted)setLoading(false)});return()=>abort.abort()},[app,storage,sessionId,today,version,retry,open]);
 const current=!!model&&model.viewVersion===version&&model.sessionId===sessionId&&!loading&&!error;
 const allFacts=model?recoveryQueueFacts(model.rows):[],facts=order.flatMap(id=>allFacts.filter(r=>r.id===id&&!excluded.includes(id))),config=readFocusCycle(storage),rounds=facts.length===1?1:queueSessionRounds(facts,config,split);
 const plan=facts.length>1&&rounds<=20?queueSessionPlan(facts,config,split):null;
 const minutes=plan?plan.members.reduce((n,m)=>n+m.minutes,0):facts.length===1?Math.min(config.focusMinutes,Math.floor(facts[0].remaining/60)):0;
 const editable=open&&current&&!disabled;
 const move=(id:EntityId,delta:-1|1)=>{if(!editable)return;setDraft(old=>{if(!matches(old))return old;const next=[...old.order],i=next.indexOf(id),j=i+delta;if(i<0||j<0||j>=next.length)return old;next.splice(j,0,next.splice(i,1)[0]);return {...old,order:next}})};
 const toggle=(id:EntityId,checked:boolean)=>{if(!editable)return;setDraft(old=>matches(old)?{...old,excluded:checked?old.excluded.filter(x=>x!==id):[...new Set([...old.excluded,id])]}:old)};
 const ready=open&&current&&!disabled&&facts.length>0&&rounds<=20;
 return <SharedDialog open={open} onExited={onExited} onPresented={onPresented} layout="structured" title="重新规划未完成专注" onClose={onClose}>
 <p>重新读取原会话未完成预算、此后已保存的专注及当前任务状态。保留旧会话和习惯流水，新计时不修改原记录。</p>
 {loading&&<p role="status">{model?'正在更新任务与预算，保留当前选择…':'正在检查最新任务与预算…'}</p>}{error&&<p role="alert">{error}<button type="button" className="text-link" onClick={()=>setRetry(n=>n+1)}>重新读取</button></p>}
 {model&&<><p className="muted small">原会话{model.previouslyBound?'已绑定习惯；新会话不自动继承绑定，请按需重新绑定。':'未绑定习惯。新会话也不自动绑定。'} 本次不修改今日队列。</p>
 {order.flatMap(id=>model.rows.filter(r=>r.id===id)).map((r,i)=><div key={r.id} className="record-row"><span><strong>{r.title}</strong><small>{r.revision!==r.originalRevision?'任务版本已变化 · ':''}原计划剩余 {Math.floor(r.originalRemaining/60)} 分钟{r.subsequentMs?' · 此后已专注 '+Math.floor(r.subsequentMs/60000)+' 分钟':''}</small></span><small>{r.reason??('可重新规划 '+Math.floor(r.remaining/60)+' 分钟')}</small>{!r.reason&&r.remaining>=60&&<div className="workspace-actions"><label><input type="checkbox" aria-label={'纳入 '+r.title} checked={!excluded.includes(r.id)} disabled={!editable} onChange={e=>toggle(r.id,e.target.checked)}/> 纳入新计划</label><button type="button" className="secondary compact" aria-label={'上移 '+r.title} disabled={!editable||i===0} onClick={()=>move(r.id,-1)}>↑</button><button type="button" className="secondary compact" aria-label={'下移 '+r.title} disabled={!editable||i===order.length-1} onClick={()=>move(r.id,1)}>↓</button></div>}</div>)}
 {facts.length>1&&<label><input type="checkbox" checked={split} disabled={!editable} onChange={e=>setSplit(e.target.checked)}/> 按剩余预算拆分多轮</label>}
 {rounds>20?<p role="alert">计划超过20轮，请取消多轮拆分或调整专注设置。</p>:<p>新计划：{facts.length} 项任务 · {rounds} 轮 · {minutes} 分钟{facts.length===1?'（单次专注）':''}</p>}
 {facts.length===0&&<p>没有选中的可重新规划任务。请检查等待状态、待同步修改或未完成依赖。</p>}</>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>取消</button><button type="button" className="primary" disabled={!ready} onClick={()=>{if(ready)execute(()=>recoveryStartCommand(facts,config,newEntityId(),new Date().toISOString(),split),onClose)}}>确认启动新计划</button></div>
 </SharedDialog>;
}
