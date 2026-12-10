import {planningDays,dayProjector} from '../../../core/v3/planning.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import {useAgendaPlacement} from './useAgendaPlacement.ts';
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {CalendarYear} from '../../../components/CalendarYear.jsx';
import {CalendarPage} from '../../workspaces/CalendarSurface.jsx';
import {PlanningAgenda} from './PlanningAgenda.tsx';
import type {ComponentType} from 'react';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {CalendarGrid} from '../../../components/CalendarGrid.jsx';
import {CalendarDisplaySettings,CalendarLayerLegend,CalendarLayerOptions} from '../../../components/CalendarDisplaySettings.jsx';
import {readCalendarDisplay,normalizeCalendarDisplay,applyCalendarDisplay,CALENDAR_DISPLAY_KEY,calendarLegendItems,CALENDAR_LAYER_COLORS} from '../../../core/calendar-display.js';
import {readCalendarLayers,saveCalendarLayers} from '../../../core/calendar-layer-preferences.js';
import {calendarFacts,calendarGestureCommand,calendarFactLayer,extraCalendarLayers} from '../../../core/v3/calendar-view.ts';
import type {CalendarFact,CalendarGesture,CalendarLayer,ExtraCalendarLayer} from '../../../core/v3/calendar-view.ts';
import type {CalendarRow,TaskRow,EntityId,Cursor,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import type {UiPreferences} from './ui-preferences.ts';
type GridEvent={id:string;start:Date|null;end:Date|null;allDay:boolean;extendedProps:CalendarFact['extendedProps']};
type Change={event:GridEvent;oldEvent:GridEvent;jsEvent?:{type:string};revert:()=>void};
type CalendarApi={getDate:()=>Date;gotoDate:(date:string)=>void};
const OriginalCalendar=CalendarPage as unknown as ComponentType<{source:Record<string,unknown>}>;
const OriginalYear=CalendarYear as unknown as ComponentType<Record<string,unknown>>;
type Supplement=Extract<Awaited<ReturnType<V3Application['calendarSupplement']>>,{status:'ok'}>;
type YearModel=Extract<Awaited<ReturnType<V3Application['calendarYear']>>,{status:'ok'}>;
const OriginalGrid=CalendarGrid as unknown as ComponentType<Record<string,unknown>>;
const Settings=CalendarDisplaySettings as unknown as ComponentType<Record<string,unknown>>;
const LayerOptions=CalendarLayerOptions as unknown as ComponentType<Record<string,unknown>>;
const Legend=CalendarLayerLegend as unknown as ComponentType<Record<string,unknown>>;
const day=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function CalendarWorkspace({app,mode,anchor,zone,version,rows,events,busy,partial,run,onOpen,onEvent,onDay,preferences,lists,listId}:{app:V3Application;mode:'month'|'week';anchor:string;zone:string;version:Cursor;rows:TaskRow[];events:CalendarRow[];busy:boolean;partial:boolean;run:Run;onOpen:(id:EntityId)=>void;onEvent:(row:CalendarRow)=>void;onDay:(d:string)=>void;preferences:UiPreferences;lists:ListRow[];listId:EntityId|null}){
 const compact=useCompactLayout();
 const ref=useRef<{getApi:()=>CalendarApi}|null>(null);
 const [layersOpen,setLayersOpen]=useState(false),[agendaOpen,setAgendaOpen]=useState(false),[yearView,setYearView]=useState(false),[year,setYear]=useState(()=>Math.min(9997,Number(anchor.slice(0,4))));
 const [dayListOpen,setDayListOpen]=useState(false),dayListId=useId();
 const [display,setDisplay]=useState(()=>readCalendarDisplay(preferences));
 const [layers,setLayers]=useState(()=>readCalendarLayers(preferences)),[layerError,setLayerError]=useState('');
 const placement=useAgendaPlacement({app,version,zone,busy:busy||!agendaOpen||yearView,run});
 const available:[CalendarLayer,string][]=[['task','任务安排'],['period','任务周期'],['deadline','截止日期'],['external','日历事件'],['completed','完成记录'],['habit','习惯达标'],['focus','专注记录'],['forecast','重复预测']];
 const enabled=available.filter(([k])=>layers[k]).map(([k])=>k);
 const extra=enabled.filter((k):k is ExtraCalendarLayer=>extraCalendarLayers.includes(k as ExtraCalendarLayer));
 const today=dayProjector(zone)({kind:'instant',timestamp:new Date().toISOString()})!;
 const days=planningDays({mode,day:anchor,timeZone:zone,listId});
 const supplementQuery={from:days[0],to:days.at(-1)!,today,zone,listId,layers:extra};
 const yearQuery={year,today,zone,listId,layers:enabled};
 const [retry,setRetry]=useState(0),[supplement,setSupplement]=useState<{app:V3Application;key:string;data:Supplement}|null>(null),[annual,setAnnual]=useState<{app:V3Application;key:string;data:YearModel}|null>(null),[readError,setReadError]=useState<{app:V3Application;key:string;text:string}|null>(null);
 const key=canonical([version,yearView,yearView?yearQuery:supplementQuery,retry]);
 useEffect(()=>{
  if(busy||!yearView&&!extra.length)return;
  const controller=new AbortController();setReadError(null);
  if(yearView)app.calendarYear(yearQuery,version,controller.signal).then(data=>{if(controller.signal.aborted)return;if(data.status==='ok')setAnnual({app,key,data});else setReadError({app,key,text:'日历数据版本已变化，请重新读取'})}).catch(e=>{if(!controller.signal.aborted)setReadError({app,key,text:String(e)})});
  else app.calendarSupplement(supplementQuery,version,controller.signal).then(data=>{if(controller.signal.aborted)return;if(data.status==='ok')setSupplement({app,key,data});else setReadError({app,key,text:'日历数据版本已变化，请重新读取'})}).catch(e=>{if(!controller.signal.aborted)setReadError({app,key,text:String(e)})});
  return()=>controller.abort();
 },[app,key,busy]);
 const currentExtra=!yearView&&extra.length&&supplement?.app===app&&supplement.key===key?supplement.data:null;
 const currentYear=yearView&&annual?.app===app&&annual.key===key?annual.data:null;
 const error=readError?.app===app&&readError.key===key?readError.text:null;
 const incomplete=yearView?currentYear?.incomplete:currentExtra?.incomplete;

 const changeLayer=(key:string,value:boolean)=>{const next=saveCalendarLayers(preferences,layers,key,value);if(next){setLayers(next);setLayerError('')}else setLayerError('图层设置保存失败，原配置未改变')};
 const facts=useMemo(()=>calendarFacts(rows,events,version,zone),[rows,events,version,zone]);
 const presented=useMemo(()=>[...facts,...(currentExtra?.facts??[])].filter(f=>layers[calendarFactLayer(f)]).map(f=>applyCalendarDisplay({...f,color:CALENDAR_LAYER_COLORS[calendarFactLayer(f)],contrastColor:'var(--text)',editable:!busy&&f.editable,startEditable:!busy&&f.startEditable,durationEditable:!busy&&f.durationEditable},display)),[facts,currentExtra,layers,busy,display]);
 // Match FullCalendar's local display dates and exclusive ends; do not fetch
 // or imply completeness beyond the currently presented layers and batch.
 const dayFacts=useMemo(()=>presented.filter(f=>{
  const first=f.allDay?f.start.slice(0,10):day(new Date(f.start));
  const last=f.end?(f.allDay?anchor<f.end.slice(0,10):anchor<=day(new Date(Date.parse(f.end)-1))):anchor===first;
  return first<=anchor&&last;
 }).sort((a,b)=>Number(b.allDay)-Number(a.allDay)||a.start.localeCompare(b.start)||a.title.localeCompare(b.title)||a.id.localeCompare(b.id)),[presented,anchor]);
 const openFact=(p:CalendarFact['extendedProps'])=>{
  if(busy)return;
  if(p.ownerId||p.deadlineFor)onOpen((p.ownerId??p.deadlineFor)!);
  else if(p.eventId){const row=events.find(r=>r.id===p.eventId);if(row)onEvent(row)}
 };
 const factTime=(f:CalendarFact)=>f.allDay?'全天':new Date(f.start).toTimeString().slice(0,5)+(f.end?'–'+new Date(f.end).toTimeString().slice(0,5):'');
 useLayoutEffect(()=>{const api=ref.current?.getApi();if(!yearView&&api&&day(api.getDate())!==anchor)api.gotoDate(anchor)},[anchor,yearView]);
 const change=(operation:'move'|'resize')=>(info:Change)=>{
  const expected=info.oldEvent.extendedProps.gesture as CalendarGesture|undefined,start=info.event.start,end=info.event.end,allDay=info.event.allDay;
  info.revert();if(busy||info.jsEvent?.type==='touchcancel')return;
  if(!expected||!start)return;
  const row=rows.find(r=>r.id===expected.row.id);if(!row)return;
  const target={date:day(start),time:allDay?'':start.toTimeString().slice(0,5),minutes:end&&!allDay?Math.round((end.getTime()-start.getTime())/60000):null,allDay};
  void run(async()=>{const c=calendarGestureCommand(row,expected,version,zone,operation,target);if(c)await app.executeFromView(c,version)});
 };
 const main=<>
  <div className="calendar-productivity-controls"><button type="button" className="secondary compact" aria-pressed={yearView} disabled={busy} onClick={()=>{placement.clear();if(!yearView)setYear(Math.min(9997,Number(anchor.slice(0,4))));setYearView(v=>!v)}}>{yearView?"返回"+(mode==='month'?"月历":"周历"):"年度日历"}</button><button type="button" className="secondary compact" aria-pressed={agendaOpen} disabled={yearView} onClick={()=>setAgendaOpen(v=>!v)}>{agendaOpen?"隐藏任务栏":"显示任务栏"}</button><button type="button" className="secondary compact" aria-expanded={layersOpen} onClick={()=>setLayersOpen(v=>!v)}>日历图层</button>{layersOpen&&<LayerOptions className="v3-calendar-layer-options" available={available} layers={layers} onChange={changeLayer}/>}<Settings value={display} available={available} compact={compact} onSave={(value:unknown)=>{const next=normalizeCalendarDisplay(value);try{preferences.setItem(CALENDAR_DISPLAY_KEY,JSON.stringify(next))}catch{return false}setDisplay(next);return true}}/></div>
  {!yearView&&<div className="v3-calendar-day-picker"><button type="button" className="secondary" aria-expanded={dayListOpen} aria-controls={dayListOpen?dayListId:undefined} onClick={()=>setDayListOpen(v=>!v)}>{dayListOpen?'收起当日日程':'查看当日日程'} · {anchor.slice(5)}</button>
   {dayListOpen&&<section id={dayListId} aria-label="当日日程" className="v3-calendar-day-list">
    <p className="muted small">{anchor} · 当前图层与批次 · {dayFacts.length} 项{partial||!!incomplete?.length||!!error||extra.length>0&&!currentExtra?'（可能不完整）':''}</p>
    {dayFacts.length?<ul>{dayFacts.map(f=>{const p=f.extendedProps,actionable=!!(p.ownerId||p.deadlineFor||p.eventId);return <li key={f.id}>{actionable?<button type="button" className="v3-calendar-day-entry" data-day-event={f.id} disabled={busy} onClick={()=>openFact(p)}><small>{factTime(f)}</small><span>{f.title}</span></button>:<div className="v3-calendar-day-entry"><small>{factTime(f)}</small><span>{f.title}</span></div>}</li>})}</ul>:<p className="muted small">当前已读取的日程为空</p>}
   </section>}
  </div>}
  {layerError&&<p role="alert" className="task-warning">{layerError}</p>}
  {display.legend&&<Legend items={calendarLegendItems(available,layers,{},display).map((item:{key:string;label:string;color:string;followsList:boolean})=>({...item,followsList:false}))}/>}
  {!yearView&&partial&&<p role="status" className="muted">当前批次 · 日期网格可能还有未加载的任务或事件。</p>}
  {error?<p role="alert" className="task-warning">{error} <button type="button" className="text-link" onClick={()=>setRetry(n=>n+1)}>重新读取</button></p>:!busy&&(yearView?!currentYear:extra.length>0&&!currentExtra)&&<p role="status" className="muted">正在读取{yearView?'年度统计':'补充图层'}…</p>}
  {!!currentYear?.unknownMonths.length&&<p role="status" className="muted">{currentYear.unknownMonths.length} 个月统计未完整，斜纹日期不表示无日程；可返回月历查看具体记录。</p>}
  {!!incomplete?.length&&<p role="status" className="muted">读取预算或索引尚未满足：{available.filter(([k])=>incomplete.includes(k as ExtraCalendarLayer)).map(([,label])=>label).join('、')}。统计不完整。</p>}
  {layers.forecast&&<p className="muted small">重复预测仅依据当前规则与本机可见实例，不代表已生成任务，不可拖动；完成后重复不预测。永久删除后已丢失实例关联的日期可能再次成为预测。</p>}
  {yearView?<OriginalYear year={year} dayCounts={currentYear?.counts??{}} unknownMonths={currentYear?.unknownMonths??[]} loading={!currentYear} today={today} selected={anchor} selectionHint="点击日期返回当前日历。" onYear={(v:number)=>{if(v>=1900&&v<=9997)setYear(v)}} onSelect={(d:string)=>{if(!busy){setYearView(false);onDay(d)}}}/>:<div className="v3-calendar-surface"  data-calendar-view={mode}><OriginalGrid rounded calendarRef={ref} initialView={mode==='month'?'dayGridMonth':'timeGridWeek'} initialDate={anchor} planningDate={anchor} events={presented} display={display} headerToolbar={false} droppable={agendaOpen&&!busy} drop={(info:{draggedEl:HTMLElement;date:Date;allDay:boolean;jsEvent?:{type:string}})=>{if(busy||info.jsEvent?.type==='touchcancel'||!info.draggedEl.matches('.v3-agenda-drag')){placement.clear();return}placement.drop(info.draggedEl.dataset.agendaId??'',day(info.date),info.allDay?'':info.date.toTimeString().slice(0,5))}} editable={!busy} eventDrop={change('move')} eventResize={change('resize')} dateClick={(info:{dateStr:string})=>onDay(info.dateStr.slice(0,10))} eventClick={(info:{event:GridEvent})=>openFact(info.event.extendedProps)} eventDidMount={(info:{el:HTMLElement;event:GridEvent})=>{info.el.dataset.planningEvent=info.event.id}}/></div>}
 </>;
 return <OriginalCalendar source={{display,main,agenda:agendaOpen&&!yearView?<PlanningAgenda app={app} day={anchor} zone={zone} listId={listId} lists={lists} version={version} busy={busy} run={run} onOpen={onOpen} calendar placement={placement}/>:null}}/>;
}
