import {useDialogPresence} from '../design-system/useDialogPresence.js';
import React,{useRef,useState} from 'react';
import {SlidersHorizontal} from 'lucide-react';
import {Modal} from '../ui.jsx';
import {Segmented,CheckInput} from '../design-system/Controls.jsx';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {CALENDAR_LAYER_COLORS,CALENDAR_LIST_COLORS,CALENDAR_EVENT_LIMITS,normalizeCalendarDisplay} from '../core/calendar-display.js';

export function CalendarDisplaySettings({value,available,compact,onSave,listColors=CALENDAR_LIST_COLORS}){
 const [draft,setDraft]=useState(null),[shown,setShown]=useState(false),[error,setError]=useState(''),trigger=useRef(null);const presence=useDialogPresence(shown);
 const open=()=>{setDraft(normalizeCalendarDisplay(value));setError('');setShown(true)};
 const close=()=>setShown(false);
 const patch=p=>setDraft(v=>normalizeCalendarDisplay({...v,...p}));
 const color=(key,v)=>patch({colors:{...draft.colors,[key]:v}});
 return <><button ref={trigger} type="button" className="secondary compact calendar-display-trigger" aria-haspopup="dialog" onClick={open}><SlidersHorizontal size={14}/>显示配置</button>
 {draft&&presence.present&&<Modal open={shown} onExited={presence.onExited} title="日历显示配置" className="task-period-dialog calendar-display-dialog" sheet={compact} dismissOnOutside={false} onClose={close} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}>
 <div className="calendar-display-form">
 <div className="calendar-display-field"><strong>事件密度</strong><Segmented label="日历显示密度" value={draft.density} onValueChange={density=>patch({density})} options={[{value:'compact',label:'紧凑'},{value:'standard',label:'标准'},{value:'comfortable',label:'宽松'}]}/><small>调整全天事件行距，不改变定时任务的时间刻度。</small></div>
 <div className="calendar-display-field"><strong>每日日程显示上限</strong><SmartSelect aria-label="每日日程显示上限" value={String(draft.dayMaxEvents)} onValueChange={v=>patch({dayMaxEvents:Number(v)})}>{CALENDAR_EVENT_LIMITS.map(n=><SelectOption key={n} value={String(n)}>{n} 项</SelectOption>)}</SmartSelect><small>适用于月历及周、日视图的全天区域，超出时通过更多入口查看。</small></div>
 <div className="calendar-display-field"><strong>事件标题</strong><Segmented label="日历事件标题" value={draft.titleMode} onValueChange={titleMode=>patch({titleMode})} options={[{value:'single',label:'单行省略'},{value:'wrap',label:'最多两行'}]}/><small>仅调整全天事件；定时事件保持原布局。</small></div>
 <label className="custom-field-choice"><CheckInput checked={draft.legend} onChange={e=>patch({legend:e.target.checked})}/>显示图层图例</label>
 <div className="calendar-display-field"><strong>图层颜色</strong><small>默认沿用清单或原图层颜色；覆盖仅影响日历，不改变清单配色。</small>
 <div className="calendar-color-list">{available.map(([key,label])=><div className="calendar-color-row" key={key}><label><input type="color" aria-label={label+'颜色'} value={draft.colors[key]||CALENDAR_LAYER_COLORS[key]} onChange={e=>color(key,e.target.value)}/><span>{label}<small>{draft.colors[key]|| (listColors.has(key)?'跟随清单':'默认颜色')}</small></span></label><button className="secondary compact" type="button" disabled={!draft.colors[key]} aria-label={'恢复'+label+'默认颜色'} onClick={()=>color(key,null)}>恢复默认</button></div>)}</div></div>
 <div className="calendar-display-preview" data-calendar-density={draft.density} data-calendar-title={draft.titleMode} aria-label="事件显示预览"><small>显示预览</small>{[['task','项目任务 · 计划安排'],['completed','完成 · 整理项目文档'],['habit','习惯 · 阅读'],['focus','专注 25 分钟 · 技术学习']].map(([key,label])=><div key={key} className="calendar-preview-event" style={{'--preview-color':draft.colors[key]||CALENDAR_LAYER_COLORS[key]}}>{label}</div>)}</div>
 {error&&<p role="alert">{error}</p>}
 <div className="dialog-actions"><button className="secondary" type="button" onClick={()=>{setDraft(normalizeCalendarDisplay(null));setError('')}}>恢复全部默认</button><button className="secondary" type="button" onClick={close}>取消</button><button className="primary" type="button" onClick={()=>{if(onSave(draft))close();else setError('保存失败，原配置未改变。')}}>保存显示配置</button></div>
 </div></Modal>}</>;
}
export function CalendarLayerLegend({items}){
 if(!items.length)return null;
 return <div className="calendar-layer-legend" role="group" aria-label="日历图层图例">{items.map(item=><span key={item.key} data-legend-layer={item.key}><i aria-hidden="true" data-follows-list={item.followsList||undefined} style={{'--legend-color':item.color}}/>{item.label}{item.followsList&&<small>（清单色）</small>}</span>)}</div>;
}

// Shared controlled presentation. Callers own the query and persistence.
export function CalendarLayerOptions({available,layers,onChange,className='',label='日历图层选项'}){
 return <div className={className} role="group" aria-label={label}>{available.map(([key,name])=><label className="custom-field-choice" key={key}><CheckInput checked={!!layers[key]} onChange={e=>onChange(key,e.target.checked)}/>{name}</label>)}</div>;
}
