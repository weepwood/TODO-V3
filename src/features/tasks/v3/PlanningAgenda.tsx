import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import {SearchField,Segmented} from '../../../design-system/Controls.jsx';
import {TimeControl} from '../../../components/TimeControl.jsx';
import {agendaScheduleCommand} from '../../../core/v3/plan-blocks.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {temporalLabel} from './task-intents.ts';
type Scope='day'|'undated'|'all';
type Page=Extract<Awaited<ReturnType<V3Application['planningAgenda']>>,{status:'ok'}>;
const Search=SearchField as unknown as ComponentType<{value:string;onValueChange:(v:string)=>void;'aria-label':string;placeholder:string;maxLength:number}>;
const Segment=Segmented as unknown as ComponentType<{label:string;className:string;continuous:boolean;value:string;options:{value:string;label:string}[];onValueChange:(v:string)=>void}>;
const Time=TimeControl as unknown as ComponentType<{label:string;value:string;onChange:(v:string)=>void}>;
export function PlanningAgenda({app,day,zone,listId,lists,version,busy,run,onOpen,calendar=false}:{app:V3Application;day:string;zone:string;listId:EntityId|null;lists:ListRow[];version:Cursor;busy:boolean;run:Run;onOpen:(id:EntityId)=>void;calendar?:boolean}){
 const [scope,setScope]=useState<Scope>(calendar?'day':'all'),[text,setText]=useState(''),[time,setTime]=useState(''),[retry,setRetry]=useState(0);
 const [pages,setPages]=useState<(TaskPageToken|null)[]>([null]);
 const [result,setResult]=useState<{key:string;data:Page}|null>(null),[error,setError]=useState('');
 useEffect(()=>setPages([null]),[day,zone,listId,version]);
 const token=pages.at(-1)??null;
 const query={kind:'browse' as const,view:scope==='undated'?'someday' as const:'all' as const,day,timeZone:zone,text,priority:null,listId,tagId:null};
 const anchor=token?.viewVersion===version&&canonical(token.query)===canonical(query)?token:null;
 const key=JSON.stringify([query,scope,anchor,version,retry]);
 useEffect(()=>{let active=true;setError('');
  const timer=setTimeout(()=>{app.planningAgenda(query,scope,anchor).then(data=>{if(!active)return;if(data.status==='restart'){setPages([null]);setRetry(n=>n+1)}else setResult({key,data})}).catch(e=>{if(active)setError(String(e))})},text?180:0);
  return()=>{active=false;clearTimeout(timer)};
 },[app,key]);
 const data=result?.data,current=result?.key===key&&data?.viewVersion===version?data:null;
 const locked=busy||!current||!!error;
 const options=calendar?[{value:'day',label:'选定日期'},{value:'undated',label:'待安排'}]:[{value:'all',label:'全部待安排'},{value:'day',label:'选定日期'},{value:'undated',label:'未定日期'}];
 const rows=(data?.rows??[]).filter(r=>calendar||scope!=='day'||r.start?.kind==='date');
 const body=<>
  <div className="calendar-agenda-head"><div><h3>{calendar?'任务安排':'待安排任务'}</h3><small>{day}</small></div><span className="muted small">本批 {rows.length} 项</span></div>
  <Segment continuous className="workspace-segment segmented" label={calendar?'日历任务范围':'待安排任务范围'} options={options} value={scope} onValueChange={v=>{if(v==='day'||v==='undated'||v==='all'){setScope(v);setPages([null])}}}/>
  <Search aria-label={calendar?'日历任务搜索':'待安排任务搜索'} placeholder="搜索任务…" value={text} maxLength={200} onValueChange={v=>{setText(v);setPages([null])}}/>
  {(!calendar||scope==='undated')&&<div className="agenda-time"><label>安排时间<Time label="待安排任务时间" value={time} onChange={setTime}/></label><small>留空仅安排日期；不改变截止日期和其他属性。</small></div>}
  {error?<p role="alert">{error} <button type="button" className="text-link" onClick={()=>{setPages([null]);setRetry(n=>n+1)}}>重新读取</button></p>:!current?<small role="status">正在读取任务…</small>:null}
  {rows.map(t=><div key={t.id} className="agenda-task"><button type="button" className="agenda-title" disabled={locked} onClick={()=>onOpen(t.id)}><span className={'priority-dot p'+t.priority}/><span>{t.title}<small>{t.start?temporalLabel(t.start):'未安排'} · {lists.find(l=>l.id===t.listId)?.name??'所属清单'}</small></span></button>{(!calendar||scope==='undated')&&(!t.start||t.start.kind==='date')&&<button type="button" className="text-link" aria-label={'安排 '+t.title} disabled={locked||!!t.occurrence||!!t.plan?.locked||!time&&t.start?.kind==='date'&&t.start.date===day} onClick={()=>{if(!current||locked)return;void run(async()=>{const command=agendaScheduleCommand(t,day,time,zone);if(command)await app.executeFromView(command,current.viewVersion)})}}>安排</button>}</div>)}
  {current&&!rows.length&&<p className="muted small">{current.next?'本批暂无匹配任务，可继续下一批。':'本批暂无匹配任务。'}</p>}
  {(anchor||current?.next)&&<div className="v3-agenda-pages"><button type="button" className="secondary compact" disabled={locked||!anchor} onClick={()=>setPages(p=>p.slice(0,-1))}>上一批</button><button type="button" className="secondary compact" disabled={locked||!current?.next} onClick={()=>{if(current?.next)setPages(p=>[...p,current.next!])}}>下一批</button></div>}
  {current?.next&&<small className="muted">尚有未检查任务。</small>}
 </>;
 return calendar?<aside className="calendar-agenda" aria-label="日历任务栏">{body}</aside>:<div className="v3-agenda-content" aria-label="待安排任务栏">{body}</div>;
}
