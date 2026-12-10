import {useRetainedDialog} from './useRetainedDialog.ts';
import {FocusSessionReplan} from './FocusSessionReplan.tsx';
import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import {AnimatedDetails} from '../../../components/AnimatedDetails.jsx';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Cursor,EntityId,Command} from '../../../core/v3/contracts.ts';
import type {UiPreferences} from './ui-preferences.ts';
const Details=AnimatedDetails as unknown as ComponentType<Record<string,unknown>>;
const duration=(ms:number)=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+' 分钟'+(s%60?' '+s%60+' 秒':'')};
const labels={running:'进行中',cancelled:'已取消','goal-reached':'达到计划时长',ended:'已结束 · 未达到计划时长'} as const;
export function FocusSessionHistory({app,version,today,storage,disabled,execute,onDirty,requestedSession,onRequestHandled}:{app:V3Application;version:Cursor;today:string;storage:UiPreferences;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void;requestedSession?:EntityId|null;onRequestHandled?:()=>void}){
 type Model=Awaited<ReturnType<V3Application['focusSessionHistory']>>;
 const [open,setOpen]=useState(false),[paging,setPaging]=useState<{app:V3Application;storage:UiPreferences;anchors:(EntityId|undefined)[]}>({app,storage,anchors:[undefined]}),[snapshot,setSnapshot]=useState<{app:V3Application;storage:UiPreferences;anchor:EntityId|undefined;model:Model}|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
 const [replan,setReplan]=useState<{app:V3Application;storage:UiPreferences;id:EntityId|null}|null>(null);
 const selected=replan?.app===app&&replan.storage===storage?replan.id:null;
 const replanPresence=useRetainedDialog(selected);
 const anchors=paging.app===app&&paging.storage===storage?paging.anchors:[undefined],anchor=anchors.at(-1);
 const setAnchors=(update:(a:(EntityId|undefined)[])=> (EntityId|undefined)[])=>setPaging(old=>({app,storage,anchors:update(old.app===app&&old.storage===storage?old.anchors:[undefined])}));
 const startReplan=(id:EntityId)=>setReplan({app,storage,id});
 useEffect(()=>{if(requestedSession&&!disabled){setOpen(true);startReplan(requestedSession);onRequestHandled?.()}},[app,storage,requestedSession,disabled,onRequestHandled]);
 const model=snapshot?.app===app&&snapshot.storage===storage&&snapshot.anchor===anchor?snapshot.model:null;
 useEffect(()=>{if(!open)return;const abort=new AbortController();setLoading(true);setError('');app.focusSessionHistory(version,anchor,abort.signal).then(r=>{if(!abort.signal.aborted)setSnapshot({app,storage,anchor,model:r})}).catch(e=>{if(!abort.signal.aborted)setError(String(e))}).finally(()=>{if(!abort.signal.aborted)setLoading(false)});return()=>abort.abort()},[app,storage,version,anchor,open,retry]);
 const ready=!!model&&open&&!loading&&!error&&model.viewVersion===version;
 return <><Details className="queue-history" open={open} onToggle={(e:{currentTarget:{open:boolean}})=>setOpen(e.currentTarget.open)}><summary>连续会话历史{model?' · '+model.total+' 次':''}</summary>
 <p className="muted small">按真实跨任务会话聚合，不受专注记录分页影响。只计已保存的有效专注与休息，不推断结束原因；任务名称显示当前名称。</p>
 {loading&&<p role="status">{model?'正在更新会话历史，暂不可操作…':'正在读取会话历史…'}</p>}{error&&<p role="alert">{error}<button type="button" className="text-link" onClick={()=>setRetry(n=>n+1)}>重新读取</button>{anchors.length>1&&<button type="button" className="text-link" onClick={()=>{setAnchors(()=>[undefined]);setRetry(n=>n+1)}}>返回首页</button>}</p>}
 {model&&<>{model.rows.length===0&&<p className="muted small">暂无连续会话记录。</p>}{model.rows.map(r=><details key={r.id} className="focus-history-day"><summary><span>{new Date(r.startedAt).toLocaleString()} · {labels[r.status]}</span><small>{r.completed}/{r.taskCount} 项达到阶段目标 · {duration(r.focusMs)} / {duration(r.goalMs)}</small></summary>
 <p className="muted small">已完成 {r.completedRounds}/{r.roundCount} 轮 · 已保存休息 {duration(r.breakMs)}{r.endedAt?' · '+new Date(r.endedAt).toLocaleString():''}</p><progress aria-label="会话有效专注进度" max={r.goalMs} value={Math.min(r.goalMs,r.focusMs)}/>
 {r.tasks.map((t,i)=><div className="record-row" key={t.id}><span><strong>{i+1}. {t.title}</strong><small>启动时版本 {t.revision} · {t.completedRounds}/{t.rounds} 轮</small></span><small>{duration(t.focusMs)} / {duration(t.goalMs)}</small></div>)}
 {(r.status==='ended'||r.status==='cancelled')&&<button type="button" className="secondary" disabled={!ready||disabled} onClick={()=>{if(ready&&!disabled)startReplan(r.id)}}>重新规划未完成专注</button>}
 <details><summary>阶段明细 · {r.phases.length} 项</summary>{r.phases.map(p=><div className="record-row" key={p.id}><span>第 {p.cycle!.round} 轮 · {p.cycle!.phase==='break'?'休息':'专注'}<small>{new Date(p.startedAt).toLocaleString()}</small></span><small>{p.status==='running'?'进行中':p.status==='cancelled'?'已取消':'已保存'}</small></div>)}</details></details>)}
 <div className="workspace-actions"><button type="button" className="secondary" disabled={!ready||anchors.length===1} onClick={()=>setAnchors(a=>a.slice(0,-1))}>上一页会话</button><small>第 {anchors.length} 页</small><button type="button" className="secondary" disabled={!ready||!model.next} onClick={()=>ready&&model.next&&setAnchors(a=>[...a,model.next!])}>下一页会话</button></div></>}
 </Details>{replan?.app===app&&replan.storage===storage&&replanPresence.value&&<FocusSessionReplan key={replanPresence.session} open={replanPresence.open} onPresented={replanPresence.onPresented} onExited={replanPresence.onExited} app={app} version={version} sessionId={replanPresence.value} today={today} storage={storage} disabled={disabled} execute={execute} onClose={()=>setReplan({app,storage,id:null})} onDirty={onDirty}/>}
 </>;
}
