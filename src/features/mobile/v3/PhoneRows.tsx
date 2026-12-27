import {Check,ChevronRight,CircleCheck,Clock3,Flag,ListChecks,LockKeyhole,Repeat2} from 'lucide-react';
import type {EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {TaskView} from '../../../core/v3/task-query.ts';
import {taskDateLabel} from '../../tasks/v3/date-label.ts';
import {rowPresentation} from '../../tasks/v3/row-presentation.ts';
import type {TaskSlice} from './useMobileTasks.ts';

export const priorityNames=['无优先级','低优先级','中优先级','高优先级'];
type Row={task:TaskRow;list?:string;blocked:boolean;checklist:TaskSlice['rowChecklist'][string]};
type Props={
 filtering?:boolean;pages:TaskSlice[];view:TaskView;today:string;zone:string;disabled:boolean;
 open:(id:EntityId)=>void;complete:(task:TaskRow)=>void;
};

export function duration(minutes:number){
 const hours=Math.floor(minutes/60),rest=minutes%60;
 return (hours?hours+' 小时':'')+(hours&&rest?' ':'')+(rest?rest+' 分钟':'');
}

function TaskLine({row,today,zone,view,disabled,open,complete}:Omit<Props,'pages'>&{row:Row}){
 const {task,list,blocked,checklist}=row;
 const {source}=rowPresentation(task,today,Date.now(),zone);
 const done=task.status==='completed',finishedSeries=done&&task.occurrence?.mode==='completion';
 const label=finishedSeries?'已完成重复任务':done?'重新打开':'完成';
 const start=taskDateLabel(task.start,today,zone);
 const showStart=start&&!done&&(view!=='today'||start.label!=='今天');
 const warning=!done&&(blocked?'等待前置任务':source.executionHoldLabel||null);
 return <li className="phone-task" data-priority={task.priority} data-done={done}>
  <button className="phone-check" type="button" onClick={()=>complete(task)} disabled={disabled||finishedSeries||blocked&&!done}
   aria-label={label+'「'+task.title+'」'}><span>{done?<Check size={16} strokeWidth={3}/>:blocked?<LockKeyhole size={12}/>:null}</span></button>
  <button type="button" className="phone-open" onClick={()=>open(task.id)} aria-label={'查看「'+task.title+'」'}>
   <span className="phone-copy">
    <span className="phone-title">{task.title}</span>
    <span className="phone-meta">
     {list&&<span>{list}</span>}
     {warning&&<span className="phone-warning">{warning}</span>}
     {showStart&&<span className={source.startLate?'phone-late':''} title={start.exact}>{start.label}</span>}
     {done&&<span>{source.completedLabel}</span>}
     {!done&&source.deadlineOverdue&&<span className="phone-late">已超截止日</span>}
     {checklist&&checklist.total>0&&<span><ListChecks size={15}/>{checklist.done}/{checklist.total}</span>}
     {source.recurring&&<span><Repeat2 size={14}/>重复</span>}
    </span>
   </span>
   <span className="phone-edge">
    {!done&&task.priority===3&&<Flag size={14} fill="currentColor" aria-label={priorityNames[task.priority]}/>}
    {done?<ChevronRight size={18}/>:<span>{task.durationMinutes} 分钟</span>}
   </span>
  </button>
 </li>;
}

export function PhoneRows({pages,...props}:Props){
 const {view,today,zone}=props;
 const rows=pages.flatMap(page=>{
  const names=new Map(page.rowLists.map(list=>[list.id,list.name]));
  return page.page.rows.map(task=>({task,list:names.get(task.listId),blocked:page.rowBlocked[task.id],checklist:page.rowChecklist[task.id]}));
 });
 const groups=new Map<string,Row[]>();
 for(const row of rows){
  const start=taskDateLabel(row.task.start,today,zone);
  const key=view==='today'?(start&&start.day<today?'此前未完成':'今日安排'):view==='upcoming'?start?.day??'':view==='completed'?'已完成':'待办任务';
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(row);
 }
 const partial=!!pages.at(-1)?.page.next;
 if(!rows.length)return partial?<p role="status" className="phone-wait">当前页没有匹配项，可继续加载。</p>:<div className="phone-empty" role="status"><CircleCheck size={36} strokeWidth={1.5}/>
  <strong>{props.filtering?'没有匹配的任务':view==='today'?'今天没有待办':view==='completed'?'还没有已完成的任务':'没有匹配的任务'}</strong>
  {props.filtering&&<span>可以修改关键词或筛选条件。</span>}
  {view==='today'&&<span>轻点下方加号，记下新安排。</span>}
 </div>;
 const minutes=rows.reduce((total,{task})=>total+task.durationMinutes,0);
 return <>
  {view==='today'&&<p className="phone-summary">
   <span>{partial?'已显示 ':''}{rows.length} 项待办</span><span><Clock3 size={15}/>预计 {duration(minutes)}</span>
  </p>}
  {[...groups].sort(([a],[b])=>a<b?-1:1).map(([title,items])=>
   <section key={title} className="phone-group">
    {props.filtering?<h2><span role="status">{partial?'已显示':'找到'} {items.length} 项</span></h2>:
     <h2 className={title==='此前未完成'?'phone-late':''}>{view==='upcoming'?taskDateLabel(items[0].task.start,today,zone)?.label.split(' ')[0]:title}
      <span>{items.length}</span></h2>}
    <ul>{items.map(row=><TaskLine key={row.task.id} row={row} {...props}/>)}</ul>
   </section>)}
 </>;
}
