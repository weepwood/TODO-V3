import {useLayoutEffect,useRef} from 'react';
import {detailMotion,detailMotionDuration,detailSharedFrames,motion} from '../design-system/motion.js';

export const detailCloseDuration=compact=>detailMotionAvailable()?detailMotionDuration('close',compact):motion.exit;
export const detailMotionAvailable=()=>typeof Element.prototype.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
const rect=node=>{const r=node.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
const intersects=(a,b)=>a.w>0&&a.h>0&&a.x+a.w>b.x&&a.x<b.x+b.w&&a.y+a.h>b.y&&a.y<b.y+b.h;
const viewport=()=>({x:0,y:0,w:innerWidth,h:innerHeight});
function readPart(node,kind,allowOffscreen=false){
 if(!node)return null;const r=rect(node);if(!allowOffscreen&&!intersects(r,viewport()))return null;
 const s=getComputedStyle(node);if(s.visibility==='hidden'||s.display==='none')return null;
 const text=kind==='title'?(node.value??node.textContent).split('\n')[0].slice(0,512):node.textContent;
 if(kind==='title'&&!text)return null;
 // The title editor fills the available width; animate its text, not a
 // stretched replica of the entire input rectangle.
 if(kind==='title'){
  const px=parseFloat(s.paddingLeft)||0,py=parseFloat(s.paddingTop)||0,line=parseFloat(s.lineHeight)||parseFloat(s.fontSize)*1.4;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(ctx){ctx.font=s.font||`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;const measured=ctx.measureText(text.split('\n')[0]).width;r.x+=px;r.y+=py;r.w=Math.max(1,Math.min(r.w-px-(parseFloat(s.paddingRight)||0),measured+2));r.h=Math.max(1,Math.min(r.h-py,line))}
 }
 return {rect:r,text,kind,font:s.font,fontFamily:s.fontFamily,fontSize:s.fontSize,fontWeight:s.fontWeight,lineHeight:s.lineHeight,letterSpacing:s.letterSpacing,color:s.color,border:s.border,borderRadius:s.borderRadius,background:s.backgroundColor,opacity:1};
}
function readPair(root,allowOffscreen=false){return root?{title:readPart(root.querySelector('[data-detail-shared=title]'),'title',allowOffscreen),check:readPart(root.querySelector('[data-detail-shared=check]'),'check',allowOffscreen)}:null}
function rowFor(host,id){
 if(!host||!id)return null;const row=[...host.querySelectorAll('.task-row[data-row-id]')].find(el=>el.dataset.rowId===id);
 if(!row||row.dataset.dragging==='true'||row.querySelector('.inline-title-editor'))return null;
 const bounds=rect(row),scrollHost=row.closest('.virtual-task-list')||host;if(!intersects(bounds,rect(scrollHost))||!intersects(bounds,rect(host))||!intersects(bounds,viewport()))return null;
 return row;
}
function detailFor(panel,id){const node=panel?.querySelector('[data-detail-task-id]');return node?.dataset.detailTaskId===id?node:null}
function createGhost(part,to,layer,duration){
 if(!part||!to)return null;const frames=detailSharedFrames(part.rect,to.rect,part.opacity);if(!frames)return null;
 const node=document.createElement('div');node.className='detail-shared-part';node.dataset.sharedPart=part.kind;node.textContent=part.text||'';
 const {x,y,w,h}=part.rect;
 Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',font:part.font,fontFamily:part.fontFamily,fontSize:part.fontSize,fontWeight:part.fontWeight,lineHeight:part.lineHeight,letterSpacing:part.letterSpacing,color:part.color,...(part.kind==='check'?{border:part.border,borderRadius:part.borderRadius,backgroundColor:part.background}: {})});
 layer.append(node);try{return {node,part,animation:node.animate(frames,{duration,easing:detailMotion.ease,fill:'both'})}}catch{node.remove();return null}
}
// No input is cloned or hidden. The moving visual is decorative and fades
// into the real, immediately actionable controls; the panel remains unscaled.
export function useDetailMotion(container,{id,visible,closing,compact,scope}){
 const request=useRef(null),panelMotion=useRef(null),shared=useRef(null),origin=useRef(null),last=useRef(null),observer=useRef(null),timeout=useRef(null),propertiesMotion=useRef(null);
 function clearWait(){observer.current?.disconnect();observer.current=null;clearTimeout(timeout.current);timeout.current=null}
 function stopShared(){clearWait();propertiesMotion.current?.cancel();propertiesMotion.current=null;const current=shared.current;shared.current=null;if(current){for(const p of current.parts){p.animation.onfinish=null;p.animation.cancel()}current.layer.remove()}}
 function stopPanel(){const p=panelMotion.current;panelMotion.current=null;if(p){p.animation.onfinish=null;p.animation.cancel()}}
 function currentPair(tid){const current=shared.current;if(!current||current.id!==tid)return null;const out={};for(const p of current.parts){if(!p.node.isConnected)continue;const opacity=Number(getComputedStyle(p.node).opacity);if(opacity>.04)out[p.part.kind]={...p.part,rect:rect(p.node),opacity}}return out.title||out.check?out:null}
 function prepare(kind,tid,fromRow=false){
  const panel=document.querySelector('.details'),prior=panel?{node:panel,rect:rect(panel),opacity:Number(getComputedStyle(panel).opacity)}:null;
  const row=rowFor(container.current,tid),same=origin.current?.id===tid&&origin.current?.scope===scope;
  const source=kind==='close'?(same&&row?(currentPair(tid)||readPair(detailFor(panel,tid))):null):(fromRow&&row?(currentPair(tid)||readPair(row)):null);
  // Only explicit row-originated opens may animate back to that row.
  if(kind!=='close')origin.current=fromRow&&row?{id:tid,scope}:null;
  request.current={kind,id:tid,scope,compact,prior,source,at:performance.now()};
 }
 function runShared(req,panel,finalRect,duration){
  if(!req.source||!req.id)return;
  const tryStart=()=>{
   if(performance.now()-req.at>180)return false;
   const dest=req.kind==='close'?rowFor(container.current,req.id):detailFor(panel,req.id);
   if(!dest)return false;
   const pair=readPair(dest,req.kind!=='close');
   // The destination lies in the panel's final layout, even if the panel is
   // currently translated. Offscreen source/target falls back to plain motion.
   if(req.kind!=='close'){
    const now=rect(panel),dx=finalRect.x-now.x,dy=finalRect.y-now.y;
    for(const part of Object.values(pair||{}))if(part){part.rect.x+=dx;part.rect.y+=dy}
   }
   if(!pair)return false;for(const key of ['title','check'])if(pair[key]&&!intersects(pair[key].rect,viewport()))pair[key]=null;
   if(!Object.values(pair).some(Boolean))return false;
   const layer=document.createElement('div');layer.className='detail-shared-layer';layer.setAttribute('aria-hidden','true');layer.inert=true;document.body.append(layer);
   const parts=['title','check'].map(k=>createGhost(req.source[k],pair[k],layer,duration)).filter(Boolean);
   if(!parts.length){layer.remove();return true}
   const entry={id:req.id,layer,parts};shared.current=entry;
   if(req.kind!=='close'){const stack=panel.querySelector('.detail-section-stack');if(stack&&!stack.contains(document.activeElement)){try{const a=stack.animate([{opacity:.75},{opacity:1}],{duration:req.compact?detailMotion.propertiesMobile:detailMotion.properties,easing:detailMotion.ease});propertiesMotion.current=a;a.onfinish=()=>{if(propertiesMotion.current===a)propertiesMotion.current=null}}catch{}}}
   for(const p of parts)p.animation.onfinish=()=>{if(shared.current!==entry)return;p.animation.cancel();p.node.remove();if(!layer.childElementCount)stopShared()};
   return true;
  };
  if(tryStart()||req.kind==='close'||typeof MutationObserver!=='function')return;
  observer.current=new MutationObserver(()=>{if(tryStart())clearWait()});observer.current.observe(panel,{childList:true,subtree:true});timeout.current=setTimeout(clearWait,160);
 }
 useLayoutEffect(()=>{
  const panel=document.querySelector('.details'),prev=last.current;last.current={id,visible,closing,compact,scope,panel};
  const req=request.current;request.current=null;
  const scopeChanged=prev&&(prev.scope!==scope||prev.compact!==compact);
  if(scopeChanged||!visible||!panel||!detailMotionAvailable()){
   stopShared();stopPanel();if(panel&&!closing)delete panel.dataset.detailMotionManaged;if(scopeChanged||!visible)origin.current=null;return;
  }
  if(!req||req.scope!==scope||req.id!==id||req.compact!==compact){
   if(origin.current?.id===id&&!rowFor(container.current,id)){stopShared();origin.current=null}
   if(prev&&(prev.id!==id||prev.panel!==panel)){stopShared();stopPanel();origin.current=null}
   return;
  }
  if((req.kind==='close')!==closing)return;
  stopShared();stopPanel();
  // Override only the existing CSS entry/exit animation on this mounted panel.
  // Keep translate (the independent touch-gesture property) untouched.
  panel.dataset.detailMotionManaged='true';
  // The shell may have a CSS grid track transition from zero width. Finish
  // only that transition before measuring the open target; otherwise its
  // temporary collapsed track can give a zero-width title. Other shell
  // transitions and interactive resizing remain under their existing owner.
  if(!compact&&req.kind!=='close'&&!prev?.visible){
   const shell=panel.closest('.app');if(shell){void shell.offsetWidth;for(const a of shell.getAnimations())if(a.transitionProperty==='grid-template-columns'){try{a.finish()}catch{}}}
  }
  const finalRect=rect(panel),kind=req.kind,duration=detailMotionDuration(kind,compact);
  const prior=req.prior?.node===panel?req.prior:null;
  const start=prior?prior.rect.x-finalRect.x:compact?finalRect.w:8;
  const end=kind==='close'?(compact?finalRect.w:8):0;
  const opacity=prior?prior.opacity:compact?1:.6,endOpacity=kind==='close'&&!compact?0:1;
  if(Math.abs(start-end)>.5||Math.abs(opacity-endOpacity)>.02){
   try{const animation=panel.animate([{transform:`translateX(${start}px)`,opacity},{transform:`translateX(${end}px)`,opacity:endOpacity}],{duration,easing:detailMotion.ease,fill:'both'});const entry={animation,panel};panelMotion.current=entry;animation.onfinish=()=>{if(panelMotion.current!==entry||kind==='close')return;stopPanel()}}catch{delete panel.dataset.detailMotionManaged}
  }
  runShared(req,panel,finalRect,duration);
 });
 useLayoutEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)');const reset=()=>{stopShared();stopPanel();request.current=null;origin.current=null};
  const scroll=e=>{if(e.target===container.current||e.target?.closest?.('.detail-content'))stopShared()};
  const focus=e=>{if(e.target?.closest?.('.details'))stopShared()};
  const pointer=e=>{if(e.target?.closest?.('.panel-handle,.drag-handle,.task-row[data-dragging=true]')){stopShared();stopPanel()}};
  window.addEventListener('resize',reset);document.addEventListener('scroll',scroll,true);document.addEventListener('focusin',focus,true);document.addEventListener('pointerdown',pointer,true);
  const preferenceChange=()=>{if(media.matches)reset()};
  if(media.addEventListener)media.addEventListener('change',preferenceChange);else media.addListener(preferenceChange);
  return()=>{window.removeEventListener('resize',reset);document.removeEventListener('scroll',scroll,true);document.removeEventListener('focusin',focus,true);document.removeEventListener('pointerdown',pointer,true);if(media.removeEventListener)media.removeEventListener('change',preferenceChange);else media.removeListener(preferenceChange);reset()};
 },[container]);
 return {prepare,interruptTouch:panel=>{stopShared();stopPanel();if(panel)panel.dataset.detailMotionManaged='true'}};
}
