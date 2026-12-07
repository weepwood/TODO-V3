import {useEffect,useState,useCallback} from 'react';
import type {Cursor,Command} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import {HabitActions} from './BusinessWorkspace.tsx';
import {localDay} from './workspace-metadata.ts';
export function PlannedHabits({app,day,version,busy,run,onDirty}:{app:V3Application;day:string;version:Cursor;busy:boolean;run:Run;onDirty:(dirty:boolean)=>void}){
 const [model,setModel]=useState<Awaited<ReturnType<V3Application['plannedHabits']>>|null>(null),[error,setError]=useState(''),[dirty,setDirty]=useState<string[]>([]);
 const report=useCallback((id:string,value:boolean)=>setDirty(prev=>value?(prev.includes(id)?prev:[...prev,id]):prev.filter(x=>x!==id)),[]);
 useEffect(()=>{onDirty(dirty.length>0);return()=>onDirty(false)},[onDirty,dirty.length]);
 useEffect(()=>{const abort=new AbortController();setError('');app.plannedHabits(day,version,abort.signal).then(r=>{if(!abort.signal.aborted)setModel(r)}).catch(e=>{if(!abort.signal.aborted)setError(String(e))});return()=>abort.abort()},[app,day,version]);
 const ready=model?.viewVersion===version&&model.day===day&&!error;
 const rows=model?.rows??[];
 // Keep an edited row mounted across remote filtering changes until draft discarded.
 const [retained,setRetained]=useState<typeof rows>([]);
 useEffect(()=>{if(!model)return;setRetained(prev=>[...model.rows,...prev.filter(r=>dirty.includes(r.habit.id)&&!model.rows.some(n=>n.habit.id===r.habit.id))])},[model,dirty]);
 const visible=[...rows,...retained.filter(r=>dirty.includes(r.habit.id)&&!rows.some(n=>n.habit.id===r.habit.id))];
 if(!visible.length&&ready)return null;
 const execute=(fn:()=>Command,done?:()=>void)=>{if(ready&&!busy)void run(()=>app.executeFromView(fn(),version),done)};
 return <section className="review-section" aria-label="规划习惯"><h3>当日习惯</h3><p className="muted small">只引用习惯记录，不占时间块或创建任务。清单筛选不影响习惯。</p>{error&&<p role="alert">{error}</p>}{!ready&&!error&&<p role="status">正在读取规划习惯…</p>}{visible.map(({habit,checkin})=><section key={habit.id}><strong>{habit.name}</strong><HabitActions row={habit} checkin={checkin??undefined} day={day} disabled={busy||!ready||day>localDay()||!rows.some(r=>r.habit.id===habit.id)} execute={execute} onDirty={report}/></section>)}</section>;
}
