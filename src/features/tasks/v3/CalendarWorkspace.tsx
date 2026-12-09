import {useAgendaPlacement} from './useAgendaPlacement.ts';
import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import CalendarView from '../../../calendar.jsx';
import {PlanningAgenda} from './PlanningAgenda.tsx';
import type {ComponentType} from 'react';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {CalendarGrid} from '../../../components/CalendarGrid.jsx';
import {CalendarDisplaySettings,CalendarLayerLegend,CalendarLayerOptions} from '../../../components/CalendarDisplaySettings.jsx';
import {readCalendarDisplay,normalizeCalendarDisplay,applyCalendarDisplay,CALENDAR_DISPLAY_KEY,calendarLegendItems,CALENDAR_LAYER_COLORS} from '../../../core/calendar-display.js';
import {readCalendarLayers,saveCalendarLayers} from '../../../core/calendar-layer-preferences.js';
import {calendarFacts,calendarGestureCommand} from '../../../core/v3/calendar-view.ts';
import type {CalendarFact,CalendarGesture} from '../../../core/v3/calendar-view.ts';
import type {CalendarRow,TaskRow,EntityId,Cursor,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import type {UiPreferences} from './ui-preferences.ts';
type GridEvent={id:string;start:Date|null;end:Date|null;allDay:boolean;extendedProps:CalendarFact['extendedProps']};
type Change={event:GridEvent;oldEvent:GridEvent;jsEvent?:{type:string};revert:()=>void};
type CalendarApi={getDate:()=>Date;gotoDate:(date:string)=>void};
const OriginalCalendar=CalendarView as unknown as ComponentType<{source:Record<string,unknown>}>;
const OriginalGrid=CalendarGrid as unknown as ComponentType<Record<string,unknown>>;
const Settings=CalendarDisplaySettings as unknown as ComponentType<Record<string,unknown>>;
const LayerOptions=CalendarLayerOptions as unknown as ComponentType<Record<string,unknown>>;
const Legend=CalendarLayerLegend as unknown as ComponentType<Record<string,unknown>>;
const day=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function CalendarWorkspace({app,mode,anchor,zone,version,rows,events,busy,partial,run,onOpen,onEvent,onDay,preferences,lists,listId}:{app:V3Application;mode:'month'|'week';anchor:string;zone:string;version:Cursor;rows:TaskRow[];events:CalendarRow[];busy:boolean;partial:boolean;run:Run;onOpen:(id:EntityId)=>void;onEvent:(row:CalendarRow)=>void;onDay:(d:string)=>void;preferences:UiPreferences;lists:ListRow[];listId:EntityId|null}){
 const compact=useCompactLayout();
 const ref=useRef<{getApi:()=>CalendarApi}|null>(null);
 const [layersOpen,setLayersOpen]=useState(false),[agendaOpen,setAgendaOpen]=useState(false);
 const [display,setDisplay]=useState(()=>readCalendarDisplay(preferences));
 const [layers,setLayers]=useState(()=>readCalendarLayers(preferences)),[layerError,setLayerError]=useState('');
 const placement=useAgendaPlacement({app,version,zone,busy:busy||!agendaOpen,run});
 const available=[['task','任务安排'],['period','任务周期'],['deadline','截止日期'],['external','日历事件']];
 const changeLayer=(key:string,value:boolean)=>{const next=saveCalendarLayers(preferences,layers,key,value);if(next){setLayers(next);setLayerError('')}else setLayerError('图层设置保存失败，原配置未改变')};
 const facts=useMemo(()=>calendarFacts(rows,events,version,zone),[rows,events,version,zone]);
 const presented=useMemo(()=>facts.filter(f=>f.extendedProps.task?layers.task:f.extendedProps.periodFor?layers.period:f.extendedProps.deadlineFor?layers.deadline:layers.external).map(f=>applyCalendarDisplay({...f,color:CALENDAR_LAYER_COLORS[f.extendedProps.task?'task':f.extendedProps.periodFor?'period':f.extendedProps.deadlineFor?'deadline':'external'],contrastColor:'var(--text)',editable:!busy&&f.editable,startEditable:!busy&&f.startEditable,durationEditable:!busy&&f.durationEditable},display)),[facts,layers,busy,display]);
 useLayoutEffect(()=>{const api=ref.current?.getApi();if(api&&day(api.getDate())!==anchor)api.gotoDate(anchor)},[anchor]);
 const change=(operation:'move'|'resize')=>(info:Change)=>{
  const expected=info.oldEvent.extendedProps.gesture as CalendarGesture|undefined,start=info.event.start,end=info.event.end,allDay=info.event.allDay;
  info.revert();if(busy||info.jsEvent?.type==='touchcancel')return;
  if(!expected||!start)return;
  const row=rows.find(r=>r.id===expected.row.id);if(!row)return;
  const target={date:day(start),time:allDay?'':start.toTimeString().slice(0,5),minutes:end&&!allDay?Math.round((end.getTime()-start.getTime())/60000):null,allDay};
  void run(async()=>{const c=calendarGestureCommand(row,expected,version,zone,operation,target);if(c)await app.executeFromView(c,version)});
 };
 const main=<>
  <div className="calendar-productivity-controls"><button type="button" className="secondary compact" aria-pressed={agendaOpen} onClick={()=>setAgendaOpen(v=>!v)}>{agendaOpen?"隐藏任务栏":"显示任务栏"}</button><button type="button" className="secondary compact" aria-expanded={layersOpen} onClick={()=>setLayersOpen(v=>!v)}>日历图层</button>{layersOpen&&<LayerOptions className="v3-calendar-layer-options" available={available} layers={layers} onChange={changeLayer}/>}<Settings value={display} available={available} compact={compact} onSave={(value:unknown)=>{const next=normalizeCalendarDisplay(value);try{preferences.setItem(CALENDAR_DISPLAY_KEY,JSON.stringify(next))}catch{return false}setDisplay(next);return true}}/></div>
  {layerError&&<p role="alert" className="task-warning">{layerError}</p>}
  {display.legend&&<Legend items={calendarLegendItems(available,layers,{},display).map((item:{key:string;label:string;color:string;followsList:boolean})=>({...item,followsList:false}))}/>}
  {partial&&<p role="status" className="muted">当前批次 · 日期网格可能还有未加载的任务或事件。</p>}
  <div className="v3-calendar-surface" data-calendar-view={mode}><OriginalGrid rounded calendarRef={ref} initialView={mode==='month'?'dayGridMonth':'timeGridWeek'} initialDate={anchor} planningDate={anchor} events={presented} display={display} headerToolbar={false} droppable={agendaOpen&&!busy} drop={(info:{draggedEl:HTMLElement;date:Date;allDay:boolean;jsEvent?:{type:string}})=>{if(busy||info.jsEvent?.type==='touchcancel'||!info.draggedEl.matches('.v3-agenda-drag')){placement.clear();return}placement.drop(info.draggedEl.dataset.agendaId??'',day(info.date),info.allDay?'':info.date.toTimeString().slice(0,5))}} editable={!busy} eventDrop={change('move')} eventResize={change('resize')} dateClick={(info:{dateStr:string})=>onDay(info.dateStr.slice(0,10))} eventClick={(info:{event:GridEvent})=>{if(busy)return;const p=info.event.extendedProps;if(p.ownerId||p.deadlineFor)onOpen((p.ownerId??p.deadlineFor)!);else if(p.eventId){const row=events.find(r=>r.id===p.eventId);if(row)onEvent(row)}}} eventDidMount={(info:{el:HTMLElement;event:GridEvent})=>{info.el.dataset.planningEvent=info.event.id}}/></div>
 </>;
 return <OriginalCalendar source={{display,main,agenda:agendaOpen?<PlanningAgenda app={app} day={anchor} zone={zone} listId={listId} lists={lists} version={version} busy={busy} run={run} onOpen={onOpen} calendar placement={placement}/>:null}}/>;
}
