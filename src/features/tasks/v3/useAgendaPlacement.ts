import {useEffect,useMemo,useRef} from 'react';
import {agendaScheduleCommand} from '../../../core/v3/plan-blocks.ts';
import type {Cursor,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';

export const AGENDA_DRAG_TYPE='application/x-todo-v3-agenda';
export type AgendaPlacement={
 begin:(row:TaskRow,version:Cursor,zone:string)=>void;
 clear:()=>void;
 expire:()=>void;
 drop:(id:string,date:string,time:string)=>void;
};
type Gesture={app:V3Application;row:TaskRow;version:Cursor;zone:string};
export function useAgendaPlacement({app,version,zone,busy,run}:{app:V3Application;version:Cursor;zone:string;busy:boolean;run:Run}):AgendaPlacement{
 const gesture=useRef<Gesture|null>(null),latest=useRef({app,version,zone,busy,run}),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 latest.current={app,version,zone,busy,run};
 const bridge=useMemo<AgendaPlacement>(()=>{
  const clear=()=>{gesture.current=null;if(timer.current!==null){clearTimeout(timer.current);timer.current=null}};
  return {
   begin(row,version,zone){clear();const now=latest.current;if(!now.busy&&now.version===version&&now.zone===zone&&!row.occurrence&&!row.plan?.locked&&row.status==='pending'&&(!row.start||row.start.kind==='date'))gesture.current={app:now.app,row:structuredClone(row),version,zone}},
   clear,
   // FullCalendar may deliver its final hit after releasing the pointer.
   expire(){const source=gesture.current;if(!source)return;if(timer.current!==null)clearTimeout(timer.current);timer.current=setTimeout(()=>{if(gesture.current===source)clear()},1000)},
   drop(id,date,time){const source=gesture.current;clear();const now=latest.current;if(!source||source.app!==now.app||source.row.id!==id||source.version!==now.version||source.zone!==now.zone||now.busy)return;
    void now.run(async()=>{const command=agendaScheduleCommand(source.row,date,time,source.zone);if(command)await now.app.executeFromView(command,source.version)});
   }
  };
 },[]);
 useEffect(()=>{bridge.clear()},[app,version,zone,busy,bridge]);
 useEffect(()=>{const cancel=()=>bridge.clear(),visibility=()=>{if(document.hidden)cancel()},key=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel()};window.addEventListener('blur',cancel);window.addEventListener('pointercancel',cancel);window.addEventListener('touchcancel',cancel);window.addEventListener('keydown',key);document.addEventListener('visibilitychange',visibility);return()=>{cancel();window.removeEventListener('blur',cancel);window.removeEventListener('pointercancel',cancel);window.removeEventListener('touchcancel',cancel);window.removeEventListener('keydown',key);document.removeEventListener('visibilitychange',visibility)}},[bridge]);
 return bridge;
}
