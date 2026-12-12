import {useSyncExternalStore} from 'react';

// Appearance projects the resolved profile onto the root, including material overrides.
const listeners=new Set();
let observer;
function subscribe(refresh){
 listeners.add(refresh);
 if(!observer){
  observer=new MutationObserver(()=>{for(const listener of listeners)listener()});
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-visual-profile']});
 }
 return ()=>{
  listeners.delete(refresh);
  if(!listeners.size){observer?.disconnect();observer=undefined}
 };
}
const studio=()=>document.documentElement.dataset.visualProfile==='studio';
const off=()=>false;
const ignore=()=>()=>{};
export function useStudioProfile(enabled){
 return useSyncExternalStore(enabled?subscribe:ignore,enabled?studio:off,off);
}
