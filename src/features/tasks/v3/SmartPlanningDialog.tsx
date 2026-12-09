import {readPlannerPreferences} from '../../../core/planner-preferences.js';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {ComponentType,ReactNode,InputHTMLAttributes} from 'react';
import {ActionButton} from '../../../ui.jsx';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';
import {CheckInput} from '../../../design-system/Controls.jsx';
import {SmartSelect,SelectOption} from '../../../components/SmartSelect.jsx';
import {defaultWeek,readWeek} from '../../../core/v3/weekly-planning.ts';
import type {SmartModel,SmartQuery} from '../../../core/v3/weekly-planning.ts';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {Run} from './TaskOrganization.tsx';
import type {DialogPresentation} from './useRetainedDialog.ts';
const Option=SelectOption as ComponentType<{value:string;children:ReactNode}>;
const Select=SmartSelect as ComponentType<{value:string;onValueChange:(v:string)=>void;children:ReactNode;disabled?:boolean;'aria-label'?:string}>;
const Checkbox=CheckInput as ComponentType<InputHTMLAttributes<HTMLInputElement>>;
export function SmartPlanningDialog({app,preferences,date,zone,listId,version,busy,run,onClose,open,onExited,onPresented}:DialogPresentation&{app:V3Application;preferences:UiPreferences;date:string;zone:string;listId:EntityId|null;version:Cursor;busy:boolean;run:Run;onClose:()=>void}){
 const [hours]=useState(()=>readPlannerPreferences(preferences));
 const [saved]=useState(()=>{const fallback=defaultWeek().map(r=>({...r,start:hours.workStart,end:hours.workEnd}));try{return {week:readWeek(preferences)??fallback,error:''}}catch(e){return {week:fallback,error:String(e)}}});
 const [days,setDays]=useState<1|3|7>(1),[split,setSplit]=useState(true),[reserve,setReserve]=useState(10),[backlog,setBacklog]=useState(true),[ignore,setIgnore]=useState(false);
 const [retry,setRetry]=useState(0),[result,setResult]=useState<{app:V3Application;key:string;model:SmartModel|null;error:string}|null>(null),[excluded,setExcluded]=useState<EntityId[]>([]),[saving,setSaving]=useState(false);
 const query=useMemo<SmartQuery>(()=>({date,zone,days,week:ignore?Array.from({length:7},(_,day)=>({day,enabled:true,start:hours.workStart,end:hours.workEnd})):saved.week,split,reserve,includeBacklog:backlog,listId}),[date,zone,days,saved,ignore,split,reserve,backlog,listId,hours]);
 const key=JSON.stringify([query,version,retry]),liveResult=result?.app===app&&result.key===key?result:null;
 const exitResult=useRef(liveResult);if(open)exitResult.current=liveResult;
 const current=open?liveResult:exitResult.current,model=current?.model;
 useEffect(()=>{
  if(!open)return;
  setExcluded([]);
  if(saved.error&&!ignore)return;
  const abort=new AbortController();
  app.smartPlanning(query,version,Date.now(),abort.signal).then(model=>{if(!abort.signal.aborted)setResult({app,key,model,error:''})}).catch(e=>{if(!abort.signal.aborted)setResult({app,key,model:null,error:String(e?.message??e)})});
  return()=>abort.abort();
 },[app,key,query,version,saved.error,ignore,open]);
 const selected=model?.placements.filter(p=>!excluded.includes(p.id)).map(p=>p.id)??[];
 const disabled=!open||busy||saving||!model||!!model.blocked;
 const apply=async()=>{
  if(disabled||!model||!selected.length)return;
  setSaving(true);
  try{if(await run(()=>app.executeSmartPlanning(model.query,model.placements,selected,model.viewVersion)))onClose();else setRetry(n=>n+1)}finally{setSaving(false)}
 };
 return <Modal open={open} title="智能时间安排" description="按截止期限、优先级安排未定时任务，避开完整本机日程和运行中专注预留时段。只安排选定清单的候选，但容量包含所有清单。剩余专注按已完成会话扣减；不自动移动锁定、重复、等待、暂缓或有关联的任务。未拉取的远端变化不在此预览中。" className="professional-form-dialog" onClose={()=>{if(open&&!saving&&!busy)onClose()}} onExited={onExited} onCloseAutoFocus={undefined} onPresented={onPresented}>
  <fieldset disabled={!open||saving||busy} className="planning-preview-fields">
   <div className="workspace-actions">
    <Select aria-label="安排范围" value={String(days)} onValueChange={(v:string)=>setDays(Number(v) as 1|3|7)}>{[1,3,7].map(n=><Option key={n} value={String(n)}>{n} 日</Option>)}</Select>
    <Select aria-label="规划预留余量" value={String(reserve)} onValueChange={(v:string)=>setReserve(Number(v))}>{[0,10,20,30,40,50].map(n=><Option key={n} value={String(n)}>预留 {n}% 空闲时间</Option>)}</Select>
    <label className="compact-checkbox"><Checkbox checked={split} onChange={e=>setSplit(e.target.checked)}/>允许拆分时间段</label>
    <label className="compact-checkbox"><Checkbox checked={backlog} onChange={e=>setBacklog(e.target.checked)}/>包含积压任务</label>
    <label className="compact-checkbox"><Checkbox checked={ignore} onChange={e=>setIgnore(e.target.checked)}/>本规划会话忽略工作周（每天 {hours.workStart}–{hours.workEnd}）</label>
   </div>
   {saved.error&&!ignore?<p role="alert">{saved.error}；请修正配置或显式忽略。</p>:!current?<p role="status">正在读取完整规划数据…</p>:current.error?<p role="alert">{current.error}</p>:null}
   {model?.blocked&&<p role="status">{model.blocked}</p>}
   <section aria-label="智能安排容量">{model?.capacity.map(r=><div key={r.date} className="record-row"><span>{r.date} · {r.enabled?'未来空闲 '+r.usable+' 分钟':'休息日'}</span><small>已预留 {r.reserved} · 建议 {r.planned} · 未分配 {r.remaining} 分钟</small></div>)}</section>
   <section aria-label="智能安排预览">
    {model?.placements.map(p=><div className="record-row" key={p.id}><label className="compact-checkbox"><Checkbox aria-label={'安排 '+p.title} checked={!excluded.includes(p.id)} onChange={e=>setExcluded(ids=>e.target.checked?ids.filter(id=>id!==p.id):[...ids,p.id])}/>{p.title}</label><small>{p.parts.reduce((n,r)=>n+r.minutes,0)} 分钟 · {p.parts.length} 段{p.parts.map((r,i)=><span key={i} className="segment-time"> · {r.date} {r.time} / {r.minutes} 分钟</span>)}</small></div>)}
    {model&&!model.blocked&&!model.placements.length&&<p className="muted">没有可安排的任务或空闲时段。</p>}
   </section>
   {!!model?.skippedCount&&<p className="muted small">未安排 {model.skippedCount} 项{model.skippedCount>50?'（显示前50项）':''}。</p>}
   {model?.skipped.map(r=><div key={r.id} className="record-row"><span>{r.title}</span><small>{r.reason}</small></div>)}
  </fieldset>
  <div className="dialog-actions"><ActionButton disabled={!open||saving||busy} onClick={()=>setRetry(n=>n+1)} icon={undefined}>重新预览</ActionButton><ActionButton variant="primary" disabled={disabled||!selected.length} onClick={()=>void apply()} icon={undefined}>应用安排</ActionButton></div>
 </Modal>;
}
