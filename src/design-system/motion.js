export const motion={fast:120,popup:180,selection:200,reorder:200,panel:240,exit:140,ease:'cubic-bezier(.2,.75,.25,1)'};

// List-only bounded paths. Samples are linear WAAPI segments; carrying the
// current segment's velocity preserves the direction of an interrupted move.
export const taskListMotion=Object.freeze({limit:80,maxDistance:480,maxExits:4,enter:180,exit:150,min:200,max:340,samples:32});
// Snapshot maps follow DOM order. Only rows present in both snapshots can
// exchange places. Inserts and removals by themselves keep that order.
export function taskRowsCross(before,after){
 const retained=[...before.keys()].filter(id=>after.has(id));
 return [...after.keys()].filter(id=>before.has(id)).some((id,i)=>id!==retained[i]);
}
export function taskListPath(delta,velocity=0){
 const {min,max,samples}=taskListMotion;
 if(!Number.isFinite(delta)||!Number.isFinite(velocity)||Math.abs(delta)>taskListMotion.maxDistance)return null;
 const duration=Math.round(Math.min(max,Math.max(min,200+Math.abs(delta)*.35)));
 // Cubic Hermite displacement: x(0)=delta, x(1)=0, x'(1)=0.
 // Initial speed is limited to bound overshoot on immediate reversals.
 const bound=Math.max(24,Math.abs(delta)*3),slope=Math.max(-bound,Math.min(bound,velocity*duration));
 const positions=Array.from({length:samples+1},(_,i)=>{if(i===samples)return 0;if(i===0)return delta;const t=i/samples;return delta*(2*t**3-3*t*t+1)+slope*(t**3-2*t*t+t)});
 return {duration,positions};
}
export function sampleTaskListPath(path,time){
 const {positions,duration}=path,n=positions.length-1,t=Math.min(n,Math.max(0,(Number.isFinite(time)?time:0)/duration*n));
 if(t===n)return {offset:0,velocity:0};
 const i=Math.floor(t),fraction=t-i,a=positions[i],b=positions[i+1];
 return {offset:a+(b-a)*fraction,velocity:(b-a)*n/duration};
}

// Detail transitions do not change list, popup or general dialog timing.
export const detailMotion=Object.freeze({open:280,openMobile:380,close:220,closeMobile:300,switch:200,switchMobile:240,properties:120,propertiesMobile:160,ease:'cubic-bezier(.2,.8,.2,1)'});
export function detailMotionDuration(kind,compact=false){return kind==='close'?(compact?detailMotion.closeMobile:detailMotion.close):kind==='switch'?(compact?detailMotion.switchMobile:detailMotion.switch):(compact?detailMotion.openMobile:detailMotion.open)}
export function detailSharedFrames(from,to,opacity=1){
 if(!from||!to||![from.x,from.y,from.w,from.h,to.x,to.y,to.w,to.h,opacity].every(Number.isFinite)||Math.min(from.w,from.h,to.w,to.h)<=0)return null;
 const dx=to.x-from.x,dy=to.y-from.y,sx=to.w/from.w,sy=to.h/from.h;
 if(Math.abs(dx)>2400||Math.abs(dy)>1800||sx>12||sy>12||sx<.08||sy<.08)return null;
 return [{offset:0,transform:'translate(0px, 0px) scale(1, 1)',opacity},{offset:.72,transform:`translate(${dx*.95}px, ${dy*.95}px) scale(${1+(sx-1)*.95}, ${1+(sy-1)*.95})`,opacity:opacity*.7},{offset:1,transform:`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,opacity:0}];
}

// Disclosure height changes own layout, not the list FLIP or detail surface.
export const disclosureMotion=Object.freeze({open:220,close:180,openMobile:330,closeMobile:260,fade:120,fadeMobile:160,maxHeight:2400,ease:'cubic-bezier(.2,.75,.25,1)'});
export function disclosureFrames(from,to,chrome=0){
 if(![from,to,chrome].every(Number.isFinite)||Math.min(from,to,chrome)<0||Math.max(from,to)>disclosureMotion.maxHeight||Math.abs(from-to)<1)return null;
 return [{height:Math.max(0,from-chrome)+'px'},{height:Math.max(0,to-chrome)+'px'}];
}
export function disclosureDuration(open,compact){return open?(compact?disclosureMotion.openMobile:disclosureMotion.open):(compact?disclosureMotion.closeMobile:disclosureMotion.close)}

// A recovered indicator has no visible starting point. Snap once before
// revealing it, then let CSS interpolate only between valid visible targets.
// This is deliberately synchronous: a hidden ancestor can reopen mid-frame.
export function placeSelectionIndicator(root,indicator,readyKey,{x,y,w,h}){
 const recover=root.dataset[readyKey]!=='true';
 const previousTransition=indicator.style.transitionProperty;
 if(recover)indicator.style.transitionProperty='none';
 indicator.style.transform='translate3d('+x+'px,'+y+'px,0)';
 indicator.style.width=w+'px';indicator.style.height=h+'px';
 root.dataset[readyKey]='true';
 if(recover){
  // Commit the snapped geometry before restoring the normal transition.
  indicator.getBoundingClientRect();
  indicator.style.transitionProperty=previousTransition;
 }
}
