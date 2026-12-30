import {taskListMotion,taskListPath,sampleTaskListPath,taskRowsCross,motion} from '../design-system/motion.js';
import {useLayoutEffect,useRef} from 'react';

// Layout coordinates deliberately exclude WAAPI translate, scroll and dnd-kit
// transform. Never use a virtualized or actively sortable row as a baseline.
function layoutPosition(node){
 let x=0,y=0;
 for(let el=node;el;el=el.offsetParent){x+=el.offsetLeft;y+=el.offsetTop}
 return {x,y};
}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const supported=()=>typeof Element.prototype.animate==='function'&&typeof CSS!=='undefined'&&typeof CSS.supports==='function'&&CSS.supports('translate','0 1px');
function snapshot(host,scope,order,layoutKey){
 const rows=[...host.querySelectorAll('.task-row[data-row-id]')];
 if(rows.length>taskListMotion.limit||rows.some(row=>row.dataset.dragging==='true'||(row.style.transform&&row.style.transform!=='none')))return null;
 const origin=layoutPosition(host);
 return {host,scope,order,layoutKey,width:host.clientWidth,positions:new Map(rows.map(row=>{
  const {x,y}=layoutPosition(row),title=row.querySelector('.task-title-text'),check=row.querySelector('.task-check');
  return [row.dataset.rowId,{row,x:x-origin.x,y:y-origin.y,w:row.offsetWidth,h:row.offsetHeight,title:title?.textContent,check:check?.textContent}];
 }))};
}
function visible(host,p,dy=0){return p.y+dy+p.h>host.scrollTop&&p.y+dy<host.scrollTop+host.clientHeight}
function geometryChanged(a,b){
 return !a||!b||a.width!==b.width||a.positions.size!==b.positions.size||[...b.positions].some(([id,p])=>{const q=a.positions.get(id);return !q||q.x!==p.x||q.y!==p.y||q.w!==p.w||q.h!==p.h});
}
// An exiting row is a decorative, noninteractive shell, not a cloned task.
// It has no task IDs, buttons, form fields, DOM text, or accessibility actions.
function exitVisual(host,p,offset,opacity,completed){
 if(!p.title||!visible(host,p,offset))return null;
 const base=host.getBoundingClientRect(),layer=document.createElement('div'),visual=document.createElement('div');
 layer.setAttribute('aria-hidden','true');layer.inert=true;layer.className='task-list-exit-layer';
 Object.assign(layer.style,{left:base.left+host.clientLeft+'px',top:base.top+host.clientTop+'px',width:host.clientWidth+'px',height:host.clientHeight+'px'});
 visual.className='task-list-exit-visual';visual.dataset.exitTitle=p.title;visual.dataset.exitCheck=completed?'✓':p.check||'';
 const x=p.x-host.scrollLeft,y=p.y-host.scrollTop+offset;
 const style=getComputedStyle(host);
 Object.assign(visual.style,{left:x+'px',top:y+'px',width:p.w+'px',height:p.h+'px',color:style.color,fontSize:style.fontSize,fontFamily:style.fontFamily,borderColor:style.getPropertyValue('--line'),backgroundColor:style.getPropertyValue(completed?'--card':'--bg')});
 layer.append(visual);document.body.append(layer);
 try{const animation=visual.animate([{opacity,translate:'0 0px'},{opacity:0,translate:'0 -5px'}],{duration:taskListMotion.exit,easing:motion.ease,fill:'both'});return {layer,visual,animation,y}}catch{layer.remove();return null}
}
export function useTaskListMotion(container,{scope,order,enabled,layoutKey,visibleIds,completedExit}){
 const previous=useRef(null),running=useRef(new Map()),exits=useRef(new Map());
 const stopRows=()=>{for(const {animation} of running.current.values()){animation.onfinish=null;animation.cancel()}running.current.clear()};
 const removeExit=id=>{const item=exits.current.get(id);if(!item)return;exits.current.delete(id);item.animation.onfinish=null;item.animation.cancel();item.layer.remove()};
 const stopExits=()=>{for(const id of exits.current.keys())removeExit(id)};
 const stop=()=>{stopRows();stopExits()};
 useLayoutEffect(()=>{
  const host=container.current;
  if(!host||!enabled||reduced()||!supported()){stop();previous.current=null;return}
  const old=previous.current,next=snapshot(host,scope,order,layoutKey);previous.current=next;
  if(next)next.visibleIds=new Set(visibleIds);
  if(!next||!old||old.host!==host||old.scope!==scope||old.width!==next.width||old.layoutKey!==layoutKey){stop();return}
  if(old.order===order){if(geometryChanged(old,next))stop();return}
  // Translating live controls through each other lets a neighboring row
  // intercept a tap. Commit swaps in place before the next paint.
  if(taskRowsCross(old.positions,next.positions)){stop();return}
  const offsets=new Map();
  for(const [id,{animation,path,opacity}] of running.current){
   const time=animation.currentTime,state=sampleTaskListPath(path,time);
   const progress=Math.min(1,Math.max(0,(Number.isFinite(time)?time:0)/path.duration)*2);
   offsets.set(id,{...state,opacity:opacity+(1-opacity)*progress});
  }
  stopRows();
  const removed=[...old.positions].filter(([id,p])=>!next.positions.has(id)&&!next.visibleIds.has(id)&&visible(host,p,offsets.get(id)?.offset||0));
  // Large group changes still reflow the remaining rows, without a pile of ghosts.
  if(removed.length<=taskListMotion.maxExits)for(const [id,p] of removed){
   if(exits.current.size>=taskListMotion.maxExits)break;
   // A pending row can leave Today for many reasons. Paint a check only
   // after a successful local completion, never on a delete or reschedule.
   const state=offsets.get(id),item=exitVisual(host,p,state?.offset||0,state?.opacity??1,completedExit?.current===id);
   if(item){exits.current.set(id,item);item.animation.onfinish=()=>{if(exits.current.get(id)===item)removeExit(id)}}
  }
  for(const [id,p] of next.positions){
   const before=old.positions.get(id),state=offsets.get(id),ghost=exits.current.get(id);
   const entering=!before&&!old.visibleIds?.has(id);
   let delta=before?before.y-p.y+(state?.offset||0):entering?6:0,opacity=before?(state?.opacity??1):entering?.25:1;
   if(ghost){delta=ghost.visual.getBoundingClientRect().top-host.getBoundingClientRect().top-host.clientTop+host.scrollTop-p.y;opacity=Number(getComputedStyle(ghost.visual).opacity);removeExit(id)}
   if(!visible(host,p)&&(!before||!visible(host,before,state?.offset||0)))continue;
   if(Math.abs(delta)>taskListMotion.maxDistance)continue;
   if(p.row.contains(document.activeElement))opacity=1;
   if(Math.abs(delta)<2&&opacity>=.99)continue;
   const path=taskListPath(delta,state?.velocity||0);if(!path)continue;
   const duration=before||ghost?path.duration:taskListMotion.enter;
   const actualPath={...path,duration};
   const frames=path.positions.map((y,i)=>({offset:i/(path.positions.length-1),translate:'0 '+y+'px',...(opacity<.99?{opacity:opacity+(1-opacity)*Math.min(1,i/(path.positions.length-1)*2)}:{})}));
   try{const animation=p.row.animate(frames,{duration,easing:'linear'});running.current.set(id,{animation,path:actualPath,opacity});animation.onfinish=()=>{if(running.current.get(id)?.animation===animation)running.current.delete(id)}}catch{/* Unsupported engine: committed DOM is already final. */}
  }
 });
 useLayoutEffect(()=>{
  const host=container.current;if(!host||!enabled)return;
  const refresh=()=>{const p=previous.current;if(!p||p.host!==host)return;const next=snapshot(host,p.scope,p.order,p.layoutKey);if(next)next.visibleIds=p.visibleIds;if(geometryChanged(p,next)){stop();previous.current=reduced()?null:next}};
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(refresh):null;
  observer?.observe(host);for(const p of previous.current?.positions.values()||[])observer?.observe(p.row);
  const scroll=()=>stopExits(),resize=()=>{stopExits();refresh()};host.addEventListener('scroll',scroll,{passive:true});window.addEventListener('resize',resize);
  return()=>{observer?.disconnect();host.removeEventListener('scroll',scroll);window.removeEventListener('resize',resize)};
 },[container,scope,order,enabled,layoutKey]);
 useLayoutEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  const change=()=>{stop();previous.current=null};
  if(media.addEventListener)media.addEventListener('change',change);else media.addListener(change);
  return()=>{if(media.removeEventListener)media.removeEventListener('change',change);else media.removeListener(change);stop();previous.current=null};
 },[]);
}
