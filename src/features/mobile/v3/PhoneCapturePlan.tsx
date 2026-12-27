import {useState} from 'react';
import {CalendarDays,Circle,CircleCheck,Tag} from 'lucide-react';
import {dayKey,shiftDay,validDate} from '../../../core/civil-date.ts';
import type {CatalogRow} from '../../../core/v3/contracts.ts';
import type {captureIntent} from '../../tasks/v3/task-defaults.ts';
import './phone-capture.css';

type Preview=ReturnType<typeof captureIntent>['preview'];
export type CaptureTag=Pick<CatalogRow,'id'|'name'>;
type Plan=ReturnType<typeof useCapturePlan>;
type Props={plan:Plan;preview?:Preview;literal:boolean;locked:boolean;defaultDate?:string|null};

export function useCapturePlan(today:boolean,date?:string,tag?:CaptureTag){
 const [choice,pick]=useState(date?'selected':today?'today':'default');
 const [custom,chooseDay]=useState(()=>date??dayKey());
 const [tagged,toggle]=useState(true);
 const invalid=choice==='custom'&&!validDate(custom);
 const context=(day:string)=>{
  const startDate=choice==='selected'?date:choice==='tomorrow'?shiftDay(day,1):choice==='none'?null:
   choice==='custom'&&!invalid?custom:undefined;
  return {today:choice==='today',startDate,tagId:tagged?tag?.id:undefined};
 };
 return {choice,pick,custom,chooseDay,invalid,date,tag,tagged,toggle,context};
}

export function CapturePlanChoice({plan,preview,literal,locked,defaultDate}:Props){
 const {choice,date,pick}=plan;
 const explicit=!literal&&!preview?.usesClockDay&&preview?.parsed.date;
 const timeOnly=!literal&&preview?.usesClockDay;
 const current=explicit?'parsed':timeOnly&&(choice==='default'||choice==='none')?'today':choice;
 return <label><CalendarDays size={18}/><select aria-label="计划日期" value={current} disabled={locked||!!explicit}
  onChange={event=>pick(event.target.value)}>
   {explicit&&<option value="parsed">{explicit.slice(5).replace('-','/')}</option>}
   {date&&<option value="selected">{date.slice(5).replace('-','/')}</option>}
   <option value="today">今天</option>
   <option value="tomorrow">明天</option>
   <option value="custom">选日期</option>
   {!timeOnly&&<option value="default">{defaultDate?.slice(5).replace('-','/')??'未安排'}</option>}
   {!timeOnly&&(defaultDate||choice==='none')&&<option value="none">未安排</option>}
 </select></label>;
}

export function CapturePlanDetails({plan,locked,explicit}:{plan:Plan;locked:boolean;explicit:boolean}){
 const {choice,invalid,custom,chooseDay,tag,tagged,toggle}=plan;
 return <>
  {choice==='custom'&&!explicit&&<>
   <label className="phone-capture-date">指定日期
    <input type="date" aria-label="指定日期" min="1900-01-01" max="9998-12-31" disabled={locked}
     aria-invalid={invalid} value={custom} onChange={event=>chooseDay(event.target.value)}/>
   </label>
   {invalid&&<p role="alert">请指定有效日期，或改用其他计划日期。</p>}
  </>}
  {tag&&<button type="button" className="phone-capture-tag" aria-pressed={tagged}
   aria-label={'同时添加标签 '+tag.name} onClick={()=>toggle(!tagged)} disabled={locked}>
   <Tag size={16}/><span>同时添加标签</span><strong>{tag.name}</strong>{tagged?<CircleCheck size={19}/>:<Circle size={19}/>}
  </button>}
 </>;
}
