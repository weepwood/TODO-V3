import FullCalendar from '@fullcalendar/react';
import classicThemePlugin from '@fullcalendar/react/themes/classic';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/classic/theme.css';
import '@fullcalendar/react/themes/classic/palette.css';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import zhLocale from '@fullcalendar/react/locales/zh-cn';
import {calendarLayerKind} from '../core/calendar-layers.js';
import {dayKey} from '../core/domain.js';
import '../calendar-productivity.css';

// V7 renders both the more popover and the free drag clone outside the
// calendar. Put the hooks on the elements themselves, including timed rows.
const calendarHooks={
 eventInnerClass:'v3-calendar-event-body',
 eventTimeClass:'v3-calendar-time',eventTitleClass:'v3-calendar-title',
 listItemEventBeforeClass:'v3-calendar-dot',
 columnEventAfterClass:info=>info.isEndResizable?(info.isSelected?'v3-calendar-resize v3-calendar-resize-touch':'v3-calendar-resize'):'',
 dayLaneClass:'v3-calendar-lane',dayCellTopInnerClass:'v3-calendar-number',
 allDayHeaderInnerClass:'v3-calendar-all-day',allDayDividerClass:'v3-calendar-divider',
 slotHeaderInnerClass:'v3-calendar-hour',slotLaneClass:info=>info.isMinor?'v3-calendar-minor':'v3-calendar-major',
 moreLinkClass:'v3-calendar-more',moreLinkInnerClass:'v3-calendar-more-label',
 popoverCloseClass:'v3-calendar-close',highlightClass:'v3-calendar-drop'
};

export function CalendarGrid({calendarRef,initialView,initialDate,planningDate,events,display,headerToolbar={start:'prev,next',center:'title',end:'dayGridMonth,timeGridWeek,timeGridDay'},droppable=false,drop,datesSet,dateClick,eventClick,editable=false,eventDrop,eventResize,eventDidMount,rounded=false}){
 // Month columns label a weekday. Only dated headers identify the selected day.
 const dayHeaderClass=info=>{
  const dated=info.view.type!=='dayGridMonth'||info.inPopover;
  return [rounded?'v3-calendar-header':'',dated&&dayKey(info.date)===planningDate?'todo-selected-day':''].filter(Boolean).join(' ');
 };
 const eventClass=info=>[
  'workspace-event','workspace-event-'+calendarLayerKind(info.event),
  info.event.extendedProps.conflict&&'workspace-event-conflict',
  rounded&&'v3-calendar-event',rounded&&info.isMirror&&'v3-calendar-mirror'
 ].filter(Boolean).join(' ');
 return <FullCalendar ref={calendarRef} plugins={[classicThemePlugin,dayGridPlugin,timeGridPlugin,interactionPlugin]} locale={zhLocale}
  initialView={initialView} buttons={{dayGridMonth:{text:"月"},timeGridWeek:{text:"周"},timeGridDay:{text:"日"}}}
  initialDate={initialDate} headerToolbar={headerToolbar} events={events} eventClass={eventClass}
  eventContent={info=>info.event.allDay?<span className="calendar-all-day-title" title={info.event.title}>{info.event.title}</span>:true}
  droppable={droppable} drop={drop} datesSet={datesSet} editable={editable} eventDurationEditable={true} height="auto"
  dayMaxEvents={display.dayMaxEvents} {...(rounded&&calendarHooks)}
  {...(rounded&&globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches&&{dragRevertDuration:0})}
  popoverClass={'calendar-event-popover calendar-popover-'+display.density+' calendar-popover-title-'+display.titleMode+(rounded?' v3-calendar-popover':'')}
  dayCellClass={info=>[rounded?"v3-calendar-day":"",dayKey(info.date)===planningDate?"todo-selected-day":""].filter(Boolean).join(" ")}
  dayHeaderClass={dayHeaderClass} nowIndicator dateClick={dateClick} eventClick={eventClick}
  eventDrop={eventDrop} eventResize={eventResize} eventDidMount={eventDidMount}/>
}
