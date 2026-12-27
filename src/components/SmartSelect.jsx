import {useOverlayParentOpen} from '../design-system/overlay-scope.js';
import {useFieldControl} from '../design-system/FieldFeedback.jsx';
import {useTransientPopover,popoverGeometry,useAnchoredPopoverMotion} from "../design-system/popover.js";
import React,{useRef,useState} from 'react';
import * as Select from '@radix-ui/react-select';
import {Check,ChevronDown,ChevronUp} from 'lucide-react';

// When a scroll arrow appears, Radix scrolls the focused option back into
// view. Release an option the user has scrolled away from, keeping keyboard
// focus inside the list. Visible options retain normal arrow-key navigation.
function keepScrollPosition({currentTarget:viewport}){
 const active=viewport.ownerDocument.activeElement;
 if(!viewport.contains(active)||active?.getAttribute('role')!=='option')return;
 const edge=viewport.getBoundingClientRect(),box=active.getBoundingClientRect();
 if(box.top<edge.top-1||box.bottom>edge.bottom+1){
  viewport.closest('[role=listbox]')?.focus({preventScroll:true});
 }
}

// Declarative options are consumed by SmartSelect, never rendered as native options.
export function SelectOption(){return null}
const encode=value=>'v:'+String(value??'');
export function SmartSelect({value,onValueChange,children,disabled=false,'aria-label':label,'aria-labelledby':labelledBy,className='',id,triggerContent}){
 const feedback=useFieldControl(),parentOpen=useOverlayParentOpen();
 const options=React.Children.toArray(children).filter(React.isValidElement);
 const selected=options.find(o=>String(o.props.value??'')===String(value??''));
 const placeholder=selected?.props.disabled&&String(value??'')==='';
 const [open,setOpen]=useState(false),escaped=useRef(false);
 const motion=useAnchoredPopoverMotion({highlight:true});
 useTransientPopover(open,()=>setOpen(false));
 return <Select.Root value={selected&&!placeholder?encode(value):''} onValueChange={v=>onValueChange?.(v.slice(2))} disabled={disabled} open={open} onOpenChange={next=>{if(next)escaped.current=false;setOpen(next)}}>
  <Select.Trigger {...motion.trigger} {...feedback} id={id??feedback.id} className={'smart-select-trigger '+className} aria-label={label} aria-labelledby={labelledBy} data-value={String(value??'')}>
   <Select.Value placeholder={selected?.props.children??'请选择'}>{triggerContent}</Select.Value><Select.Icon asChild><ChevronDown className="smart-select-chevron" size={15}/></Select.Icon>
  </Select.Trigger>
  <Select.Portal><Select.Content {...motion.content} onEscapeKeyDown={()=>{escaped.current=true}} onCloseAutoFocus={e=>{
    // Radix restores focus asynchronously. Do not steal an intentional
    // next focus (for example a number input already being edited).
    const active=document.activeElement;
    if(!parentOpen){e.preventDefault();escaped.current=false;return}
    if(!escaped.current&&active?.isConnected&&active.matches('input:not([type=hidden]),textarea,[contenteditable=true]'))e.preventDefault();
    escaped.current=false;
   }} className="smart-select-content" position="popper" sideOffset={popoverGeometry.sideOffset} collisionPadding={popoverGeometry.collisionPadding}>
   <Select.ScrollUpButton className="smart-select-scroll"><ChevronUp size={16}/></Select.ScrollUpButton>
   <Select.Viewport className="smart-select-viewport" onScrollCapture={keepScrollPosition}>{options.map(o=><Select.Item key={encode(o.props.value)} value={encode(o.props.value)} disabled={o.props.disabled} className="smart-select-option" data-option-value={String(o.props.value??'')}>
    <Select.ItemText>{o.props.children}</Select.ItemText><Select.ItemIndicator className="smart-select-check"><Check size={16}/></Select.ItemIndicator>
   </Select.Item>)}</Select.Viewport>
   <Select.ScrollDownButton className="smart-select-scroll"><ChevronDown size={16}/></Select.ScrollDownButton>
  </Select.Content></Select.Portal>
 </Select.Root>
}
