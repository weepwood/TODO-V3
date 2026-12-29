import {useGlisse} from './design-system/glisse-runtime.jsx';
import {useTouchGesture} from './components/useTouchGesture.js';
import {FeedbackField,FieldMessage} from './design-system/FieldFeedback.jsx';
import {NumberControl} from "./design-system/Controls.jsx";
import {useTransientPopover,popoverGeometry,useAnchoredPopoverMotion,OverlayScope} from "./design-system/popover.js";
import React,{useEffect,useRef,useState,useId,useCallback,useLayoutEffect} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import * as Context from '@radix-ui/react-context-menu';
import {X,MoreHorizontal,ChevronRight,Check} from "lucide-react";
let dialogSequence=0;
const dialogCloseRequests=new WeakMap();
function finishDialogHandoff(node){
 if(!node?.isConnected||node.dataset.state!=='open')return;
 for(const old of document.querySelectorAll('.dialog[data-state=closed],.overlay[data-state=closed]')){
  old.dataset.dialogHandoff='true';for(const a of old.getAnimations?.()||[]){if(a.animationName)try{a.finish()}catch{}}
 }
}
export function Modal({open,onClose,title,children,description,className='',sheet=false,dismissOnOutside=true,onCloseAutoFocus,onExited,onPresented,layout='default'}){
 const parts=layout==='structured'||className.includes('professional-form-dialog')?React.Children.toArray(children):null;
 const footer=parts?.at(-1)?.props?.className==='dialog-actions'?parts.pop():null;
 const structured=layout==='structured'||!!footer;
 const gesture=useTouchGesture({enabled:open&&sheet,kind:'sheet',onAction:onClose});
 const content=useRef(null),order=useRef(0),latest=useRef({open,onClose,onCloseAutoFocus,onExited,onPresented}),origin=useRef(null);latest.current={open,onClose,onCloseAutoFocus,onExited,onPresented};
 const ref=useCallback(node=>{content.current=node;if(node){latest.current.onPresented?.();dialogCloseRequests.set(node,()=>{if(latest.current.open)latest.current.onClose()});order.current=++dialogSequence;node.dataset.dialogOrder=String(order.current);const active=document.activeElement;if(active instanceof HTMLElement&&active!==document.body&&!node.contains(active))origin.current=active;queueMicrotask(()=>finishDialogHandoff(node))}},[]);
 useLayoutEffect(()=>{
  if(!open||!content.current)return;
  // When another dialog takes over, do not leave the old visual surface
  // covering it. Finish only already-closed surfaces, not live ancestors.
  const node=content.current;order.current=++dialogSequence;node.dataset.dialogOrder=String(order.current);
  const finish=()=>finishDialogHandoff(node);
  finish();const frame=requestAnimationFrame(finish);return()=>cancelAnimationFrame(frame);
 },[open]);
 const escape=e=>{
  // Holding Escape after a child Select closes must not dismiss this dialog.
  if(e.repeat){e.preventDefault();return}
  // Radix retains the closing DismissableLayer until Presence finishes.
  // A subsequent deliberate Escape belongs to the next live dialog.
  if(latest.current.open)return;
  e.preventDefault();if(e.isComposing)return;
  const next=[...document.querySelectorAll('.dialog[data-state=open]')].sort((a,b)=>Number(b.dataset.dialogOrder)-Number(a.dataset.dialogOrder))[0];
  if(next)dialogCloseRequests.get(next)?.();
 };
 const closeFocus=e=>{
  const current=latest.current;
  if((current.open&&content.current?.isConnected&&content.current.dataset.state==='open')||[...document.querySelectorAll('.dialog[data-state=open]')].some(n=>Number(n.dataset.dialogOrder)>order.current)){e.preventDefault()}
  else if(current.onCloseAutoFocus)current.onCloseAutoFocus(e);
  else{const target=origin.current,active=document.activeElement;if(target?.isConnected&&!target.closest('[inert],[aria-hidden=true]')&&target.getClientRects().length&&(!active||active===document.body||!active.isConnected)){e.preventDefault();target.focus({preventScroll:true})}}
  if(!current.open)current.onExited?.();
 };
 return <Dialog.Root open={open} onOpenChange={v=>!v&&onClose()}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content ref={ref} inert={!open||undefined} aria-hidden={!open||undefined} onPointerDownOutside={dismissOnOutside?undefined:e=>e.preventDefault()} onCloseAutoFocus={closeFocus} onEscapeKeyDown={escape} className={'dialog '+className+(structured?' structured-dialog':'')} style={sheet?{'--sheet-drag':gesture.offset+'px','--gesture-release':gesture.release+'px'}:undefined} data-dialog-layout={layout==='structured'?'structured':undefined} data-sheet={sheet||undefined} data-sheet-dragging={sheet&&gesture.phase==='dragging'||undefined} {...(!description?{'aria-describedby':undefined}:{})}>{sheet&&<div className="sheet-grabber" aria-hidden="true" {...gesture.handlers}><span/></div>}<div className="dialog-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="icon-button" aria-label="关闭"><X size={18}/></Dialog.Close></div>{description&&<Dialog.Description className="dialog-description">{description}</Dialog.Description>}<OverlayScope open={open}>{structured?<><div className="dialog-body">{parts}</div>{footer}</>:children}</OverlayScope></Dialog.Content></Dialog.Portal></Dialog.Root>
}
function MotionSubmenu({api:Api,item,content}){
 const motion=useAnchoredPopoverMotion({highlight:true});
 return <Api.Sub><Api.SubTrigger {...motion.trigger} className="dropdown-item menu-action" disabled={item.disabled}>{content}<ChevronRight className="menu-action-arrow" size={14}/></Api.SubTrigger><Api.Portal><Api.SubContent {...motion.content} className="dropdown menu-action-sub" sideOffset={5} collisionPadding={12}><MenuItems api={Api} items={item.items}/></Api.SubContent></Api.Portal></Api.Sub>;
}
// Shared menu descriptors: plain actions, labelled groups, and real Radix submenus.
function MenuItems({api:Api,items}){
 return items.map((item,i)=>{
  const Icon=item.icon,content=<>{Icon&&<Icon size={16} aria-hidden="true" data-priority={item.priority}/>}<span className="menu-action-label">{item.label}</span>{item.checked&&<Check className="menu-action-check" size={14} aria-hidden="true"/>}</>;
  if(item.separator)return <Api.Separator key={i} className="dropdown-separator"/>;
  if(item.group)return <Api.Group key={i} className="menu-action-group"><Api.Label className="menu-action-heading">{item.group}</Api.Label><div className={item.quick?'menu-quick-grid':''} data-columns={item.quick?item.items.length:undefined}><MenuItems api={Api} items={item.items}/></div></Api.Group>;
  if(item.items)return <MotionSubmenu key={i} api={Api} item={item} content={content}/>;
  if(!item.icon&&item.checked===undefined)return <Api.Item key={i} className={'dropdown-item '+(item.danger?'danger':'')} disabled={item.disabled} onSelect={item.run}>{item.label}</Api.Item>;
  return <Api.Item key={i} className={'dropdown-item menu-action '+(item.danger?'danger':'')} data-checked={item.checked||undefined} aria-current={item.current?'page':undefined} disabled={item.disabled} onSelect={item.run} aria-label={typeof item.label==='string'?item.label:undefined} title={item.tooltip||(typeof item.label==='string'?item.label:undefined)}>{content}</Api.Item>;
 });
}
export function Menu({items,trigger,open,onOpenChange,onCloseAutoFocus,className=''}){
 const [local,setLocal]=useState(false),shown=open??local,change=onOpenChange??setLocal;
 const motion=useAnchoredPopoverMotion({highlight:true});
 useTransientPopover(shown,()=>change(false));
 return <Dropdown.Root open={shown} onOpenChange={change}><Dropdown.Trigger {...motion.trigger} asChild>{trigger||<button className="icon-button" aria-label="更多操作"><MoreHorizontal size={18}/></button>}</Dropdown.Trigger><Dropdown.Portal><Dropdown.Content {...motion.content} className={'dropdown '+className} onCloseAutoFocus={onCloseAutoFocus} {...popoverGeometry}><MenuItems api={Dropdown} items={items}/></Dropdown.Content></Dropdown.Portal></Dropdown.Root>
}
export function Empty({title='暂无任务',hint='添加一项任务开始吧。',Icon,action}){return <div className="empty">{Icon&&<div className="empty-icon" aria-hidden="true"><Icon size={28}/></div>}<h3>{title}</h3>{hint&&<p>{hint}</p>}{action&&<div className="empty-action">{action}</div>}</div>}
export function Field({label,children,...feedback}){if(Object.keys(feedback).length)return <FeedbackField label={label} {...feedback}>{children}</FeedbackField>;return <label className="field"><span>{label}</span>{children}</label>}

