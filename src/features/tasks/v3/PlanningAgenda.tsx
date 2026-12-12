import {CalendarAgendaHeader,CalendarAgendaRow} from '../../../components/CalendarAgenda.jsx';
import {SharedSearch as Search,SharedSegment as Segment,SharedTimeControl as Time} from '../../../components/TypedControls.ts';
import {useEffect,useState,useRef} from 'react';
import {createCalendarAgendaDrag,writeAgendaDragData} from '../../../components/CalendarAgendaDrag.js';
import {GripVertical} from 'lucide-react';
import {AGENDA_DRAG_TYPE} from './useAgendaPlacement.ts';
import type {AgendaPlacement} from './useAgendaPlacement.ts';
import {agendaScheduleCommand} from '../../../core/v3/plan-blocks.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {temporalLabel} from './task-intents.ts';
type Scope='day'|'undated'|'all';
type Page=Extract<Awaited<ReturnType<V3Application['planningAgenda']>>,{status:'ok'}>;
export function PlanningAgenda({app,day,zone,listId,lists,version,busy,run,onOpen,calendar=false,placement}:{app:V3Application;day:string;zone:string;listId:EntityId|null;lists:ListRow[];version:Cursor;busy:boolean;run:Run;onOpen:(id:EntityId)=>void;calendar?:boolean;placement?:AgendaPlacement}){
 const [scope,setScope]=useState<Scope>(calendar?'day':'all'),[text,setText]=useState(''),[time,setTime]=useState(''),[retry,setRetry]=useState(0);
 const [pages,setPages]=useState<(TaskPageToken|null)[]>([null]);
 const [result,setResult]=useState<{app:V3Application;key:string;queryKey:string;data:Page}|null>(null),[failure,setFailure]=useState<{app:V3Application;key:string;text:string}|null>(null);
 useEffect(()=>setPages([null]),[day,zone,listId,version]);
 const token=pages.at(-1)??null;
 const query={kind:'browse' as const,view:scope==='undated'?'someday' as const:'all' as const,day,timeZone:zone,text,priority:null,listId,tagId:null};
 const anchor=token?.viewVersion===version&&canonical(token.query)===canonical(query)?token:null;
 const queryKey=canonical([query,scope]);
 const key=JSON.stringify([queryKey,anchor,version,retry]);
 useEffect(()=>{let active=true;setFailure(null);
  const timer=setTimeout(()=>{app.planningAgenda(query,scope,anchor).then(data=>{if(!active)return;if(data.status==='restart'||data.viewVersion!==version){if(anchor){setPages([null]);setRetry(n=>n+1)}else setFailure({app,key,text:'任务列表版本已变化，请重新读取'})}else setResult({app,key,queryKey,data})}).catch(e=>{if(active)setFailure({app,key,text:String(e)})})},text?180:0);
  return()=>{active=false;clearTimeout(timer)};
 },[app,key]);
 const data=result?.app===app&&result.queryKey===queryKey?result.data:null,current=result?.app===app&&result.key===key&&data?.viewVersion===version?data:null;
 const error=failure?.app===app&&failure.key===key?failure.text:'';
 const locked=busy||!current||!!error;
 const root=useRef<HTMLElement|null>(null),live=useRef({current,locked,zone,placement});
 live.current={current,locked,zone,placement};
 useEffect(()=>{placement?.clear();return()=>placement?.clear()},[key,placement]);
 useEffect(()=>{
  const el=root.current;if(!calendar||!el||!placement)return;
  const drag=createCalendarAgendaDrag(el,{itemSelector:'.v3-agenda-drag:not(:disabled)',minDistance:6,longPressDelay:300,eventData:(element:HTMLElement)=>{
   const state=live.current,row=state.current?.rows.find(r=>r.id===element.dataset.agendaId);
   if(!state.locked&&row&&state.current)placement.begin(row,state.current.viewVersion,state.zone);
   else placement.clear();
   return {create:false};
  }});
  const appRoot=el.closest('.app');
  let frame=0,owner:number|null=null;
  const reset=()=>{cancelAnimationFrame(frame);frame=0;owner=null;appRoot?.removeAttribute('data-calendar-gesture')};
  const start=(e:PointerEvent)=>{if(!e.isPrimary||e.button!==0||!(e.target instanceof Element)||!e.target.closest('.v3-agenda-drag:not(:disabled)'))return;reset();placement.clear();owner=e.pointerId;appRoot?.setAttribute('data-calendar-gesture','true')};
  const end=(e:PointerEvent)=>{if(e.pointerId!==owner)return;placement.expire();cancelAnimationFrame(frame);frame=requestAnimationFrame(reset)};
  const cancel=()=>{placement.clear();reset()};
  const visibility=()=>{if(document.hidden)cancel()};
  el.addEventListener('pointerdown',start,true);window.addEventListener('pointerup',end);window.addEventListener('pointercancel',cancel);window.addEventListener('touchcancel',cancel);window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',visibility);
  return()=>{cancel();drag.destroy();el.removeEventListener('pointerdown',start,true);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',cancel);window.removeEventListener('touchcancel',cancel);window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',visibility)};
 },[calendar,placement]);
 const options=calendar?[{value:'day',label:'选定日期'},{value:'undated',label:'待安排'}]:[{value:'all',label:'全部待安排'},{value:'day',label:'选定日期'},{value:'undated',label:'未定日期'}];
 const rows=(data?.rows??[]).filter(r=>calendar||scope!=='day'||r.start?.kind==='date');
 const changeScope=(value:string)=>{
  if(value==='day'||value==='undated'||value==='all'){placement?.clear();setScope(value);setPages([null])}
 };
 const changeText=(value:string)=>{placement?.clear();setText(value);setPages([null])};
 const canArrange=!calendar||scope==='undated';
 const emptyAction=()=>{
  if(text)changeText('');
  else changeScope(scope==='day'?'undated':'day');
  root.current?.querySelector<HTMLInputElement>('input[aria-label="日历任务搜索"],input[aria-label="待安排任务搜索"]')?.focus();
 };
 const body=<>
  <CalendarAgendaHeader title={calendar?'任务安排':'待安排任务'} date={day} count={data?(current?'本批 ':'上次本批 ')+rows.length+' 项':'待读取'}/>
  <Segment continuous className="workspace-segment segmented" label={calendar?'日历任务范围':'待安排任务范围'} options={options} value={scope} onValueChange={changeScope}/>
  <Search aria-label={calendar?'日历任务搜索':'待安排任务搜索'} placeholder="搜索任务…" value={text} maxLength={200} onValueChange={changeText}/>
  {canArrange&&<div className="agenda-time"><label>安排时间<Time label="待安排任务时间" value={time} disabled={locked} onChange={setTime}/></label><small>{time?'安排到 '+day+' '+time+'，保留截止时间。':'仅安排日期，保留截止时间。'}</small></div>}
  {error?<p role="alert">{error} <button type="button" className="text-link" onClick={()=>{setPages([null]);setRetry(n=>n+1)}}>重新读取</button></p>:!current?<small role="status">正在读取任务…</small>:null}
  {rows.map(t=>{
   const schedulable=canArrange&&(!t.start||t.start.kind==='date');
   const restriction=t.occurrence?'重复实例':t.plan?.locked?'已锁定':'';
   const scheduled=!time&&t.start?.kind==='date'&&t.start.date===day;
   const actionText=restriction||(scheduled?'已安排':'安排');
   return <CalendarAgendaRow key={t.id} title={t.title} priority={t.priority} detail={(t.start?temporalLabel(t.start):'未安排')+' · '+(lists.find(l=>l.id===t.listId)?.name??'所属清单')} disabled={locked} onOpen={()=>onOpen(t.id)} drag={placement&&schedulable&&!restriction&&<button type="button" className="agenda-drag v3-agenda-drag" data-agenda-id={t.id} aria-label={'拖动安排 '+t.title} title={calendar?'拖入日历安排':'拖入时间轴安排'} disabled={locked} draggable={!calendar&&!locked} onDragStart={e=>{if(calendar||locked||!current){e.preventDefault();return}placement.begin(t,current.viewVersion,zone);writeAgendaDragData(e.dataTransfer,AGENDA_DRAG_TYPE,t.id)}} onDragEnd={()=>placement.clear()}><GripVertical size={16}/></button>} action={schedulable&&<button type="button" className="text-link" aria-label={actionText+' '+t.title} disabled={locked||!!restriction||scheduled} onClick={()=>{if(!current||locked)return;void run(async()=>{const command=agendaScheduleCommand(t,day,time,zone);if(command)await app.executeFromView(command,current.viewVersion)})}}>{actionText}</button>}/>;
  })}
  {current&&!error&&!rows.length&&(
   current.next||anchor
    ?<p className="muted small" role="status">{current.next?'本批暂无匹配任务，可继续下一批。':'本批暂无匹配任务。'}</p>
    :<div className="v3-agenda-empty">
      <span role="status">{text?'没有找到匹配的任务':scope==='day'?(calendar?'这一天没有任务':'这一天没有待安排的任务'):scope==='undated'?'没有未定日期的任务':'暂无待安排任务'}</span>
      {(text||scope!=='all')&&<button type="button" className="text-link" onClick={emptyAction}>{text?'清空搜索':scope==='day'?'查看未定日期任务':'查看选定日期'}</button>}
     </div>
  )}
  {(anchor||current?.next)&&<div className="v3-agenda-pages"><button type="button" className="secondary compact" disabled={locked||!anchor} onClick={()=>setPages(p=>p.slice(0,-1))}>上一批</button><button type="button" className="secondary compact" disabled={locked||!current?.next} onClick={()=>{if(current?.next)setPages(p=>[...p,current.next!])}}>下一批</button></div>}
  {current?.next&&<small className="muted">尚有未检查任务。</small>}
 </>;
 return calendar?<aside ref={el=>{root.current=el}} className="calendar-agenda" aria-label="日历任务栏">{body}</aside>:<div ref={el=>{root.current=el}} className="v3-agenda-content" aria-label="待安排任务栏">{body}</div>;
}
