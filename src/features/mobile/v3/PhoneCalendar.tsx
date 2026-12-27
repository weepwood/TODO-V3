import {useEffect,useMemo,useState} from 'react';
import {CalendarCheck,ChevronLeft,ChevronRight} from 'lucide-react';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import {calendarFacts} from '../../../core/v3/calendar-view.ts';
import {civilWeekday,shiftDay,validDate} from '../../../core/civil-date.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {agendaByDay,calendarGrid,monthDay,rangeAnchor} from './phone-calendar.ts';
import './phone-calendar.css';

type Window=Extract<Awaited<ReturnType<V3Application['boardWindow']>>,{status:'ok'}>;
type Props={
 app:V3Application;version:Cursor;zone:string;today:string;selected:string;busy:boolean;weekly:boolean;
 choose:(day:string)=>void;open:(id:EntityId)=>void;refresh:()=>void;
};

function useCalendar({app,version,zone,selected,busy,weekly}:Props){
 const day=rangeAnchor(selected,weekly);
 const scope=useMemo(()=>({grid:calendarGrid(day,zone,weekly?'week':'month'),version}),[day,zone,weekly,version]);
 const [request,read]=useState<{scope:typeof scope;token:Window['next']}>();
 const token=request?.scope===scope?request.token:null;
 const key=useMemo(()=>({scope,token}),[scope,token,request]);
 const [snapshot,publish]=useState<{key:typeof key;pages:Window[]}>();
 const [failure,warn]=useState<{key:typeof key;message:string}>();
 const current=snapshot?.key.scope===scope?snapshot:null;
 const pages=current?.pages;
 const ready=current?.key===key;
 const problem=failure?.key===key?failure.message:'';
 useEffect(()=>{
  const {grid}=scope;
  if(!grid||busy||ready||problem)return;
  const controller=new AbortController();
  const signal=controller.signal;
  const load=token?app.planningPage(grid.query,token,signal):app.boardWindow(grid.query,version,signal);
  load.then(result=>{
   if(signal.aborted)return;
   if(result.status==='restart'||result.viewVersion!==version){
    warn({key,message:'日程已更新，请重新读取。'});return;
   }
   publish(previous=>{
    const append=token&&previous?.key.scope===scope&&previous.pages.at(-1)?.next===token;
    return {key,pages:append?[...previous.pages,result]:[result]};
   });
  }).catch(()=>{if(!signal.aborted)warn({key,message:'日程读取失败，请重试。'})});
  return ()=>controller.abort();
 },[app,scope,version,busy,ready,problem,key,token]);
 const next=pages?.at(-1)?.next;
 const agenda=useMemo(()=>{
  if(!scope.grid||!pages)return null;
  return agendaByDay(scope.grid.days,pages.flatMap(page=>calendarFacts(page.tasks,page.events,version,zone)),zone);
 },[scope,pages,version,zone]);
 return {grid:scope.grid,agenda,problem,loading:busy||!ready&&!problem,
  retry:()=>read({scope,token}),more:next?()=>read({scope,token:next}):null};
}

const dateName=(key:string)=>Number(key.slice(5,7))+'月'+Number(key.slice(8))+'日 周'+'日一二三四五六'[civilWeekday(key)];

export default function PhoneCalendar(props:Props){
 const {today,selected,choose,open,refresh,weekly}=props;
 const month=selected.slice(0,7);
 const calendar=useCalendar(props);
 const adjacent=(dir:1|-1)=>{
  if(!weekly)return monthDay(selected,dir);
  const date=shiftDay(selected,7*dir);
  return validDate(date)?date:null;
 };
 const previous=adjacent(-1),next=adjacent(1);
 const items=calendar.agenda?.get(selected)??[];
 const pending=calendar.loading||!!calendar.problem;
 if(!calendar.grid)return <div role="alert">日期超出可显示范围。<button onClick={()=>choose(today)}>回到今天</button></div>;
 return <>
  <div className="phone-month-tools">
   <h2>{month.slice(0,4)}年{Number(month.slice(5))}月</h2>
   <button aria-label="回到今天" onClick={()=>choose(today)} disabled={selected===today}>今天</button>
   <button aria-label={weekly?'上周':'上个月'} disabled={!previous} onClick={()=>previous&&choose(previous)}><ChevronLeft size={21}/></button>
   <button aria-label={weekly?'下周':'下个月'} disabled={!next} onClick={()=>next&&choose(next)}><ChevronRight size={21}/></button>
  </div>
  <section className="phone-month" aria-label="按日期查看日程" aria-busy={calendar.loading}>
   {'一二三四五六日'.split('').map(day=><span key={day} aria-hidden="true">{day}</span>)}
   {calendar.grid.days.map(key=>{
    const entries=calendar.agenda?.get(key);
    const count=entries?.length??0;
    const markers=new Set(entries?.map(x=>x.layer==='external'||x.layer==='deadline'?x.layer:'task'));
    const summary=entries&&!calendar.more?'，'+count+' 项日程':'';
    return <button key={key} aria-label={key.slice(0,4)+'年'+dateName(key)+summary}
     data-date={key} aria-pressed={key===selected} aria-current={key===today?'date':undefined}
     data-outside={key.slice(0,7)!==month} onClick={()=>choose(key)}>
     <span>{Number(key.slice(8))}</span>
     <span className="phone-events" aria-hidden="true">{[...markers].map(kind=><i key={kind} data-kind={kind}/>)}</span>
    </button>;
   })}
  </section>
  <section className="phone-agenda" aria-label="当日日程" aria-busy={calendar.loading}>
   <h2>{dateName(selected)}{calendar.agenda&&!calendar.more&&<span>{items.length} 项</span>}</h2>
   {calendar.problem&&<div role="alert">{calendar.problem}
    <button onClick={()=>{calendar.retry();refresh()}}>重新读取</button></div>}
   {calendar.loading&&<p className="phone-wait" role="status">正在读取日程…</p>}
   {items.map(item=>{
    const {fact,layer,label}=item,owner=fact.extendedProps.ownerId??fact.extendedProps.deadlineFor;
    const body=<><span className="phone-when">{label}</span><span>{fact.title}</span></>;
    return owner?<button key={fact.id} data-kind={layer} disabled={pending} onClick={()=>open(owner)}>{body}<ChevronRight size={17}/></button>:
     <div key={fact.id} data-kind={layer}>{body}<CalendarCheck size={17} aria-label="日历事件"/></div>;
   })}
   {!pending&&!calendar.more&&!items.length&&<p className="phone-wait">这一天还没有安排</p>}
   {calendar.more&&<button className="phone-more" disabled={pending} onClick={calendar.more}>仅显示部分日程，加载更多</button>}
  </section>
 </>;
}