export function ContextMenu({items,children,disabled=false,className=''}){const [open,setOpen]=useState(false);const motion=useAnchoredPopoverMotion({highlight:true,context:true});useTransientPopover(open,()=>setOpen(false));return <Context.Root open={open} onOpenChange={setOpen}><Context.Trigger {...motion.trigger} asChild disabled={disabled}>{children}</Context.Trigger><Context.Portal><Context.Content {...motion.content} className={'dropdown '+className} collisionPadding={12}><MenuItems api={Context} items={items}/></Context.Content></Context.Portal></Context.Root>}

export function ActionButton({variant='secondary',compact=false,icon:Icon,children,className='',type='button',...props}){
 const {library,density,compactLayout,flat}=useGlisse();
 const classes=[variant,compact?'compact':'',className].filter(Boolean).join(' ');
 const Button=library?.Button;
 // Native submit/disabled behavior and existing consumer class names remain intact.
 if(Button&&!flat&&(variant==='primary'||variant==='secondary')){
  return <Button {...props} type={type} className={classes+' todo-glass-action'} variant={variant==='primary'?'filled':'glass'} data-glisse-refraction="off" size={compactLayout?'lg':compact||density==='compact'?'sm':density==='relaxed'?'lg':'md'} icon={Icon?<Icon aria-hidden="true"/>:undefined}>{children}</Button>;
 }
 return <button type={type} className={classes} {...props}>{Icon&&<Icon size={16} aria-hidden="true"/>}{children}</button>
}
export function InlineTitle({value,onCommit,onClose,caret=null}){
 const [draft,setDraft]=useState(value),[error,setError]=useState('');const initial=useRef(value),input=useRef(null),done=useRef(false),errorId=useId();
 useEffect(()=>{const el=input.current;if(!el)return;el.focus({preventScroll:true});if(caret===null)el.select();else el.setSelectionRange(caret,caret)},[]);
 function cancel(restoreFocus=true){if(done.current)return;done.current=true;onClose(restoreFocus)}
 function save(restoreFocus=true){
  if(done.current)return;
  const title=(input.current?.value??draft).trim();
  if(!title||value!==initial.current){if(!restoreFocus){cancel(false);return}setError(!title?'标题不能为空':'标题已发生变化，请取消后重新编辑');return}
  done.current=true;if(title===initial.current)onClose(restoreFocus);else onCommit(title,initial.current,restoreFocus);
 }
 return <form className="inline-title-editor" onSubmit={e=>{e.preventDefault();save()}} onClick={e=>e.stopPropagation()}>
 <input ref={input} aria-label="行内任务标题" value={draft} onChange={e=>{setDraft(e.target.value);setError('')}} aria-invalid={!!error} aria-describedby={error?errorId:undefined} onBlur={()=>save(false)} onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229){if(e.key==='Enter')e.preventDefault();return}if(e.key==='Enter'){e.preventDefault();e.stopPropagation();save()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel()}}}/>
 <FieldMessage id={errorId} error={error}/>
 </form>
}

export function NumberField({label,value,min,max,onCommit,unit}){
 const [draft,setDraft]=useState(String(value)),[editing,setEditing]=useState(false),original=useRef(value);
 useEffect(()=>{if(!editing)setDraft(String(value))},[value,editing]);
 function commit(){setEditing(false);if(value!==original.current||!draft.trim()||!Number.isFinite(Number(draft))){setDraft(String(value));return}const next=Math.max(min,Math.min(max,Math.round(Number(draft))));setDraft(String(next));if(next!==value)onCommit(next)}
 function step(delta){const current=editing&&value===original.current&&draft.trim()&&Number.isFinite(Number(draft))?Number(draft):value;const next=Math.max(min,Math.min(max,Math.round(current)+delta));original.current=next;setEditing(false);setDraft(String(next));if(next!==value)onCommit(next)}
 return <NumberControl label={label} min={min} max={max} unit={unit} minusDisabled={value<=min} plusDisabled={value>=max} onStep={step} onStepPointerDown={e=>e.preventDefault()} inputProps={{value:draft,onFocus:()=>{original.current=value;setEditing(true)},onChange:e=>setDraft(e.target.value),onBlur:commit,onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();original.current=NaN;setDraft(String(value));e.currentTarget.blur()}}}}/>
}
