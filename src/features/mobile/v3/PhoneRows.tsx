import {Check,ChevronRight,CircleCheck,Search,ListTodo,Sun,ListChecks,LockKeyhole,Repeat2} from 'lucide-react';
import type {EntityId,ListRow,TaskRow} from '../../../core/v3/contracts.ts';
import type {TaskView} from '../../../core/v3/task-query.ts';
import {taskDateLabel} from '../../tasks/v3/date-label.ts';
import {rowPresentation} from '../../tasks/v3/row-presentation.ts';
import type {TaskSlice} from './useMobileTasks.ts';

export const priorityNames=['无优先级','低优先级','中优先级','高优先级'];
type Row={task:TaskRow;list?:ListRow;blocked:boolean;checklist:TaskSlice['rowChecklist'][string]};
type Props={
 filtering?:boolean;add:()=>void;clear?:()=>void;pages:TaskSlice[];view:TaskView;today:string;zone:string;disabled:boolean;
 open:(id:EntityId)=>void;complete:(task:TaskRow)=>void;
};

export function duration(minutes:number){
 const hours=Math.floor(minutes/60),rest=minutes%60;
 return (hours?hours+' 小时':'')+(hours&&rest?' ':'')+(rest?rest+' 分钟':'');
}

export function PhoneSummary({count}:{count:(key:string)=>string|undefined}){
 const pending=count('today'),minutes=count('todayMinutes'),late=count('overdue');
 if(pending===undefined)return null;
 return <dl className="phone-summary" aria-label="今天概览">
  <div><dt>待办</dt><dd>{pending}</dd></div>
  {minutes!==undefined&&<div><dt>预计时长</dt><dd>{minutes} <span>分钟</span></dd></div>}
  {late!==undefined&&<div data-late={late!=='0'||undefined}><dt>逾期</dt><dd>{late}</dd></div>}
 </dl>;
}

function TaskLine({row,today,zone,view,disabled,open,complete}:Omit<Props,'pages'|'add'|'clear'>&{row:Row}){
 const {task,list,blocked,checklist}=row;
 const {source}=rowPresentation(task,today,Date.now(),zone);
 const done=task.status==='completed',finishedSeries=done&&task.occurrence?.mode==='completion';
 const label=finishedSeries?'已完成重复任务':done?'重新打开':'完成';
 const showStart=source.startLabel&&!done&&(view!=='today'||source.startLabel!=='今天');
 const warning=!done&&(blocked?'等待前置任务':source.executionHoldLabel||null);
 return <li className="phone-task" data-priority={task.priority} data-done={done}>
  <button className="phone-check" type="button" onClick={()=>complete(task)} disabled={disabled||finishedSeries||blocked&&!done}
   aria-label={label+'「'+task.title+'」'} aria-description={priorityNames[task.priority]} aria-pressed={done}>
   <span>{done?<Check size={16} strokeWidth={3}/>:blocked?<LockKeyhole size={12}/>:null}</span></button>
  <button type="button" className="phone-open" onClick={()=>open(task.id)} aria-label={'查看「'+task.title+'」'}>
   <span className="phone-copy">
    <span className="phone-title">{task.title}</span>
    <span className="phone-meta">
     {list&&<span><i style={{backgroundColor:list.color}}/>{list.name}</span>}
     {warning&&<span className="phone-warning">{warning}</span>}
     {done&&<span>{source.completedLabel}</span>}
     {!done&&source.deadlineOverdue&&<span className="phone-late">已超截止日</span>}
     {!checklist?<span>检查项待读取</span>:checklist.total>0&&<span><ListChecks size={15}/>{checklist.done}/{checklist.total} 检查项</span>}
     {source.recurring&&<span><Repeat2 size={14}/>重复</span>}
    </span>
   </span>
   <span className="phone-edge">
    {done?<ChevronRight size={18}/>:Number.isSafeInteger(task.durationMinutes)&&task.durationMinutes>0&&<span>{task.durationMinutes} 分钟</span>}
    {showStart&&<span className={source.startLate?'phone-late':''} title={source.startExact}>{source.startLate&&'逾期 · '}{source.startLabel}</span>}
   </span>
  </button>
 </li>;
}

export function PhoneRows({pages,add,clear,...props}:Props){
 const {view,today,zone}=props;
 const rows=pages.flatMap(page=>{
  const names=new Map(page.rowLists.map(list=>[list.id,list]));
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
 if(!rows.length){
  if(partial)return <p role="status" className="phone-wait">当前页没有匹配项，可继续加载。</p>;
  const Icon=clear?Search:view==='today'?Sun:view==='completed'?CircleCheck:ListTodo;
  return <div className="phone-empty">
   <Icon size={36} strokeWidth={1.5} aria-hidden="true"/>
   <strong role="status">{clear?'没有匹配的任务':view==='today'?'今天没有待办':view==='completed'?'还没有已完成的任务':'暂无待办任务'}</strong>
   <span>{clear?'可以修改关键词或筛选条件。':view==='today'?'给今天安排一件小事吧。':view==='completed'?'完成的任务会出现在这里。':'记下下一件要做的事。'}</span>
   <button className="primary" type="button" disabled={props.disabled} onClick={clear??add}>{clear?'清除筛选':'新建待办'}</button>
  </div>;
 }
 return <>
  {[...groups].sort(([a],[b])=>a<b?-1:1).map(([title,items])=>
   <section key={title} className="phone-group">
    {props.filtering?<h2><span role="status">{partial?'已显示':'找到'} {items.length} 项</span></h2>:
     <h2 className={title==='此前未完成'?'phone-late':''}>{view==='upcoming'?taskDateLabel(items[0].task.start,today,zone)?.label.split(' ')[0]:title}
      <span>{partial&&'已显示 '}{items.length}</span></h2>}
    <ul>{items.map(row=><TaskLine key={row.task.id} row={row} {...props}/>)}</ul>
   </section>)}
 </>;
}
