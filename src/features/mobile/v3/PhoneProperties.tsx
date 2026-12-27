import {useState} from 'react';
import {CalendarDays,ChevronDown,Clock3,Flag,Timer} from 'lucide-react';
import {dayKey,shiftDay} from '../../../core/civil-date.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import {canScheduleRow} from '../../tasks/v3/row-presentation.ts';
import {civilEditorChange,civilEditorValue,priorityFromInput} from '../../tasks/v3/task-intents.ts';
import {compactDateLabel} from '../../tasks/v3/date-label.ts';
import type {TaskDraft} from '../../tasks/v3/task-draft.ts';
import {priorityNames,duration} from './PhoneRows.tsx';

type Which='start'|'deadline'|'duration';
type Props={draft:TaskDraft;update:(draft:TaskDraft)=>void;invalid:boolean;onInvalid:(invalid:boolean)=>void};
function scheduleLabel(value:TemporalValue|null){
 const {absolute,date,time,label}=civilEditorValue(value);
 if(absolute)return label;
 return date?[compactDateLabel(date,dayKey()),time].filter(Boolean).join(' '):'未设置';
}

export function PhoneProperties({draft,update,invalid,onInvalid}:Props){
 const {timing,base}=draft;
 const [which,show]=useState<Which>(),[minutes,typeMinutes]=useState(String(timing.durationMinutes));
 const toggle=(field:Which)=>{if(!invalid)show(field===which?undefined:field)};
 const setMinutes=(text:string)=>{
  typeMinutes(text);
  const n=Number(text),valid=/^[0-9]+$/.test(text)&&n>=1&&n<=10080;
  onInvalid(!valid);
  if(valid)update({...draft,timing:{...timing,durationMinutes:n}});
 };
 const dateRow=(field:'start'|'deadline',label:string)=>{
  const value=timing[field],current=civilEditorValue(value);
  const locked=current.absolute||field==='start'&&!canScheduleRow(base);
  const change=(part:'date'|'time',text:string)=>{
   try{
    const next=civilEditorChange(value,part,text);
    update({...draft,timing:{...timing,[field]:next}});
    onInvalid(false);
   }catch{onInvalid(true)}
  };
  const action=field==='start'?'计划':'截止';
  const info=<><span>{field==='start'?<CalendarDays size={18}/>:<Timer size={18}/>}{label}</span>
   <span className="phone-property-value">{scheduleLabel(value)}{!locked&&<ChevronDown size={18}/>}</span></>;
  if(locked)return <div className="phone-property-fixed">{info}</div>;
  return <>
   <button type="button" className="phone-property" aria-label={'调整'+label} aria-expanded={which===field}
    onClick={()=>toggle(field)} disabled={invalid&&field!==which}>{info}</button>
   {which===field&&<section className="phone-property-editor" aria-label={action+'日期与时间'}>
    <label>{action}日期<input type="date" min="1900-01-01" max="9998-12-31" aria-label={action+'日期'} value={current.date}
     onChange={e=>{if(e.target.validity.badInput)onInvalid(true);else change('date',e.target.value)}}/></label>
    {current.date&&<label>{action}时间<input type="time" aria-label={action+'时间'} step={60} value={current.time}
     onChange={e=>{if(e.target.validity.badInput)onInvalid(true);else change('time',e.target.value)}}/></label>}
    <div className="phone-presets">
     <button type="button" onClick={()=>change('date',dayKey())}>今天</button>
     <button type="button" onClick={()=>change('date',shiftDay(dayKey(),1))}>明天</button>
     {current.time&&<button type="button" onClick={()=>change('time','')}>全天</button>}
     {current.date&&<button type="button" onClick={()=>change('date','')}>清除</button>}
    </div>
    {invalid&&<p role="alert">请选择有效的日期和时间。</p>}
   </section>}
  </>;
 };
 return <div className="phone-properties">
  {dateRow('start','计划开始')}
  {dateRow('deadline','截止时间')}
  <label><span><Flag size={18}/>优先级</span>
   <span className="phone-choice"><select aria-label="优先级" value={draft.fields.priority}
    onChange={e=>update({...draft,fields:{...draft.fields,priority:priorityFromInput(e.target.value)}})}>
    {priorityNames.map((name,i)=><option key={i} value={i}>{name}</option>)}
   </select><ChevronDown size={18}/></span>
  </label>
  <button type="button" className="phone-property" aria-label="调整预计时长" aria-expanded={which==='duration'}
   onClick={()=>toggle('duration')} disabled={invalid&&which!=='duration'}>
   <span><Clock3 size={18}/>预计时长</span>
   <span className="phone-property-value">{duration(timing.durationMinutes)}<ChevronDown size={18}/></span>
  </button>
  {which==='duration'&&<section className="phone-property-editor" aria-label="预计时长">
   <label>分钟<input aria-label="预计分钟数" inputMode="numeric" value={minutes} onChange={e=>setMinutes(e.target.value)} aria-invalid={invalid}/></label>
   <div className="phone-presets">{[15,25,30,45,60].map(n=>
    <button type="button" key={n} aria-pressed={n===Number(minutes)} onClick={()=>setMinutes(String(n))}>{n}</button>)}</div>
   {invalid&&<p role="alert">请输入 1 至 10080 的整数分钟数。</p>}
  </section>}
 </div>;
}
