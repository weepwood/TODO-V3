import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {ComponentType} from 'react';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {CalendarGrid} from '../../../components/CalendarGrid.jsx';
import {CalendarDisplaySettings,CalendarLayerLegend} from '../../../components/CalendarDisplaySettings.jsx';
import {readCalendarDisplay,normalizeCalendarDisplay,applyCalendarDisplay,CALENDAR_DISPLAY_KEY,calendarLegendItems,CALENDAR_LAYER_COLORS} from '../../../core/calendar-display.js';
import {calendarFacts,calendarGestureCommand} from '../../../core/v3/calendar-view.ts';
import type {CalendarFact,CalendarGesture} from '../../../core/v3/calendar-view.ts';
import type {CalendarRow,TaskRow,EntityId,Cursor} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import type {UiPreferences} from './ui-preferences.ts';
type GridEvent={id:string;start:Date|null;end:Date|null;allDay:boolean;extendedProps:CalendarFact['extendedProps']};
type Change={event:GridEvent;oldEvent:GridEvent;jsEvent?:{type:string};revert:()=>void};
type CalendarApi={getDate:()=>Date;gotoDate:(date:string)=>void};
const OriginalGrid=CalendarGrid as unknown as ComponentType<Record<string,unknown>>;
const Settings=CalendarDisplaySettings as unknown as ComponentType<Record<string,unknown>>;
const Legend=CalendarLayerLegend as unknown as ComponentType<Record<string,unknown>>;
const day=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function CalendarWorkspace({app,mode,anchor,zone,version,rows,events,busy,partial,run,onOpen,onEvent,onDay,preferences}:{app:V3Application;mode:'month'|'week';anchor:string;zone:string;version:Cursor;rows:TaskRow[];events:CalendarRow[];busy:boolean;partial:boolean;run:Run;onOpen:(id:EntityId)=>void;onEvent:(row:CalendarRow)=>void;onDay:(d:string)=>void;preferences:UiPreferences}){
 const compact=useCompactLayout();
 const ref=useRef<{getApi:()=>CalendarApi}|null>(null);
 const [layersOpen,setLayersOpen]=useState(false);
 const [display,setDisplay]=useState(()=>readCalendarDisplay(preferences));
 const [showPeriod,setPeriod]=useState(true),[showDeadline,setDeadline]=useState(true),[showTask,setTask]=useState(true),[showEvents,setEvents]=useState(true);
 const layers={task:showTask,period:showPeriod,deadline:showDeadline,external:showEvents},available=[['task','任务安排'],['period','任务周期'],['deadline','截止日期'],['external','日历事件']];
 const facts=useMemo(()=>calendarFacts(rows,events,version,zone),[rows,events,version,zone]);
 const presented=useMemo(()=>facts.filter(f=>f.extendedProps.task?showTask:f.extendedProps.periodFor?showPeriod:f.extendedProps.deadlineFor?showDeadline:showEvents).map(f=>applyCalendarDisplay({...f,color:CALENDAR_LAYER_COLORS[f.extendedProps.task?'task':f.extendedProps.periodFor?'period':f.extendedProps.deadlineFor?'deadline':'external'],contrastColor:'var(--text)',editable:!busy&&f.editable,startEditable:!busy&&f.startEditable,durationEditable:!busy&&f.durationEditable},display)),[facts,showTask,showPeriod,showDeadline,showEvents,busy,display]);
 useLayoutEffect(()=>{const api=ref.current?.getApi();if(api&&day(api.getDate())!==anchor)api.gotoDate(anchor)},[anchor]);
 const change=(operation:'move'|'resize')=>(info:Change)=>{
  const expected=info.oldEvent.extendedProps.gesture as CalendarGesture|undefined,start=info.event.start,end=info.event.end,allDay=info.event.allDay;
  info.revert();if(busy||info.jsEvent?.type==='touchcancel')return;
  if(!expected||!start)return;
  const row=rows.find(r=>r.id===expected.row.id);if(!row)return;
  const target={date:day(start),time:allDay?'':start.toTimeString().slice(0,5),minutes:end&&!allDay?Math.round((end.getTime()-start.getTime())/60000):null,allDay};
  void run(async()=>{const c=calendarGestureCommand(row,expected,version,zone,operation,target);if(c)await app.executeFromView(c,version)});
 };
 return <div className="calendar-wrap"><div className="calendar-main" data-calendar-density={display.density} data-calendar-title={display.titleMode} data-calendar-max-events={display.dayMaxEvents}>
  <div className="calendar-productivity-controls"><button type="button" className="secondary compact" aria-expanded={layersOpen} onClick={()=>setLayersOpen(v=>!v)}>日历图层</button>{layersOpen&&<div className="v3-calendar-layer-options" role="group" aria-label="日历图层选项"><button type="button" className="secondary compact" aria-pressed={showTask} onClick={()=>setTask(v=>!v)}>任务安排</button><button type="button" className="secondary compact" aria-pressed={showPeriod} onClick={()=>setPeriod(v=>!v)}>任务周期</button><button type="button" className="secondary compact" aria-pressed={showDeadline} onClick={()=>setDeadline(v=>!v)}>截止日期</button><button type="button" className="secondary compact" aria-pressed={showEvents} onClick={()=>setEvents(v=>!v)}>日历事件</button></div>}<Settings value={display} available={available} compact={compact} onSave={(value:unknown)=>{const next=normalizeCalendarDisplay(value);try{preferences.setItem(CALENDAR_DISPLAY_KEY,JSON.stringify(next))}catch{return false}setDisplay(next);return true}}/></div>
  {display.legend&&<Legend items={calendarLegendItems(available,layers,{},display).map((item:{key:string;label:string;color:string;followsList:boolean})=>({...item,followsList:false}))}/>}
  {partial&&<p role="status" className="muted">当前批次 · 日期网格可能还有未加载的任务或事件。</p>}
  <div className="v3-calendar-surface" data-calendar-view={mode}><OriginalGrid rounded calendarRef={ref} initialView={mode==='month'?'dayGridMonth':'timeGridWeek'} initialDate={anchor} planningDate={anchor} events={presented} display={display} headerToolbar={false} editable={!busy} eventDrop={change('move')} eventResize={change('resize')} dateClick={(info:{dateStr:string})=>onDay(info.dateStr.slice(0,10))} eventClick={(info:{event:GridEvent})=>{if(busy)return;const p=info.event.extendedProps;if(p.ownerId||p.deadlineFor)onOpen((p.ownerId??p.deadlineFor)!);else if(p.eventId){const row=events.find(r=>r.id===p.eventId);if(row)onEvent(row)}}} eventDidMount={(info:{el:HTMLElement;event:GridEvent})=>{info.el.dataset.planningEvent=info.event.id}}/></div>
 </div></div>;
}
