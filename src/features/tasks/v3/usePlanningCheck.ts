import {useEffect,useRef,type MouseEvent} from 'react';
import type {Cursor,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';

type Props={row:TaskRow;app:V3Application;version:Cursor;run:Run;disabled:boolean;onSaved?:(button:HTMLButtonElement)=>void};

// Completion is a task action, independent of the lane or time segment.
// Completion-based series require the advance dialog in task details.
export function planningCheckProps({row,app,version,run,disabled,onSaved}:Props){
 const series=row.occurrence?.mode==='completion';
 const toggle=(event:MouseEvent<HTMLButtonElement>)=>{
  if(disabled||series)return;
  const type=row.status==='completed'?'task.reopen':'task.complete';
  const origin=event.currentTarget,keyboard=!event.detail&&origin===document.activeElement;
  void run(()=>app.executeFromView({type,id:row.id,baseRevision:row.revision},version),
   keyboard?()=>onSaved?.(origin):undefined);
 };
 return {status:row.status,priority:row.priority,taskTitle:row.title,
  disabled:disabled||series,title:series?'请在详情中处理重复任务':undefined,
  onLongPress:undefined,onClick:toggle};
}

// A successful change may remount the card in another lane or remove it
// entirely. Restore only keyboard focus, after the new page is interactive.
export function usePlanningCheck(app:V3Application,version:Cursor,busy:boolean,run:Run){
 const focus=useRef<{app:V3Application;version:Cursor;root:Element;origin:HTMLButtonElement;id:string}|null>(null);
 useEffect(()=>{
  const pending=focus.current;
  if(!pending||busy||version===pending.version)return;
  focus.current=null;
  if(pending.app!==app||!pending.root.isConnected||document.activeElement!==document.body||
   document.querySelector('[role=dialog][data-state=open],[role=menu][data-state=open]'))return;
  const {root,id,origin}=pending;
  const target=origin.isConnected?origin:root.querySelector<HTMLElement>(
   '[data-board-task="'+id+'"] .task-check:enabled');
  if(target?.getClientRects().length)target.focus();
  else root.querySelector<HTMLElement>('.board-lane-nav [aria-pressed=true],.v3-timeline-tools button')?.focus();
 },[app,version,busy]);
 return (row:TaskRow,readOnly=false)=>planningCheckProps({row,app,version,run,disabled:busy||readOnly,
  onSaved:origin=>{
   const root=origin.closest('.v3-planning');
   if(root)focus.current={app,version,root,origin,id:row.id};
  }});
}
