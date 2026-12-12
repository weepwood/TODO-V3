import type {ReactNode} from 'react';

type Props={
 studio:boolean;
 date:ReactNode;
 priority:ReactNode;
 list:ReactNode;
 schedule?:ReactNode;
};

// Keep one instance of each editor across viewport changes. Studio exposes
// the list in the task header; only Classic needs it alongside the date.
export function TaskDetailProperties({studio,date,priority,list,schedule}:Props){
 return (
  <div className={studio?'v3-detail-quick v3-inline-actions':'v3-detail-quick'} role="group" aria-label="任务快捷属性">
   {date}
   {priority}
   {studio?schedule:list}
  </div>
 );
}
