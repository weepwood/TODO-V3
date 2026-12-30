import type {ReactNode} from 'react';

const dateLabel=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'});

type Props={title:string;day:string;query?:string;countLabel?:string;actions:ReactNode;filters?:ReactNode};

export function TaskEditorialHeader({title,day,query,countLabel,actions,filters}:Props){
 return <div className="heading" data-task-heading="true" data-task-actions="true"
  data-task-search={!!query||undefined} data-editorial-heading="true">
  <div className="workspace-title">
   <div className="v3-task-view-identity">
    <h1 tabIndex={-1}>{title}</h1>
    {countLabel&&<small>{countLabel}</small>}
    <time dateTime={day} className="v3-task-edition-date">{dateLabel.format(new Date(day+'T12:00:00'))}</time>
   </div>
   {query&&<p className="search-query-summary" title={query}>{query}</p>}
  </div>
  <div className="v3-task-view-strip" role="group" aria-label="任务列表操作">
   <div className="view-toolbar">{actions}</div>
  </div>
  {filters}
 </div>;
}

export function TaskEditorialCapture({children}: {children:ReactNode}){
 return <section className="v3-editorial-capture" aria-label="快速录入">
  {children}
 </section>;
}

export function TodayOverview({count,label='今天概览'}:{label?:string;count:(key:string)=>string|undefined}){
 const pending=count('today'),minutes=count('todayMinutes'),overdue=count('overdue');
 if(pending===undefined)return null;
 return <dl className="v3-today-overview" aria-label={label}>
  <div><dt>待办</dt><dd>{pending}</dd></div>
  {minutes!==undefined&&<div><dt>预计时长</dt><dd>{minutes} <span>分钟</span></dd></div>}
  {overdue!==undefined&&<div data-late={overdue!=='0'||undefined}><dt>逾期</dt><dd>{overdue}</dd></div>}
 </dl>;
}
