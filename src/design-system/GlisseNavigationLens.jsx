import {useLayoutEffect,useRef,useState} from 'react';
import {useGlisse} from './glisse-runtime.jsx';
import {advanceSpring} from './glisse-spring.js';

// Decorative only; native buttons keep focus, roles and all click handlers.
// No DOM sampling of task content, no continuously running idle animation.
export function GlisseNavigationLens({activeKey,sidebar=false}){
 const lens=useRef(null),motion=useRef(null);
 const {library,flat}=useGlisse(),Glass=library?.Glass;
 const [settled,setSettled]=useState(false);
 useLayoutEffect(()=>{
  const node=lens.current,rail=node.parentElement;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const state=motion.current??={position:null,velocity:[0,0,0,0],target:null,frame:0,last:0};
  const paint=()=>{
   const [x,y,w,h]=state.position;
   node.style.transform=`translate3d(${x}px,${y}px,0)`;
   node.style.width=`${Math.max(0,w)}px`;node.style.height=`${Math.max(0,h)}px`;
   rail.dataset.glisseLensReady='true';
  };
  const stop=()=>{cancelAnimationFrame(state.frame);state.frame=0;state.last=0};
  const step=now=>{
   state.frame=0;
   const dt=state.last?Math.min((now-state.last)/1000,.05):1/60;state.last=now;
   let settled=true;
   for(let i=0;i<4;i++){
    const [p,v]=advanceSpring(state.position[i],state.velocity[i],state.target[i],dt);
    state.position[i]=p;state.velocity[i]=v;settled&&=p===state.target[i]&&v===0;
   }
   paint();
   if(!settled)state.frame=requestAnimationFrame(step);else {state.last=0;setSettled(true)};
  };
  const measure=()=>{
   const button=sidebar?rail.querySelector('.nav-row[aria-current=page]'):rail.querySelector(':scope > button.active');
   if(!button||button.closest('[inert],[hidden]')||!button.clientWidth){stop();delete rail.dataset.glisseLensReady;state.position=null;setSettled(false);return}
   const r=rail.getBoundingClientRect(),b=button.getBoundingClientRect();
   const target=[b.left-r.left-rail.clientLeft+rail.scrollLeft,b.top-r.top-rail.clientTop+rail.scrollTop,b.width,b.height];
   if(!state.position||reduced.matches){
    stop();state.target=target;state.position=[...target];state.velocity.fill(0);paint();setSettled(true);return;
   }
   if(state.target?.every((v,i)=>Math.abs(v-target[i])<.1)){
    paint();
    if(!state.frame&&state.position.some((v,i)=>v!==state.target[i]||state.velocity[i]!==0))state.frame=requestAnimationFrame(step);
    return;
   }
   setSettled(false);
   state.target=target;
   if(!state.frame)state.frame=requestAnimationFrame(step);
  };
  measure();
  const observer=new ResizeObserver(measure);observer.observe(rail);
  for(const button of rail.querySelectorAll(':scope > button'))observer.observe(button);
  const changes=new MutationObserver(measure);
  if(sidebar){
   changes.observe(rail,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-current','inert','data-open']});
   rail.addEventListener('todo-disclosure-settled',measure);
  }
  reduced.addEventListener('change',measure);
  return()=>{changes.disconnect();rail.removeEventListener('todo-disclosure-settled',measure);observer.disconnect();reduced.removeEventListener('change',measure);stop();delete rail.dataset.glisseLensReady};
 },[activeKey,sidebar]);
 return <div ref={lens} className="todo-glisse-nav-lens" aria-hidden="true">{Glass&&!flat&&settled&&<Glass variant="clear" className="todo-glisse-nav-optic" aria-hidden="true"/>}</div>;
}
