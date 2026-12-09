import React from 'react';
import '../../calendar-productivity.css';
export function CalendarFrame({main,agenda,display}){
 return <div className={'calendar-workspace '+(agenda?'with-agenda':'')}><div className="calendar-main" data-calendar-density={display.density} data-calendar-title={display.titleMode} data-calendar-max-events={display.dayMaxEvents}>{main}</div>{agenda}</div>;
}
export function CalendarSurface({children}){return <div className="calendar-wrap">{children}</div>}
export function CalendarPage({source}){
 return <CalendarSurface>{source.toolbar}<CalendarFrame main={source.main} agenda={source.agenda} display={source.display}/>{source.dialogs}</CalendarSurface>;
}
