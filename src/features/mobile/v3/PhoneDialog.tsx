import {useLayoutEffect,useRef,type ReactNode} from 'react';

// The native top layer keeps the hidden workspace out of the focus order.
// visualViewport handles browsers where the keyboard only resizes the visual
// viewport. This changes available height, never the choice of presentation.
export function PhoneDialog({title,sheet=false,back,children}:{title:string;sheet?:boolean;back:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{
  const node=ref.current!,viewport=window.visualViewport;
  const fit=()=>{
   if(!viewport||viewport.scale!==1)return;
   node.style.setProperty('--phone-height',viewport.height+'px');
   node.style.setProperty('--phone-top',viewport.offsetTop+'px');
  };
  fit();node.showModal();
  node.querySelector<HTMLElement>('[data-initial-focus]')?.focus({preventScroll:true});
  viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);
  return ()=>{
   viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit);node.close();
  };
 },[]);
 return <dialog ref={ref} aria-label={title} className={'phone-dialog'+(sheet?' phone-sheet':'')}
  onCancel={event=>{event.preventDefault();back()}}
  onClick={event=>{if(sheet&&event.target===event.currentTarget)back()}}>
  {children}
 </dialog>;
}
