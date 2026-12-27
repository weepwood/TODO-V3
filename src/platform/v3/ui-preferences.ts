import {replaceIfCurrent,type LocalPreference} from '../../core/v3/local-preference.ts';
import {uuid} from '../../core/v3/contracts.ts';
// Local UI-only state. No legacy domain snapshot keys can be read or written.
const keys=new Set(['todo-panel-layout-v1','todo-detail-density-v1','todo-detail-order-v1','todo-v3-sidebar-v1','todo-v3-detail-save-mode','todo-v3-list-layout-v1','todo-v3-list-presets-v1','todo-v3-task-pins-v1','todo-review-goals-v1','todo-review-goal-history-v1','todo-period-goals-v1','todo-period-snapshots-v1','todo-review-snapshots-v1','todo-command-recent-v1','todo-weekly-hours-v1','todo-planner-preferences-v1','todo-work-hours-presets-v1','todo-board-preferences-v1','todo-matrix-preferences-v1','todo-calendar-display-v1','todo-calendar-layers-v1','todo-project-timeline-v1','todo-shortcuts-v1','todo-v3-task-defaults-v1','todo-v3-focus-cycle-v1','todo-v3-focus-queue-v1']);
export function accountUiPreferences(owner:string,storage:Storage,guard:()=>void=()=>{}):LocalPreference{
 uuid(owner,'account');
 const path=(key:string)=>{
  if(!keys.has(key)&&!/^todo-note-draft-v1:[0-9a-f-]{36}$/.test(key))throw Error('unsupported UI preference');
  if(key.startsWith('todo-note-draft-v1:'))uuid(key.slice('todo-note-draft-v1:'.length),'entity');
  // Never collide with old task draft or other V2 domain data.
  return 'todo-v3-ui:'+owner+':'+key;
 };
 return {
  getItem:key=>storage.getItem(path(key)),
  setItem:(key,value)=>{guard();storage.setItem(path(key),value)},
  removeItem:key=>{guard();storage.removeItem(path(key))},
  subscribe(key,listener){
   const name=path(key);
   if(typeof window==='undefined')return ()=>{};
   const changed=(event:StorageEvent)=>{
    if(event.storageArea===storage&&(event.key===name||event.key===null))listener();
   };
   window.addEventListener('storage',changed);
   return ()=>window.removeEventListener('storage',changed);
  },
  async compareAndSet(key,expected,value){
   const name=path(key);
   const save=()=>{
    guard();
    return replaceIfCurrent(storage,name,expected,value);
   };
   const locks=globalThis.navigator?.locks;
   // Reject through a promise even if the guard or Storage throws synchronously.
   // This also releases the lock on runtimes which retain it after a sync throw.
   return locks?locks.request(name,{mode:'exclusive',ifAvailable:true},async lock=>lock?save():false):save();
  }
 };
}

// Same account-scoped appearance port for the authenticated host and isolated
// synthetic fixtures; it cannot access domain or general preference keys.
export function accountAppearancePreferences(owner:string,storage:Storage,guard:()=>void=()=>{}){
 uuid(owner,'account');
 const path=(key:string)=>{if(key!=='todo-appearance-v1')throw Error('invalid appearance preference');return 'todo-account:'+owner+':'+key};
 return {getItem:(key:string)=>storage.getItem(path(key)),setItem:(key:string,value:string)=>{guard();storage.setItem(path(key),value)}};
}
