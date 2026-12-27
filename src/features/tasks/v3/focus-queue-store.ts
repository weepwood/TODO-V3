import type {UiPreferences} from './ui-preferences.ts';
import {FOCUS_QUEUE_KEY as key,parseQueue,type Queue} from './focus-queue.ts';

type State={queue:Queue;raw:string|null;error:string;saving:boolean};
const conflict='专注队列已在其他窗口更新或正在保存。本次操作未执行，请重新读取队列。';

// A queue is a single account preference. Keep the original bytes alongside
// the model so stale controls cannot overwrite a peer, even before delivery
// of its storage event. Never replace an unreadable queue with an empty one.
export function createFocusQueueStore(storage:UiPreferences,today:string){
 function read():State{
  try{
   const raw=storage.getItem(key);
   return {raw,queue:parseQueue(raw,today),error:'',saving:false};
  }catch{
   return {raw:null,queue:{date:today,items:[]},error:'无法读取本机专注队列，原有内容已保留。',saving:false};
  }
 }
 let state=read();
 const listeners=new Set<()=>void>();
 function publish(next:State){
  state=next;
  for(const listener of listeners)listener();
 }
 function reload(){
  if(state.saving)return;
  const next=read();
  if(state.raw!==next.raw||state.error!==next.error)publish(next);
 }
 function subscribe(listener:()=>void){
  listeners.add(listener);
  const off=storage.subscribe?.(key,reload);
  reload();
  return ()=>{listeners.delete(listener);off?.()};
 }
 function current(snapshot:State){
  if(state.saving||state.error||snapshot.saving||snapshot.error)return false;
  const next=read();
  if(!next.error&&snapshot.raw===next.raw&&snapshot.raw===state.raw)return true;
  publish({...next,error:next.error||conflict});
  return false;
 }
 async function save(snapshot:State,queue:Queue){
  if(!current(snapshot))return;
  try{
   const raw=JSON.stringify(queue);
   parseQueue(raw,today);
   publish({...snapshot,saving:true});
   let saved:boolean;
   if(storage.compareAndSet)saved=await storage.compareAndSet(key,snapshot.raw,raw);
   else{
    saved=storage.getItem(key)===snapshot.raw;
    if(saved)storage.setItem(key,raw);
   }
   const latest=read();
   publish(saved||latest.error?latest:{...latest,error:conflict});
  }catch{
   const latest=read();
   publish({...latest,error:latest.error||'专注队列未能保存，请检查本机存储后重试。'});
  }
 }
 return {subscribe,snapshot:()=>state,current,save,reload};
}
