import {useEffect,useMemo,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Ellipsis,Plus} from 'lucide-react';
import {habitStatus,type Cursor,type EntityId,type HabitRow} from '../../../core/v3/contracts.ts';
import {civilWeekday,shiftDay,validDate} from '../../../core/civil-date.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {habitJournalFull,habitLabels} from '../../tasks/v3/habit-entry-ui.ts';
import {changeHabit,checkHabitChange,habitRows,type HabitDay} from './phone-habit.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import './phone-habit.css';

type Props={recent?:EntityId;manage:(row?:HabitRow)=>void;app:V3Application;today:string;version:Cursor;blocked:boolean;guard:LeaveGuard;
 refresh:()=>void;show:(message:string)=>void;edit:(entry:HabitDay)=>void};
type Week=Awaited<ReturnType<V3Application['habitPage']>>;
type Query={app:V3Application;end:string;after?:EntityId;version:Cursor;retry:number};
const dateLabel=(day:string)=>Number(day.slice(5,7))+'月'+Number(day.slice(-2))+'日';

function useHabitPage(app:V3Application,end:string,version:Cursor,after?:EntityId,recent?:EntityId){
 const [retry,repeat]=useState(0);
 const query=useMemo(()=>({app,end,version,after,retry,recent}),[app,end,version,after,retry,recent]);
 const [page,apply]=useState<{query:Query;week:Week}>();
 const [failure,fail]=useState<Query>();
 useEffect(()=>{
  const reader=new AbortController();
  app.habitPage(end,version,after,reader.signal,recent).then(week=>{
   if(reader.signal.aborted)return;
   if(week.viewVersion!==version||week.day!==end){fail(query);return}
   apply({query,week});
  }).catch(()=>{if(!reader.signal.aborted)fail(query)});
  return ()=>reader.abort();
 },[query,app,end,version,after,recent]);
 const same=page?.query.app===app&&page.query.end===end&&page.query.after===after;
 return {page:same?page.week:undefined,ready:page?.query===query,failed:failure===query,retry:()=>repeat(n=>n+1)};
}

