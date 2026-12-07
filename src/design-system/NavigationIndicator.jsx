import {useLayoutEffect,useRef} from 'react';

// One decorative indicator per navigation surface. The actual button
// remains the source of truth. Fall back to its own selected style during
// layout/drag transitions, or whenever there is no unique visible target.
export function NavigationIndicator({kind}){
 const ref=useRef(null);
 useLayoutEffect(()=>{
  const indicator=ref.current,root=indicator.parentElement;
  const selector=kind==='sidebar'?'button.nav-row[data-view-key][aria-current=page]':':scope > button[aria-pressed=true]';
  const clear=()=>{delete root.dataset.navigationReady};
  const measure=()=>{
   if(!root.clientWidth||!root.clientHeight||root.inert||getComputedStyle(root).visibility==='hidden'||root.querySelector('[data-sidebar-dragging=true],[data-motion-busy=true]')){clear();return}
   const targets=[...root.querySelectorAll(selector)].filter(b=>!b.closest('[inert],[hidden]')&&b.clientWidth&&b.clientHeight&&getComputedStyle(b).visibility==='visible');
   if(targets.length!==1){clear();return}
   const b=targets[0],r=root.getBoundingClientRect(),rect=b.getBoundingClientRect();
   let x=rect.left-r.left-root.clientLeft+root.scrollLeft,y=rect.top-r.top-root.clientTop+root.scrollTop,w=rect.width,h=rect.height;
   if(kind==='sidebar'){
    const marker=getComputedStyle(b,'::before');
    w=parseFloat(marker.width);h=parseFloat(marker.height);
    const inset=parseFloat(marker.insetInlineStart);
    if(!Number.isFinite(w+h+inset)||w<=0||h<=0){clear();return}
    x+=getComputedStyle(b).direction==='rtl'?rect.width-inset-w:inset;
    y+=(rect.height-h)/2;
   }
   indicator.style.transform='translate3d('+x+'px,'+y+'px,0)';
   indicator.style.width=w+'px';indicator.style.height=h+'px';
   root.dataset.navigationReady='true';
  };
  const observer=new ResizeObserver(measure);
  const observe=()=>{observer.disconnect();observer.observe(root);for(const node of root.querySelectorAll(kind==='sidebar'?'.sidebar-sections,.sidebar-sort-section,.sidebar-bottom,.sidebar-row':':scope > button'))observer.observe(node)};
  const changes=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'))observe();measure()});
  changes.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-current','aria-pressed','data-sidebar-dragging','data-motion-busy','data-open','inert','hidden']});
  root.addEventListener('todo-disclosure-settled',measure);
  root.addEventListener('transitionend',measure);
  observe();measure();
  return()=>{changes.disconnect();observer.disconnect();root.removeEventListener('todo-disclosure-settled',measure);root.removeEventListener('transitionend',measure);clear()};
 },[kind]);
 return <span ref={ref} className={'navigation-indicator navigation-indicator-'+kind} aria-hidden="true"/>;
}
