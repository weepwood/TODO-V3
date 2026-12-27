import {useEffect,useRef,useState} from 'react';
import type {EntityId,HabitRow,ListRow} from '../../../core/v3/contracts.ts';
import type {TaskView} from '../../../core/v3/task-query.ts';
import type {FocusSnapshot} from '../../tasks/v3/focus-preferences.ts';
import type {HabitDay} from './phone-habit.ts';

type Root='today'|'lists'|'calendar'|'more';
export type Screen={name:Root|'settings'|'habits'|'upcoming'|'search'|'completed'}|{name:'focus';taskId?:EntityId}|{name:'collection';title:string;view:TaskView;list?:ListRow};
export type Layer={kind:'focus-duration';snapshot:FocusSnapshot}|{kind:'habit-editor';row?:HabitRow}|{kind:'habit-entry';entry:HabitDay}|{kind:'list-editor';row?:ListRow}|{kind:'focus-picker'}|{kind:'capture'}|{kind:'move';id:EntityId}|{kind:'detail';id:EntityId};
type Route={screen:Screen;layer?:Layer};
type Entry={route:Route;opener?:HTMLElement};

// Store only ephemeral navigation positions in the browser. Task IDs, text
// and drafts stay in this session, never in URLs or persisted history state.
export function usePhoneNavigation(){
 const [session]=useState(()=>crypto.randomUUID());
 const [route,render]=useState<Route>({screen:{name:'today'}});
 const stack=useRef<Entry[]>([{route}]),position=useRef(0),leaving=useRef(false);
 const guard=useRef({dirty:false,busy:false});
 const permit=()=>!guard.current.busy&&(!guard.current.dirty||window.confirm('放弃还没保存的内容？'));
 const state=(index:number)=>({...history.state,todoPhone:{session,index}});
 useEffect(()=>{
  history.replaceState(state(0),'');
  const pop=(event:PopStateEvent)=>{
   const authorized=leaving.current;leaving.current=false;
   const target=event.state?.todoPhone;
   const index=target?.session===session&&stack.current[target.index]?target.index:0;
   const previous=position.current;
   if(!authorized&&!permit()){
    history.pushState(state(previous),'');
    return;
   }
   const opener=stack.current[previous].opener;
   position.current=index;
   guard.current={dirty:false,busy:false};
   render(stack.current[index].route);
   if(index<previous&&opener)requestAnimationFrame(()=>{if(opener.isConnected)opener.focus({preventScroll:true})});
  };
  const unload=(event:BeforeUnloadEvent)=>{
   if(guard.current.dirty||guard.current.busy){event.preventDefault();event.returnValue=''}
  };
  window.addEventListener('popstate',pop);window.addEventListener('beforeunload',unload);
  return ()=>{window.removeEventListener('popstate',pop);window.removeEventListener('beforeunload',unload)};
 },[session]);
 const navigate=(next:Route,push:boolean)=>{
  if(leaving.current)return;
  if(push){
   const opener=document.activeElement;
   const index=position.current+1;
   history.pushState(state(index),'');
   stack.current.splice(index,Infinity,{route:next,opener:opener instanceof HTMLElement?opener:undefined});
   position.current=index;
  }else stack.current[position.current].route=next;
  guard.current={dirty:false,busy:false};render(next);
 };
 const back=(saved=false)=>{
  if(leaving.current||!position.current||!saved&&!permit())return;
  guard.current={dirty:false,busy:false};leaving.current=true;history.back();
 };
 return {route,guard,back,tab:(name:Root)=>navigate({screen:{name}},false),
  visit:(screen:Screen)=>navigate({screen},true),replace:(screen:Screen)=>navigate({screen},false),
  open:(layer:Layer,replace=false)=>navigate({screen:route.screen,layer},!replace)};
}
export type LeaveGuard=ReturnType<typeof usePhoneNavigation>['guard'];
