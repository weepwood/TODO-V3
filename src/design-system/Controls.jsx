import {useGlisse} from './glisse-runtime.jsx';
import {useFieldControl} from './FieldFeedback.jsx';
import {placeSelectionIndicator} from './motion.js';
import React,{useLayoutEffect,useRef} from 'react';
import {Search,X,Minus,Plus,Flag,Inbox,Layers,FolderOpen,Circle,Clock,CheckCircle2,SkipForward,Trash2} from 'lucide-react';

// Preserve native input semantics; these are controlled visual primitives.
export function SearchField({value,onValueChange,className='',inputRef,clearLabel='清除搜索内容',disabled=false,...props}){
 const feedback=useFieldControl();
 return <div className={'shared-search '+className} data-disabled={disabled||undefined} data-invalid={feedback['aria-invalid']||props['aria-invalid']||undefined}><Search size={16} aria-hidden="true"/><input {...feedback} {...props} disabled={disabled} ref={inputRef} value={value} onChange={e=>onValueChange(e.target.value)}/>{value&&<button type="button" className="icon-button search-clear" aria-label={clearLabel} disabled={disabled} onClick={()=>{if(!disabled)onValueChange('')}}><X size={15}/></button>}</div>
}
export function CheckInput({className='',...props}){return <input {...props} type="checkbox" className={'shared-check '+className}/>}
export function RadioInput({className='',...props}){return <input {...props} type="radio" className={'shared-radio '+className}/>}
export function Switch({checked,onCheckedChange,className='',...props}){
 const {library,compactLayout,flat}=useGlisse();
 const GlassSwitch=library?.Switch;
 if(GlassSwitch&&!compactLayout&&!flat)return <GlassSwitch {...props} checked={checked} onCheckedChange={onCheckedChange} className={'todo-glass-switch '+className}/>;
 return <button {...props} type="button" role="switch" aria-checked={checked} className={'shared-switch '+className} onClick={()=>onCheckedChange(!checked)}><span aria-hidden="true"/></button>
}
// A decorative shared indicator follows the actual selected button. Native
// buttons retain their semantic state and focus. Geometry is read only on
// selection and resize; the browser interpolates from its current position.
function ContinuousSegment({options,value,onValueChange,className,label,...props}){
 const root=useRef(null),indicator=useRef(null);
 useLayoutEffect(()=>{
  const el=root.current,lens=indicator.current;
  const measure=()=>{
   const button=el.querySelector(':scope > button[aria-pressed=true]');
   if(!button||!el.clientWidth||!el.clientHeight||!button.clientWidth||!button.clientHeight||el.closest('[hidden],[inert]')||getComputedStyle(el).visibility==='hidden'){delete el.dataset.selectionReady;return}
   const r=el.getBoundingClientRect(),b=button.getBoundingClientRect();
   placeSelectionIndicator(el,lens,'selectionReady',{x:b.left-r.left-el.clientLeft+el.scrollLeft,y:b.top-r.top-el.clientTop+el.scrollTop,w:b.width,h:b.height});
  };
  measure();
  const observer=new ResizeObserver(measure);observer.observe(el);
  for(const button of el.querySelectorAll(':scope > button'))observer.observe(button);
  return()=>observer.disconnect();
 },[value,options]);
 return <div {...props} ref={root} className={'shared-segment continuous-segment '+className} aria-label={label} role="group"><span ref={indicator} className="continuous-segment-indicator" aria-hidden="true"/>{options.map(o=><button type="button" key={o.value} aria-pressed={value===o.value} disabled={o.disabled} className={value===o.value?'chosen':''} onClick={()=>onValueChange(o.value)}>{o.label}</button>)}</div>;
}
export function Segmented({options,value,onValueChange,multiple=false,continuous=false,className='',label,as:Container='div',...props}){
 const {library,compactLayout,density,flat}=useGlisse();
 const GlassSegment=library?.SegmentedControl;
 // The library accepts only string, enabled single-select options. Preserve
 // navigation, multi-select, long labels and custom item content as native buttons.
 const eligible=Container==='div'&&!multiple&&!compactLayout&&!flat&&options.length>=2&&options.length<=4&&options.every(o=>typeof o.value==='string'&&typeof o.label==='string'&&o.label.length<=8&&!o.disabled)&&options.some(o=>o.value===value);
 if(GlassSegment&&eligible)return <div className={'shared-segment todo-glass-segment '+className}><GlassSegment {...props} aria-label={label} items={options.map(({value,label})=>({value,label}))} value={value} onValueChange={onValueChange} size={density==='compact'?'sm':density==='relaxed'?'lg':'md'} data-glisse-refraction="off"/></div>;
 if(continuous&&!multiple&&Container==='div')return <ContinuousSegment {...props} options={options} value={value} onValueChange={onValueChange} className={className} label={label}/>;
 return <Container {...props} className={'shared-segment '+className} aria-label={label} role={Container==='nav'?undefined:'group'}>{options.map(o=>{const active=multiple?value.includes(o.value):value===o.value;return <button type="button" key={o.value} aria-pressed={active} disabled={o.disabled} className={active?'chosen':''} onClick={()=>onValueChange(multiple?(active?value.filter(x=>x!==o.value):[...value,o.value]):o.value)}>{o.label}</button>})}</Container>
}
// Draft mode intentionally retains invalid/empty input until the enclosing form validates.
export function NumberControl({label,min,max,unit,disabled=false,minusDisabled,plusDisabled,onStep,inputProps={},onStepPointerDown}){
 const feedback=useFieldControl();
 return <div className="number-control" data-invalid={feedback['aria-invalid']||undefined} data-unit={unit||undefined}><button type="button" className="number-step" aria-label={label+'减少'} disabled={disabled||minusDisabled} onPointerDown={onStepPointerDown} onClick={()=>onStep(-1)}><Minus size={14}/></button><div className="number-value"><input {...feedback} {...inputProps} className="number-field" type="number" inputMode="numeric" step="1" min={min} max={max} aria-label={label} disabled={disabled}/>{unit&&<span className="number-unit" aria-hidden="true">{unit}</span>}</div><button type="button" className="number-step" aria-label={label+'增加'} disabled={disabled||plusDisabled} onPointerDown={onStepPointerDown} onClick={()=>onStep(1)}><Plus size={14}/></button></div>
}
export function DraftNumberField({label,value,onValueChange,min,max,unit,disabled=false}){
 const numeric=String(value).trim()!==''&&Number.isFinite(Number(value)),number=numeric?Number(value):min;
 const step=d=>onValueChange(String(Math.max(min,Math.min(max,Math.round(number)+d))));
 return <NumberControl label={label} min={min} max={max} unit={unit} disabled={disabled} minusDisabled={numeric&&number<=min} plusDisabled={numeric&&number>=max} onStep={step} inputProps={{value,onChange:e=>onValueChange(e.target.value)}}/>;
}
export const priorityNames=['无优先级','低优先级','中优先级','高优先级'];
export function DetailValue({icon:Icon,children,priority,status,color}){
 return <span className="detail-fact-value" data-priority={priority} data-status={status} data-list-color={color||undefined} style={color?{'--list-icon-color':color}:undefined}><Icon size={15} aria-hidden="true"/><span>{children}</span></span>
}
export const PriorityValue=({value})=><DetailValue icon={Flag} priority={value}>{priorityNames[value]}</DetailValue>;
export const ListValue=({list})=><DetailValue icon={list?.id==='inbox'?Inbox:Layers} color={list?.color}>{list?.name||'未归属'}</DetailValue>;
export const GroupValue=({group})=><DetailValue icon={FolderOpen}>{group?.name||'未分组'}</DetailValue>;
const statusInfo={trash:[Trash2,'回收站'],completed:[CheckCircle2,'已完成'],skipped:[SkipForward,'已跳过'],doing:[Clock,'进行中'],todo:[Circle,'待处理']};
export function StatusValue({status}){const [Icon,label]=statusInfo[status]||statusInfo.todo;return <DetailValue icon={Icon} status={status}>{label}</DetailValue>}
