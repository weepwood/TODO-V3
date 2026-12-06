import {useEffect} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
export function useFocusCycle(app:V3Application){
 useEffect(()=>{
  let live=true,timer:ReturnType<typeof setTimeout>|undefined,busy=false,again=false;
  const clear=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined};
  const schedule=(ms:number)=>{clear();if(live)timer=setTimeout(()=>void refresh(),ms)};
  const refresh=async()=>{
   clear();if(!live)return;if(busy){again=true;return}
   if(document.visibilityState!=='visible'||!navigator.onLine)return;
   busy=true;
   try{
    const state=await app.focusClockState();if(!live||!state||document.visibilityState!=='visible'||!navigator.onLine)return;
    const remaining=state.due-Date.now();
    if(remaining>0){schedule(Math.min(remaining,60000));return}
    if(remaining< -60000)return;
    try{const advanced=await app.advanceDueFocus();if(live&&!advanced)schedule(1000)}catch{if(live)schedule(1000)}
   }catch{/* closed/invalid host cannot advance a timer */}
   finally{busy=false;if(live&&again){again=false;schedule(0)}}
  };
  const wake=()=>void refresh(),off=app.subscribe(wake);
  document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake);window.addEventListener('online',wake);window.addEventListener('offline',wake);wake();
  return()=>{live=false;clear();off();document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);window.removeEventListener('offline',wake)};
 },[app]);
}
