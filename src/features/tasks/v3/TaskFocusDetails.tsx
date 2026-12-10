import {useEffect,useState} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Cursor,TaskRow} from '../../../core/v3/contracts.ts';
type Model=Awaited<ReturnType<V3Application['taskFocusModel']>>;
const duration=(ms:number)=>{
 const seconds=Math.floor(ms/1000),minutes=Math.floor(seconds/60),remainder=seconds%60;
 return minutes+' 分钟'+(remainder?' '+remainder+' 秒':'')+(ms>0&&seconds===0?'（不足1秒）':'');
};
export function TaskFocusDetails({app,task,version,visible}:{app:V3Application;task:TaskRow;version:Cursor;visible:boolean}){
 const [open,setOpen]=useState(false),[retry,setRetry]=useState(0);
 const [snapshot,setSnapshot]=useState<{app:V3Application;data:Model}|null>(null),[settled,setSettled]=useState<{app:V3Application;id:TaskRow['id'];version:Cursor;retry:number;error:string}|null>(null);
 const model=snapshot?.app===app&&snapshot.data.id===task.id?snapshot.data:null;
 const result=settled?.app===app&&settled.id===task.id&&settled.version===version&&settled.retry===retry?settled:null;
 const current=!!result&&!result.error&&model?.viewVersion===version&&model.revision===task.revision;
 useEffect(()=>{
  if(!visible||!open)return;
  const abort=new AbortController();
  app.taskFocusModel(task.id,version,abort.signal).then(data=>{if(!abort.signal.aborted){setSnapshot({app,data});setSettled({app,id:task.id,version,retry,error:''})}}).catch(e=>{if(!abort.signal.aborted)setSettled({app,id:task.id,version,retry,error:String(e)})});
  return()=>abort.abort();
 },[app,task.id,version,visible,open,retry]);
 return <details className="v3-task-focus-details" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
 <summary>专注投入{model?' · '+duration(model.actualMs):''}</summary>
 {open&&<div className="v3-form" aria-label="任务专注投入" aria-busy={!current&&!result?.error||undefined}>
 {result?.error?<p role="alert">{result.error}{model?' · 保留上次结果':''}<button type="button" className="text-link" onClick={()=>setRetry(n=>n+1)}>重新读取专注投入</button></p>:!current?<small role="status">{model?'正在更新专注投入…':'正在读取专注投入…'}</small>:null}
 {model&&<><div className="record-row"><span>预计时长（已保存）</span><strong>{duration(model.budgetMs)}</strong></div>
 <div className="record-row"><span>实际投入 · {model.count} 项</span><strong>{duration(model.actualMs)}</strong></div>
 <progress aria-label="任务专注预算进度" max={model.budgetMs} value={Math.min(model.actualMs,model.budgetMs)}/>
 <div className="record-row"><span>{model.overrunMs?'超出预算':'剩余预算'}</span><strong>{duration(model.overrunMs||model.remainingMs)}</strong></div>
 <small className="muted">仅统计本机已保存的有效专注，扣除暂停，不含休息、取消和进行中的计时；不代表全部工作时间，预算不等于任务完成进度。</small>
 {model.recent.length>0&&<details><summary>最近 {model.recent.length}/{model.count} 项来源记录</summary>{model.recent.map(r=><div key={r.id} className="record-row"><span>{new Date(r.startedAt).toLocaleString()}<small title={r.id}>{r.id.slice(0,8)}{r.habitCredit?' · 计入习惯 '+r.habitCredit.minutes+' 分钟 · '+r.habitCredit.day:''}</small></span><strong>{duration(r.activeMs)}</strong></div>)}</details>}
 </>}
 </div>}</details>;
}
