import {useEffect,useState} from 'react';
import {dayProjector,shiftDay} from '../../../core/v3/planning.ts';
import {nextActions} from '../../../core/v3/next-action.ts';
import type {ActionFact} from '../../../core/v3/next-action.ts';
import type {Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import {browseQuery} from './TaskOrganization.tsx';
import {canScheduleRow} from './row-presentation.ts';
import {SharedAction as Button} from '../../../components/TypedControls.ts';
type Page=Extract<Awaited<ReturnType<V3Application['nextActionPage']>>,{status:'ok'}>;
type Props={app:V3Application;version:Cursor;day:string;zone:string;disabled:boolean;onOpen:(id:EntityId)=>void;onRelease:(task:TaskRow)=>void;onSchedule:(task:TaskRow,day:string)=>void;undoTitle?:string;onUndo:()=>void};
export function NextActionPanel({app,version,day,zone,disabled,onOpen,onRelease,onSchedule,undoTitle,onUndo}:Props){
 const [expanded,setExpanded]=useState(false),[minutes,setMinutes]=useState(60),[retry,setRetry]=useState(0);
 const [result,setResult]=useState<{app:V3Application;key:string;facts:ActionFact[];next:TaskPageToken|null;examined:number}|null>(null);
 const [error,setError]=useState(''),[loading,setLoading]=useState(false);
 const key=JSON.stringify([version,day,zone,retry]);
 const current=result?.app===app&&result.key===key?result:null;
 useEffect(()=>{
  if(!expanded)return;
  let active=true;setError('');setLoading(true);
  const q=browseQuery('all');if(q.kind!=='browse')return;
  app.nextActionPage({...q,day,timeZone:zone},version).then(page=>{
   if(!active)return;if(page.status!=='ok'||page.viewVersion!==version)throw Error('任务版本已变化，请重试');
   setResult({app,key,facts:page.facts,next:page.next,examined:page.examined});
  }).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[app,key,expanded]);
 // Each additional page is an explicit user action. Use a separate effect
 // with cleanup so a late response cannot replace a new workspace or day.
 const [more,setMore]=useState<{app:V3Application;key:string;page:TaskPageToken}|null>(null);
 useEffect(()=>{
  if(!expanded||!more||more.app!==app||more.key!==key)return;
  let active=true;setLoading(true);setError('');
  const q=more.page.query;if(q.kind!=='browse')return;
  app.nextActionPage(q,version,more.page).then((page)=>{
   if(!active)return;if(page.status!=='ok'||page.viewVersion!==version)throw Error('任务版本已变化，请重试');
   const data:Page=page;
   setResult(old=>old?.app===app&&old.key===key?{...old,facts:[...old.facts,...data.facts],next:data.next,examined:old.examined+data.examined}:old);
  }).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active){setLoading(false);setMore(null)}});
  return()=>{active=false};
 },[app,key,more,expanded]);
 const rows=current?nextActions(current.facts,day,zone,minutes):[];
 const ready=rows.filter(r=>r.group==='ready'&&r.fits),long=rows.filter(r=>r.group==='ready'&&!r.fits),blocked=rows.filter(r=>r.group==='blocked'),backlog=rows.filter(r=>r.group==='backlog');
 const unavailable=disabled||loading||!!error||!current;
 const project=dayProjector(zone);
 const groups=[['当前行动与接下来',ready],['超出可用时间',long],['等待前置任务',blocked],['待安排',backlog],['待跟进',rows.filter(r=>r.group==='followup')],['等待外部事项',rows.filter(r=>r.group==='waiting')],['暂缓中',rows.filter(r=>r.group==='snoozed')]] as const;
 return <details className="review-section" open={expanded} onToggle={e=>{const open=e.currentTarget.open;if(open!==expanded){setExpanded(open);if(!open){setMore(null);setResult(null);setLoading(false)}}}}>
  <summary>下一步行动</summary>
  {expanded&&<div className="v3-form" aria-label="下一步行动建议">
   {undoTitle&&<div className="v3-actions"><span className="muted small">最近改期：{undoTitle}</span><Button compact disabled={disabled} onClick={onUndo}>撤销改期</Button></div>}
   <div className="v3-actions" role="group" aria-label="可用时间">{[15,30,60,120].map(m=><Button key={m} compact aria-pressed={minutes===m} onClick={()=>setMinutes(m)}>{m} 分钟</Button>)}</div>
   {error?<p role="alert">{error} <button type="button" className="text-link" onClick={()=>{setMore(null);setRetry(n=>n+1)}}>重新读取</button></p>:!current?<p role="status">正在读取任务…</p>:<>
    <p className="muted small" role="status">已检查 {current.examined} 条，读取 {current.facts.length} 项待办；{current.next?'仅当前已读候选，未覆盖全部任务':'候选读取完成'}。建议仅供选择，不会自动修改计划。</p>
    {groups.filter(([label,items],i)=>i<4||items.length>0).map(([label,items])=><section className="review-section" key={label}><h3>{label} · {items.length}</h3>{items.length?items.slice(0,5).map(({task,reasons,group},index)=><div className="review-task-row" key={task.id}><button type="button" className="review-task-link" disabled={unavailable} onClick={()=>onOpen(task.id)}><strong>{label==='当前行动与接下来'&&index===0?'当前建议：':''}{task.title}</strong><small>{task.durationMinutes} 分钟 · {reasons.join(' · ')}</small></button>{task.executionHold&&<button type="button" className="secondary compact" disabled={unavailable} onClick={()=>onRelease(task)}>恢复执行</button>}{(group==='ready'||group==='backlog')&&canScheduleRow(task)&&<button type="button" className="secondary compact" disabled={unavailable} onClick={()=>onSchedule(task,project(task.start)===day?shiftDay(day,1):day)}>{project(task.start)===day?'延期一天':'安排今天'}</button>}</div>):<p className="muted small">暂无符合条件的已读任务</p>}{items.length>5&&<small className="muted">显示前5项</small>}</section>)}
    {current.next&&<Button compact disabled={unavailable||(current.facts.length>=200||current.examined>=800)} onClick={()=>setMore({app,key,page:current.next!})}>{(current.facts.length>=200||current.examined>=800)?'已达到本次候选上限':'读取下一批'}</Button>}
   </>}
  </div>}
 </details>;
}
