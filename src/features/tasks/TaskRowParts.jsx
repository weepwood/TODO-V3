import {useLayoutEffect,useRef} from 'react';
import {ListChecks,Repeat,Square,SquareCheck} from 'lucide-react';
import {isLongPress,longPressDistance} from '../../core/touch-gesture.js';

// A hold can replace the check with a selection toggle before the browser
// synthesizes its click. Guard the row, not just the unmounted button.
function suppressRelease(button){
 const row=button.closest('[data-row-id]')??button;
 const guard=new AbortController(),stop=()=>{guard.abort();clearTimeout(timeout)};
 const timeout=setTimeout(stop,700);
 const options={capture:true,signal:guard.signal};
 document.addEventListener('pointerdown',stop,options);
 document.addEventListener('touchstart',stop,options);
 document.addEventListener('click',event=>{
  if(!row.contains(event.target)||(!event.detail&&!event.pointerType))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  stop();
 },options);
}

// Match the task body's 500 ms / 8 px threshold. No command runs until
// release, so a scroll can still cancel even after the hold threshold.
function useCheckHold(onLongPress){
 const active=useRef(null),action=useRef(onLongPress);
 useLayoutEffect(()=>{action.current=onLongPress});
 const enabled=!!onLongPress;
 useLayoutEffect(()=>()=>active.current?.abort(),[enabled]);
 const begin=event=>{
  if(!onLongPress)return;
  const touch=event.type==='touchstart';
  if(!touch&&(event.button!==0||!event.isPrimary||event.ctrlKey||event.metaKey))return;
  if(!touch&&event.pointerType!=='mouse')event.stopPropagation();
  if(active.current||touch&&event.touches.length!==1)return;
  const button=event.currentTarget,origin=touch?event.touches[0]:event.nativeEvent;
  const started=performance.now(),startedAt=event.nativeEvent.timeStamp,listeners=new AbortController();
  const options={capture:true,signal:listeners.signal};
  let moved=false;
  const point=e=>touch?Array.from(e.changedTouches).find(t=>t.identifier===origin.identifier)
   :e.pointerId===origin.pointerId?e:null;
  const track=p=>{if(Math.max(Math.abs(p.clientX-origin.clientX),Math.abs(p.clientY-origin.clientY))>=longPressDistance)moved=true};
  const cancel=()=>{listeners.abort();active.current=null;suppressRelease(button)};
  active.current={abort:cancel};
  const prefix=touch?'touch':'pointer';
  document.addEventListener(touch?'touchstart':'pointerdown',()=>{moved=true},options);
  document.addEventListener(prefix+'move',e=>{const p=point(e);if(p)track(p)},options);
  document.addEventListener(prefix+'cancel',cancel,options);
  // Element blur during pointer focus transfer is not a lost window.
  window.addEventListener('blur',e=>{if(e.target===window)cancel()},{signal:listeners.signal});
  document.addEventListener(touch?'touchend':'pointerup',e=>{
   const p=point(e);
   if(!p)return;
   track(p);
   listeners.abort();
   active.current=null;
   if(!moved&&!isLongPress(startedAt,e.timeStamp,performance.now()-started))return;
   suppressRelease(button);
   if(!moved&&button.isConnected)action.current?.();
  },options);
 };
 return onLongPress?{
  onPointerDown:begin,onTouchStart:begin,
  onContextMenu:event=>{if(active.current){event.preventDefault();event.stopPropagation()}}
 }:{};
}

export function TaskCompletionButton({priority,status,taskTitle,disabled,title,onClick,onLongPress}){
 const hold=useCheckHold(onLongPress);
 const description=[['','低优先级','中优先级','高优先级'][priority],onLongPress&&'长按选择任务'].filter(Boolean).join('，');
 return <button type="button" {...hold} data-detail-shared="check" className={'task-check p'+priority}
  aria-description={description||undefined}
  disabled={disabled&&!onLongPress} aria-disabled={disabled||undefined} title={title}
  aria-label={(status==='completed'?'取消完成 ':'完成 ')+taskTitle} aria-pressed={status==='completed'}
  onClick={disabled?undefined:onClick}>{status==='completed'?'✓':status==='skipped'?'–':''}</button>
}
export function TaskRowTitle({title,editable=false}){
 return <span data-detail-shared="title" className="task-title-text" data-editable={editable||undefined}>{title||'未命名任务'}</span>
}

export function TaskSelectionButton({phone,title,checked,disabled,toggle}){
 const Icon=checked?SquareCheck:Square;
 return <button type="button" className="multi-toggle" aria-label={'选择 '+title} aria-pressed={checked}
  disabled={disabled} onClick={event=>toggle(event.shiftKey)}>
  {phone?<Icon size={17} aria-hidden="true"/>:checked?'✓':'□'}
 </button>;
}

// Keep the date action outside the title button and before the menu in tab order.
// Compact rows retain direct children so an empty metadata track still collapses.
export function TaskRowMetadata({desktop,phone,schedule,recurring,deadline,alerts,context,labels,origin,duration,checklist,late}){
 const repeat=recurring&&<Repeat size={14} className="muted" role="img" aria-label="重复任务"/>;
 if(desktop)return <>
  <div className="task-row-meta" data-row-layout="desktop">
   {origin}{schedule}{repeat}{checklist}{context}{labels}
  </div>
  <div className="task-row-badges">
   {late&&<span className="task-warning">逾期</span>}{deadline}{alerts}{duration}
  </div>
 </>;
 if(!phone)return <div className="task-row-meta">
  {context}{deadline}{labels}{alerts}{origin}{duration}{repeat}{schedule}
 </div>;
 return <div className="task-row-meta" data-row-layout="phone">
  {alerts}{deadline}{schedule}{repeat}{context}{labels}{origin}{duration}
 </div>;
}

export function TaskChecklistSummary({phone,summary,items}){
 if(summary===null)return <small title="检查项数量超过本页读取预算，请在详情查看">检查项待读取</small>;
 const total=summary?.total??items?.length;
 if(!total)return null;
 const done=summary?.done??items?.filter(item=>item.done).length;
 return <small>{phone&&<ListChecks size={14} aria-hidden="true"/>}{done}/{total} 检查项</small>;
}
