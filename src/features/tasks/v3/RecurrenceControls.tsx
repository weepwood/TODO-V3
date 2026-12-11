import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import type {FixedFrequency,RecurrenceOptions} from '../../../core/v3/recurrence.ts';
import {civilDay,occursOn,defaultRecurrenceOptions} from '../../../core/v3/recurrence.ts';
import {useState} from 'react';

export const frequencyNames:Record<FixedFrequency,string>={daily:'每日',weekly:'每周',monthly:'每月',completion:'完成后重复',workdays:'工作日',weekdays:'指定星期','monthly-rule':'复杂月度'};
export function changeFrequency(options:RecurrenceOptions,frequency:FixedFrequency):RecurrenceOptions{
 return {...options,weekdays:frequency==='weekdays'?(options.weekdays.length?options.weekdays:[1,3,5]):[],monthlyRule:frequency==='monthly-rule'?(options.monthlyRule??{mode:'last-day',ordinal:1}):null,...(frequency==='completion'?{excludedDays:[],miss:'keep' as const}:{})};
}
export function RecurrenceControls({frequency,value,onChange,disabled}:{frequency:FixedFrequency;value:RecurrenceOptions;onChange:(options:RecurrenceOptions)=>void;disabled:boolean}){
 const [exclusion,setExclusion]=useState('');
 const change=(patch:Partial<RecurrenceOptions>)=>onChange({...value,...patch});
 const pattern=value.monthlyRule;
 return <div className="v3-form">
  {frequency==='weekdays'&&<div className="v3-tag-options" role="group" aria-label="重复星期">{[1,2,3,4,5,6,0].map(n=><label key={n}><input type="checkbox" disabled={disabled} checked={value.weekdays.includes(n)} onChange={e=>change({weekdays:e.target.checked?[...value.weekdays,n].sort((a,b)=>a-b):value.weekdays.filter(d=>d!==n)})}/>星期{'日一二三四五六'[n]}</label>)}</div>}
  {frequency==='monthly-rule'&&pattern&&<>
   <label>月度规则<V3Select aria-label="月度规则" value={pattern.mode} disabled={disabled} onValueChange={value=>change({monthlyRule:value==='weekday'?{mode:'weekday',ordinal:1,weekday:1}:{mode:'last-day',ordinal:1}})}><V3Option value="last-day">月末倒数第 N 天</V3Option><V3Option value="weekday">每月第 N 个星期几</V3Option></V3Select></label>
   <label>序号<input type="number" aria-label="月度序号" min={1} max={pattern.mode==='weekday'?5:31} value={pattern.ordinal} disabled={disabled} onChange={e=>change({monthlyRule:{...pattern,ordinal:Number(e.target.value)}})}/></label>
   {pattern.mode==='weekday'&&<label>星期<V3Select aria-label="月度星期" value={pattern.weekday} disabled={disabled} onValueChange={value=>change({monthlyRule:{...pattern,weekday:Number(value)}})}>{[1,2,3,4,5,6,0].map(n=><V3Option key={n} value={n}>星期{'日一二三四五六'[n]}</V3Option>)}</V3Select></label>}
   <small>不存在指定序号时跳过该月；普通每月规则仍按月末截断。</small>
  </>}
  <label>自动生成<input type="checkbox" aria-label="自动生成重复实例" checked={value.automatic} disabled={disabled} onChange={e=>change({automatic:e.target.checked})}/></label>
  {value.automatic&&<>
   <label>规则时区<input aria-label="重复时区" value={value.timeZone} disabled={disabled} maxLength={100} onChange={e=>change({timeZone:e.target.value})}/></label>
   <label>每日重置时间<input type="time" aria-label="重复重置时间" value={value.reset} disabled={disabled} onChange={e=>change({reset:e.target.value})}/></label>
   {frequency!=='completion'&&<label>错过日期<V3Select aria-label="重复漏执行策略" value={value.miss} disabled={disabled} onValueChange={value=>change({miss:value==='skip'?'skip':'keep'})}><V3Option value="keep">补齐遗漏实例</V3Option><V3Option value="skip">跳过历史，只生成当前周期</V3Option></V3Select></label>}
   <small>联网同步后由服务端生成，离线期间不会假定后台服务仍在运行。补齐策略从规则开始日期逐批处理。</small>
  </>}
  {frequency!=='completion'&&<><label>排除日期<input type="date" aria-label="重复排除日期" value={exclusion} disabled={disabled} onChange={e=>setExclusion(e.target.value)}/></label>
   <button type="button" className="secondary" disabled={disabled||!civilDay(exclusion)||value.excludedDays.includes(exclusion)||value.excludedDays.length>=100} onClick={()=>{change({excludedDays:[...value.excludedDays,exclusion].sort()});setExclusion('')}}>添加排除日期</button>
   {value.excludedDays.map(d=><div key={d} className="v3-actions"><span>{d}</span><button type="button" className="secondary" disabled={disabled} onClick={()=>change({excludedDays:value.excludedDays.filter(x=>x!==d)})}>移除排除 {d}</button></div>)}
   <small>排除只阻止尚未生成的实例，不删除历史任务。</small>
  </>}
 </div>
}

// A single date exclusion is an existing series.edit, not an instance deletion.
// The caller must use the displayed series revision and view fence.
export function skipFixedOccurrence(row:import('../../../core/v3/contracts.ts').SeriesRow,day:string):import('../../../core/v3/contracts.ts').Command{
 if(row.archived||row.frequency==='completion'||row.options?.automatic)throw Error('manual-fixed-series-required');
 if(!civilDay(day)||!occursOn(row,day))throw Error('invalid-occurrence-date');
 const options=row.options??defaultRecurrenceOptions();
 if(options.excludedDays.length>=100)throw Error('series-exclusion-limit');
 const {id,listId,frequency,interval,startsOn,endsOn,title,notes,priority,archived,revision}=row;
 return {type:'series.edit',id,baseRevision:revision,listId,frequency,interval,startsOn,endsOn,title,notes,priority,archived,options:{...options,excludedDays:[...options.excludedDays,day].sort()}};
}
