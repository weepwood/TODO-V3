import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import {Modal} from '../../../ui.jsx';
import {SmartSelect,SelectOption} from '../../../components/SmartSelect.jsx';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Command,Cursor,FocusRow,EntityId} from '../../../core/v3/contracts.ts';
import {canonical,focusActiveMs} from '../../../core/v3/contracts.ts';
const localDate=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
import {newEntityId} from './task-intents.ts';
const Dialog=Modal as unknown as ComponentType<Record<string,unknown>>,Select=SmartSelect as unknown as ComponentType<Record<string,unknown>>,Option=SelectOption as unknown as ComponentType<Record<string,unknown>>;
export function FocusHabitFinish({app,row,version,disabled,execute,onDirty}:{app:V3Application;row:FocusRow;version:Cursor;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const [draft,setDraft]=useState<{row:FocusRow;endedAt:string;day:string}|null>(null),[model,setModel]=useState<Awaited<ReturnType<V3Application['focusHabitOptions']>>|null>(null),[error,setError]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[choice,setChoice]=useState('');
 const key='focus-habit:'+row.id;
 useEffect(()=>{onDirty(key,!!draft);return()=>onDirty(key,false)},[key,!!draft,onDirty]);
 useEffect(()=>{if(!draft)return;const abort=new AbortController();setModel(null);setError('');app.focusHabitOptions(row.id,draft.day,version,query,abort.signal).then(v=>{if(!abort.signal.aborted)setModel(v)}).catch(e=>{if(!abort.signal.aborted)setError(String(e))});return()=>abort.abort()},[app,row.id,draft,version,query]);
 const selected=model?.rows.find(x=>x.habit.id===choice),ready=!!draft&&!!model&&model.viewVersion===version&&model.day===draft.day&&canonical(row)===canonical(draft.row)&&model.fence&&!!selected?.ready&&!disabled&&!error;
 const minutes=draft?Math.floor(focusActiveMs(draft.row,Date.parse(draft.endedAt))/60000):0;
 const open=()=>{setChoice('');setSearch('');setQuery('');setDraft({row,endedAt:new Date().toISOString(),day:localDate(new Date(row.startedAt))})};
 return <><button type="button" className="secondary" disabled={disabled} onClick={open}>保存专注并计入习惯</button>{draft&&<Dialog open title="专注计入习惯" onClose={()=>setDraft(null)}>
 <p>将本次有效专注 {minutes} 分钟计入 {draft.day} 的定量习惯。结束时刻已冻结；取消此弹窗则计时继续。</p>
 <p className="muted small">仅支持单位为“分钟”的进行中习惯。计时和打卡必须均已确认；休息与暂停不计入有效时长。以当前设备时区的专注开始日归属，跨日不拆分。只增加实际整数分钟，不自动完成任务。</p>
 {canonical(row)!==canonical(draft.row)&&<p role="alert">计时已变化，请取消后重新打开。</p>}{error&&<p role="alert">{error}</p>}
 {!model&&!error&&<p role="status">正在读取习惯与打卡…</p>}{model&&!model.fence&&<p role="status">当前计时尚未同步确认，请同步后再保存。</p>}
 <form onSubmit={e=>{e.preventDefault();setChoice('');setQuery(search.trim())}}><input aria-label="搜索计时习惯" maxLength={200} value={search} onChange={e=>setSearch(e.target.value)}/><button type="submit" className="secondary">搜索习惯</button></form>
 <small>显示 {model?.rows.length??0}/{model?.matched??0} 项候选。</small><Select aria-label="选择计时习惯" value={choice} onValueChange={setChoice} disabled={disabled||!model}><Option value="">选择习惯</Option>{model?.rows.map(x=><Option key={x.habit.id} value={x.habit.id}>{x.habit.name}{x.ready?'':'（待确认）'}</Option>)}</Select>
 {selected&&<p>{selected.habit.name}：{selected.checkin?.amount??0} → {(selected.checkin?.amount??0)+minutes} 分钟</p>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDraft(null)}>取消</button><button type="button" className="primary" disabled={!ready||minutes<1||minutes>1440||(selected?.checkin?.amount??0)+minutes>1000000000} onClick={()=>{if(!ready||!selected)return;execute(()=>({type:'focus.finishHabit',id:row.id,baseRevision:draft.row.revision,endedAt:draft.endedAt,habitId:selected.habit.id,habitRevision:selected.habit.revision,day:draft.day,checkinId:selected.checkin?.id??newEntityId(),checkinRevision:selected.checkin?.revision??null}),()=>setDraft(null))}}>确认保存并打卡</button></div>
 </Dialog>}</>;
}
