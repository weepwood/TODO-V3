import {readPlannerPreferences} from '../core/planner-preferences.js';
import React,{useState,useMemo,useEffect,useRef} from 'react';
import {Modal,ActionButton} from '../ui.jsx';
import {TimeControl} from './TimeControl.jsx';
import {CheckInput} from '../design-system/Controls.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {defaultWeek,readWeek,saveWeek,validWeek,previewWeekReflow,applyWeekReflow,elapsedBudget} from '../core/weekly-planner.js';
import {calendarBusy} from '../core/productivity.js';
import {shiftDay,validDate,civilWeekday} from '../core/domain.js';
export default function WeeklyPlanner({storage,data,date,update,onClose,open=true,onExited=/** @type {(()=>void)|undefined} */(undefined),onPresented=/** @type {(()=>void)|undefined} */(undefined),v3=/** @type {{version:string|undefined,busy:boolean,zone:string,load:(query:import("../core/v3/weekly-planning.ts").WeeklyQuery,version:string,now:number,signal:AbortSignal)=>Promise<import("../core/v3/weekly-planning.ts").WeeklyModel>,apply:(query:import("../core/v3/weekly-planning.ts").WeeklyQuery,proposal:import("../core/v3/weekly-planning.ts").Move[],version:string)=>Promise<boolean>}|undefined} */(undefined)}){
 const [remote,setRemote]=useState(null),[retry,setRetry]=useState(0),[applying,setApplying]=useState(false);

 const [initial]=useState(()=>{const prefs=readPlannerPreferences(storage),fallback=v3?defaultWeek().map(r=>({...r,start:prefs.workStart,end:prefs.workEnd})):defaultWeek();try{return {rows:readWeek(storage)||fallback,error:''}}catch(e){return {rows:fallback,error:e.message}}});
 const [saved,setSaved]=useState(initial.rows);
 const [week,setWeek]=useState(initial.rows),[days,setDays]=useState(7),[proposal,setProposal]=useState(null),[message,setMessage]=useState(initial.error);
 const legacyBudgets=useMemo(()=>v3?[]:Array.from({length:days},(_,i)=>shiftDay(date,i)).filter(validDate).map(d=>{const h=week[civilWeekday(d)];return {date:d,enabled:h.enabled,budget:h.enabled?elapsedBudget([...data.tasks,...calendarBusy(data.calendarEvents)],d,h.start,h.end):null}}),[v3!==undefined,data,date,week,days]);
 const load=v3?.load,version=v3?.version,zone=v3?.zone;
 const key=JSON.stringify([{date,days,week,zone},version,retry]);
 useEffect(()=>{
  if(!open||!load||version==null||!validWeek(week))return;
  const controller=new AbortController();
  load(JSON.parse(key)[0],version,Date.now(),controller.signal).then(model=>{if(!controller.signal.aborted)setRemote({key,load,model,error:''})}).catch(e=>{if(!controller.signal.aborted)setRemote({key,load,model:null,error:String(e?.message??e)})});
  return()=>controller.abort();
 },[key,load,version,open]);
 const liveResult=v3&&remote?.key===key&&remote?.load===load?remote:null;
 const liveProposal=v3?(proposal?.key===key&&proposal?.load===load?proposal.rows:null):proposal;
 const exitView=useRef({current:liveResult,shownProposal:liveProposal,budgets:legacyBudgets});
 if(open)exitView.current={current:liveResult,shownProposal:liveProposal,budgets:legacyBudgets};
 const {current,shownProposal,budgets:legacyExitBudgets}=exitView.current;
 const model=current?.model,budgets=v3?model?.budgets??[]:legacyExitBudgets;
 const disabled=!open||applying||!!v3&&(v3.busy||version==null);
 const canPreview=!disabled&&validWeek(week)&&(!v3||!!model&&!model.blocked);
 const close=()=>{if(!open||applying||v3?.busy)return;if(v3&&JSON.stringify(week)!==JSON.stringify(saved)&&!window.confirm('放弃未保存的工作周调整？'))return;onClose()};
 const preview=()=>{if(!canPreview)return;setProposal(v3?{key,load,rows:model.proposal}:previewWeekReflow(data,date,week,days,{notBefore:Date.now()}))};
 const apply=async()=>{
  if(!canPreview||!shownProposal?.length)return;
  if(!v3){const fresh=previewWeekReflow(data,date,week,days,{notBefore:Date.now()});if(JSON.stringify(fresh)!==JSON.stringify(proposal)){setProposal(fresh);setMessage('数据变化，请重新核对');return}update(d=>applyWeekReflow(d,date,week,days,proposal,{notBefore:Date.now()}));onClose();return}
  setApplying(true);try{if(await v3.apply(model.query,shownProposal,model.viewVersion))onClose();else{setProposal(null);setRetry(n=>n+1);setMessage('重排未保存，请重新预览')}}catch(e){setMessage(String(e));setProposal(null)}finally{setApplying(false)}
 };
 const edit=(day,fields)=>{setWeek(old=>old.map(r=>r.day===day?{...r,...fields}:r));setProposal(null)};
 return <Modal open={open} onExited={onExited} onPresented={onPresented} title="工作周与多日重排" onClose={close} className="professional-form-dialog weekly-planner-dialog" description={v3?"读取完整本机工作空间（所有清单及定时事件，不含全天事件），按实际经过分钟合并重叠占用；可预览重叠、已错过及专注超时影响的时间块；运行中专注至少预留未来15分钟（向上取整至15分钟边界）；保留锁定、正在执行、有记录的已错过任务及等待/暂缓任务。未拉取的远端变更不在此预览中。":"每周本机时段用于此工作台的多日重排；智能安排默认使用已保存工作周，可显式忽略。按实际经过分钟计算容量，不自动移动锁定或复杂任务。"}>
 <fieldset disabled={!open||applying||!!v3?.busy} className="planning-preview-fields"><div className="weekly-planner-grid"><section><h3>每周工作时段</h3><div className="professional-preview weekly-hours-list">{[1,2,3,4,5,6,0].map(day=><div className="record-row weekly-hours-row" key={day}><label className="compact-checkbox"><CheckInput checked={week[day].enabled} onChange={e=>edit(day,{enabled:e.target.checked})}/>周{'日一二三四五六'[day]}</label><TimeControl label={'周'+day+'开始'} value={week[day].start} required onChange={start=>edit(day,{start})}/><TimeControl label={'周'+day+'结束'} value={week[day].end} required onChange={end=>edit(day,{end})}/></div>)}</div>
 <div className="workspace-actions"><ActionButton disabled={!open||applying||!!v3?.busy||!validWeek(week)||!!initial.error} onClick={()=>{try{saveWeek(storage,week);setSaved(week);setMessage('工作周已保存')}catch(e){setMessage(e.message)}}}>保存工作周</ActionButton><SmartSelect aria-label="多日范围" value={String(days)} onValueChange={v=>{setDays(+v);setProposal(null)}}><SelectOption value="3">三日</SelectOption><SelectOption value="7">七日</SelectOption></SmartSelect></div></section>
 <section><h3>多日容量</h3>{v3&&<ActionButton compact disabled={disabled} onClick={()=>{setProposal(null);setRetry(n=>n+1)}}>重新读取容量</ActionButton>}{v3&&!current&&<p role="status">正在读取完整规划数据…</p>}{current?.error&&<p role="alert">{current.error}<button className="secondary" onClick={()=>setRetry(n=>n+1)}>重新读取</button></p>}{model?.blocked&&<p role="status">{model.blocked}</p>}{model&&<small className="muted">已检查 {model.examined} 条事实</small>}<div className="professional-preview" aria-label="多日容量">{budgets.map(r=><div className="record-row" key={r.date}><span>{r.date}</span><small>{!r.enabled?'休息日':r.budget?'全日空闲 '+Math.round(r.budget.remaining*10)/10+' / '+r.budget.capacity+' 分钟'+(v3?' · 未来可安排 '+r.futureFree+' 分钟':''):'时间边界不可安全表示'}</small></div>)}</div>
 {v3&&model&&<section aria-label="计划与实际"><h3>计划与实际</h3><small className="muted">当前任务时间块（含已完成，重叠分别计时）与已保存的有效专注（按开始日归属，含跨日会话）；不是历史计划快照。全天任务预计时长单列。</small><div className="professional-preview">{budgets.map(r=><div className="record-row" key={r.date}><span>{r.date}</span><small>定时计划 {r.currentTimedMinutes===null?'不可确定':Math.round(r.currentTimedMinutes*10)/10+' 分钟'} · 全天预计 {r.datedEstimateMinutes} 分钟 · 已记录专注 {Math.round(r.recordedFocusMinutes*10)/10} 分钟（未绑定任务 {Math.round(r.unboundFocusMinutes*10)/10} 分钟）</small></div>)}</div></section>}
 {shownProposal&&<div className="professional-preview" aria-label="多日重排预览">{shownProposal.length?shownProposal.map(r=><div className="record-row" key={r.id}><span>{r.title}{r.reason==='missed'?' · 已错过时间块':r.reason==='focus-overrun'?' · 专注超时影响':''}</span><small>{r.fromDate} {r.from} → {r.date} {r.to}</small></div>):<p className="muted">没有可安全重排的任务。</p>}</div>}
 </section></div>
 </fieldset>
 {message&&<p role="status">{message}</p>}<div className="dialog-actions"><ActionButton disabled={!canPreview} onClick={preview}>预览多日重排</ActionButton><ActionButton variant="primary" disabled={!canPreview||!shownProposal?.length} onClick={()=>void apply()}>确认多日重排</ActionButton></div></Modal>
}
