import {useEffect,useRef,useState} from 'react';
import {gestureAxis,gestureAction,resumeGestureOffset} from '../core/touch-gesture.js';
const idle={offset:0,phase:'idle',release:0};
export function useTouchGesture({enabled=true,kind='row',onAction,onHold,onTap,onStart}){
 const active=useRef(null),timer=useRef(null),frame=useRef(null),pending=useRef(idle),quarantine=useRef(false),suppressUntil=useRef(0),[visual,setVisual]=useState(idle);
 const cancelTimer=()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null}};
 const cancelFrame=()=>{if(frame.current!==null){cancelAnimationFrame(frame.current);frame.current=null}};
 const paint=(next,immediate=false)=>{pending.current=next;if(immediate){cancelFrame();setVisual(next);return}if(frame.current===null)frame.current=requestAnimationFrame(()=>{frame.current=null;setVisual(pending.current)})};
 const reset=()=>{cancelTimer();active.current=null;paint(idle,true)};
 const suppress=()=>{suppressUntil.current=Date.now()+700};
 const abort=()=>{suppress();reset()};
 useEffect(()=>()=>{clearTimeout(timer.current);if(frame.current!==null)cancelAnimationFrame(frame.current)},[]);
 // Keep the release position while Radix plays its closed-state animation.
 useEffect(()=>{if(active.current){suppress();quarantine.current=true}cancelTimer();active.current=null;cancelFrame();if(enabled)paint(idle,true)},[enabled]);
 const start=e=>{
  if(e.touches.length!==1||active.current){quarantine.current=true;abort();return}
  // A new touchstart after all previous fingers are lifted is a new gesture.
  // If a second finger remains, it has no touchstart and cannot take over.
  quarantine.current=false;
  if(!enabled||kind!=='row'&&e.target.closest('button,input,textarea,a,[role=button]')){reset();return}
  const target=kind==='row'?e.currentTarget:e.currentTarget.closest(kind==='detail'?'.details':'.dialog');
  const translate=target?getComputedStyle(target).translate.split(' '):[];
  let base=parseFloat(translate[kind==='sheet'?1:0])||0;
  // A detail panel can also be moving through its independent entry transform.
  // Read that visible offset before handing ownership to the touch gesture.
  if(kind==='detail'&&target&&onStart){const transform=getComputedStyle(target).transform;if(transform!=='none'&&typeof DOMMatrixReadOnly==='function'){try{base+=new DOMMatrixReadOnly(transform).m41}catch{}}onStart(target)}
  reset();
  if(Math.abs(base)>.5)paint({offset:base,phase:'dragging',release:0},true);
  // A new valid touch owns its own click; only the preceding gesture's synthetic click is suppressed.
  suppressUntil.current=0;
  const t=e.touches[0],a={id:t.identifier,x:t.clientX,y:t.clientY,axis:null,held:false,moved:false,cancelled:false,base};active.current=a;
  if(onHold&&Math.abs(base)<=.5)timer.current=setTimeout(()=>{if(active.current===a&&!a.axis&&!a.moved){a.held=true;paint({offset:0,phase:'held',release:0},true)}},500);
 };
 const move=e=>{
  const a=active.current;if(quarantine.current)return;
  if(!a)return;
  if(e.touches.length!==1||e.touches[0].identifier!==a.id){quarantine.current=true;abort();return}
  const t=e.touches[0],dx=t.clientX-a.x,dy=t.clientY-a.y;
  if(Math.max(Math.abs(dx),Math.abs(dy))>=8){cancelTimer();if(a.held)a.cancelled=true;a.held=false;a.moved=true}
  if(a.cancelled){paint(idle,true);return}
  a.axis=a.axis||gestureAxis(dx,dy);
  if(a.held)return;
  const offset=a.axis?resumeGestureOffset(a.base,dx,dy,a.axis,kind):a.base;
  paint({offset,phase:offset?'dragging':'idle',release:0});
 };
 const end=e=>{
  const a=active.current;cancelTimer();active.current=null;
  if(quarantine.current){if(e.cancelable)e.preventDefault();suppress();if(!e.touches.length)quarantine.current=false;reset();return}
  if(!a){reset();return}
  if(e.touches.length||e.changedTouches.length!==1||e.changedTouches[0].identifier!==a.id||a.cancelled){if(e.cancelable)e.preventDefault();if(e.touches.length)quarantine.current=true;abort();return}
  const t=e.changedTouches[0],dx=t.clientX-a.x,dy=t.clientY-a.y,axis=a.axis||gestureAxis(dx,dy);
  const distance=Math.max(Math.abs(dx),Math.abs(dy));
  const action=a.held?null:gestureAction(dx,dy,axis,kind),hold=a.held&&!a.moved&&distance<8;
  if(hold||action||a.moved||distance>=8){
   if(e.cancelable)e.preventDefault();suppressUntil.current=Date.now()+700;
  }
  const tap=kind==='row'&&onTap&&!hold&&!action&&!a.moved&&distance<8;
  if(tap){if(e.cancelable)e.preventDefault();suppressUntil.current=Date.now()+700}
  const release=action==='dismiss'?resumeGestureOffset(a.base,dx,dy,axis,kind):0;
  paint({offset:0,phase:release?'dismiss':'idle',release},true);
  if(hold)onHold?.();else if(action)onAction?.(action);else if(tap)onTap(e);
 };
 const cancel=()=>{if(active.current||quarantine.current)suppress();quarantine.current=false;reset()};
 return {...visual,handlers:{onTouchStart:start,onTouchMove:move,onTouchEnd:end,onTouchCancel:cancel},suppressClick:()=>Date.now()<suppressUntil.current};
}