export default function PhoneHabits({manage,recent,app,today,version,blocked,guard,refresh,show,edit}:Props){
 const [selection,select]=useState<{end:string;day:string}>();
 const [anchors,turn]=useState<(EntityId|undefined)[]>([undefined]);
 const [busy,write]=useState(false),[issue,warn]=useState('');
 const end=selection&&selection.end<=today?selection.end:today;
 const day=selection?.end===end?selection.day:today;
 const dates=Array.from({length:7},(_,i)=>shiftDay(end,i-6));
 const {page,ready,failed,retry}=useHabitPage(app,end,version,anchors.at(-1),recent);
 const rows=page?habitRows(page,day):[];
 const current=rows.filter(entry=>entry.active);
 const finished=current.filter(entry=>entry.done).length;
 const choose=(end:string,day:string)=>{warn('');select({end,day})};
 const disabled=busy||blocked||!ready;
 const toggle=async(entry:HabitDay)=>{
  if(guard.current.busy||disabled)return;
  guard.current.busy=true;write(true);warn('');
  const change=changeHabit(entry,entry.checkin?.amount===1?0:1,false);
  try{
   try{await app.executeFromView(change.command,entry.version)}
   catch{
    const status=await checkHabitChange(app,change);
    if(status!=='matches'){warn('打卡未确认，请核对最新记录。');refresh();return}
   }
   show(dateLabel(entry.day)+(change.total?'已打卡':'已取消打卡'));
  }catch{warn('暂时无法核对这次打卡，请稍后查看。');refresh()}
  finally{guard.current.busy=false;write(false)}
 };
 const previous=shiftDay(end,-7),next=shiftDay(end,7);
 const paged=anchors.length>1||!!page?.next;
 return <section aria-label="习惯打卡" className="phone-habits" aria-busy={!failed&&!ready}>
  <div className="phone-month-tools">
   <h2>{day===today?'今天':dateLabel(day)}</h2>
   {day!==today&&<button disabled={busy} onClick={()=>{select(undefined);warn('')}}>今天</button>}
   <button aria-label="前七天" disabled={busy||!validDate(previous)} onClick={()=>choose(previous,shiftDay(day,-7))}><ChevronLeft/></button>
   <button aria-label="后七天" disabled={busy||end===today} onClick={()=>choose(next>today?today:next,shiftDay(day,7)>today?today:shiftDay(day,7))}><ChevronRight/></button>
  </div>
  <div className="phone-month phone-habit-dates">
   {dates.map(d=><span key={d}>{'日一二三四五六'[civilWeekday(d)]}</span>)}
   {dates.map(d=>{
    const completed=page&&habitRows(page,d).filter(entry=>entry.active&&entry.done).length;
    return <button key={d} aria-label={d} aria-description={completed===undefined?undefined:(paged?'本页':'')+completed+' 项达标'} aria-current={today===d?'date':undefined} aria-pressed={day===d}
     disabled={busy||!validDate(d)} onClick={()=>choose(end,d)}>
     <span>{Number(d.slice(-2))}</span><i data-complete={!!completed}/>
    </button>;
   })}
  </div>
  {failed&&<div role="alert">习惯读取失败。<button className="phone-range" onClick={()=>{retry();refresh()}}>重试</button></div>}
  {!failed&&!page&&<p role="status" className="phone-wait">正在读取习惯…</p>}
  {issue&&<p role="alert">{issue}</p>}
  {page&&<>
   <div className="phone-habit-summary">
    <time dateTime={day}>{day}</time>
    <span role="status">{paged?'本页':''}已达标 {finished} / {current.length}</span>
   </div>
   {!rows.length&&(paged?<p className="phone-wait">本页没有习惯。</p>:
    <div className="phone-empty"><strong>还没有习惯。</strong>
     <button className="phone-range" disabled={disabled} onClick={()=>manage()}>创建第一个习惯</button>
    </div>)}
   {rows.map(entry=>{
    const {row,amount,target,done,active,checkin,editable}=entry;
    const binary=row.mode==='binary';
    const state=habitStatus(row)==='active'?habitStatus(row,day):habitStatus(row);
    const label=(binary?done?'取消打卡 ':'打卡 ':'记录 ')+row.name;
    return <div key={row.id} className="phone-habit-row">
    <button className="phone-habit-item" aria-label={label} aria-pressed={binary?done:undefined}
     aria-describedby={'habit-'+row.id} disabled={disabled||!editable} data-done={done}
     onClick={()=>{if(binary)void toggle(entry);else edit(entry)}}>
     <span>
      <strong>{row.name}</strong>
      <span className="phone-meta" id={'habit-'+row.id}>
       {binary?(done?'已打卡':'未打卡'):amount+' / '+target+' '+row.unit}
       {!active&&<span>{habitLabels[state]}{checkin?' · 仅可更正':''}</span>}
       {habitJournalFull(checkin)&&<span>当日记录已达上限</span>}
      </span>
      {!binary&&<span className="phone-habit-progress"><i style={{width:Math.min(100,amount/target*100)+'%'}}/></span>}
     </span>
     <span className="phone-habit-mark">{done?<Check size={20}/>:!binary?<Plus size={20}/>:null}</span>
    </button>
    <button className="phone-icon" aria-label={'管理 '+row.name} disabled={disabled} onClick={()=>manage(row)}><Ellipsis size={19}/></button>
    </div>;
   })}
  </>}
  <div className="phone-pages">
   {anchors.length>1&&<button disabled={busy} onClick={()=>{turn(anchors.slice(0,-1));warn('')}}>上一页习惯</button>}
   {page?.next&&<button disabled={disabled} onClick={()=>{turn([...anchors,page.next??undefined]);warn('')}}>下一页习惯</button>}
  </div>
 </section>;
}
