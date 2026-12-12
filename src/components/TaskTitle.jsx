import React,{useLayoutEffect,useRef} from 'react';
// Preserve controlled editing and existing save semantics; resize only the field.
export function TaskTitle({value,readOnly,onChange,onBlur=undefined,onFocus=undefined,maxLength=/** @type {number|undefined} */ (undefined)}){
 const ref=useRef(null);
 const fit=()=>{
  const node=ref.current;if(!node||!node.offsetWidth)return;
  node.style.height='0px';
  const style=getComputedStyle(node);
  const border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
  node.style.height=Math.min(180,node.scrollHeight+border)+'px';
  node.style.overflowY=node.scrollHeight>node.clientHeight?'auto':'hidden';
 };
 useLayoutEffect(fit,[value]);
 useLayoutEffect(()=>{
  const node=ref.current;if(!node)return;
  let width=node.offsetWidth,frame=0;
  // The fitted height changes the observed box. Do not write it from inside
  // ResizeObserver delivery (WebKit can report a loop on rapid hide/show).
  const observer=new ResizeObserver(()=>{
   const next=node.offsetWidth;
   if(next===width)return;
   width=next;
   if(frame)cancelAnimationFrame(frame);
   frame=next?requestAnimationFrame(()=>{frame=0;fit()}):0;
  });
  observer.observe(node);return()=>{observer.disconnect();if(frame)cancelAnimationFrame(frame)}
 },[]);
 return <textarea data-detail-shared="title" ref={ref} className="task-title-editor" aria-label="任务标题" rows={1} maxLength={maxLength} value={value} readOnly={readOnly} onChange={onChange} onBlur={onBlur} onFocus={onFocus}/>;
}
