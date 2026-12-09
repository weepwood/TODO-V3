import React from 'react';
export function CalendarAgendaHeader({title,date,count}){
 return <div className="calendar-agenda-head"><div><h3>{title}</h3><small>{date}</small></div><span className="muted small">{count}</span></div>;
}
/** @param {{title:string,priority:number,detail:string,disabled?:boolean,onOpen:()=>void,drag?:React.ReactNode,action?:React.ReactNode}} props */
export function CalendarAgendaRow({title,priority,detail,disabled=false,onOpen,drag=null,action=null}){
 return <div className="agenda-task">{drag}<button type="button" className="agenda-title" disabled={disabled} onClick={()=>{if(!disabled)onOpen()}}><span className={'priority-dot p'+priority}/><span>{title}<small>{detail}</small></span></button>{action}</div>;
}
