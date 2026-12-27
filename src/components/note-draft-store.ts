import {replacePreference,type LocalPreference} from '../core/v3/local-preference.ts';
import {createNoteDraft,noteDraftKey,parseNoteDraft,type NoteDraft} from '../core/note-draft.ts';

type State={raw:string|null;saved:NoteDraft|null;owned:boolean;busy:boolean;error:string;message:string};
type Confirm=(message:string)=>boolean;
const conflict='本机草稿已在其他窗口更改或正在保存。请重新读取草稿，当前编辑内容会保留。';
const unreadable='无法读取本机草稿，原记录已保留。请检查本机存储后重试。';

// Never silently adopt another editor's snapshot. In particular, a stale
// "clear" or "restore" must not act on something the user has never seen.
export function createNoteDraftStore(storage:LocalPreference,id:string,maxLength?:number){
 const key=noteDraftKey(id);
 function read():State{
  const initial={busy:false,owned:false,message:'',error:''};
  try{
   const raw=storage.getItem(key);
   return {...initial,raw,saved:parseNoteDraft(raw,maxLength)};
  }catch{
   return {...initial,raw:null,saved:null,error:unreadable};
  }
 }
 let state=read();
 const listeners=new Set<()=>void>();
 function update(patch:Partial<State>){
  state={...state,...patch};
  for(const listener of listeners)listener();
 }
 function fail(error:string){
  update({busy:false,error,message:''});
  return false;
 }
 function current(snapshot:State){
  if(snapshot!==state||state.error||state.busy)return false;
  try{
   return storage.getItem(key)===state.raw||fail(conflict);
  }catch{
   return fail(unreadable);
  }
 }
 function subscribe(listener:()=>void){
  listeners.add(listener);
  const check=()=>{current(state)};
  const off=storage.subscribe?.(key,check);
  check();
  return ()=>{listeners.delete(listener);off?.()};
 }
 function reload(){
  if(!state.busy)update(read());
 }
 async function replace(snapshot:State,saved:NoteDraft|null){
  if(!current(snapshot))return;
  const raw=saved===null?null:JSON.stringify(saved);
  update({busy:true,message:''});
  try{
   if(!await replacePreference(storage,key,snapshot.raw,raw)||storage.getItem(key)!==raw){
    fail(conflict);
    return;
   }
   update({saved,raw,owned:!!saved,busy:false,message:saved?'草稿已保留在当前账号的本机存储':'本机草稿已清除，当前编辑内容未改变。'});
  }catch{
   fail('未能确认本机草稿的更改，请检查本机存储后重新读取。');
  }
 }
 async function save(snapshot:State,base:string,text:string,confirm:Confirm){
  if(!current(snapshot)||text===base)return;
  const {saved,owned}=snapshot;
  if(saved&&saved.base===base&&saved.text===text)return;
  let row:NoteDraft;
  try{row=createNoteDraft(base,text,new Date().toISOString(),maxLength)}
  catch{update({message:'草稿超出保存范围，原记录已保留。'});return}
  if(saved&&saved.base!==base){
   if(!confirm('已有基于旧备注的草稿，确认用当前草稿替换？'))return;
  }else if(saved&&!owned&&!confirm('已有本机草稿，确认用当前编辑内容替换？'))return;
  await replace(snapshot,row);
 }
 async function clear(snapshot:State,confirm:Confirm){
  if(!current(snapshot)||!snapshot.saved||!confirm('清除已保留的本机草稿？当前编辑内容不会改变。'))return;
  await replace(snapshot,null);
 }
 function restore(snapshot:State,base:string,text:string,confirm:Confirm){
  const {saved}=snapshot;
  if(!current(snapshot)||!saved||saved.base!==base)return null;
  if(text!==base&&text!==saved.text&&!confirm('恢复本机草稿会替换当前未应用的编辑内容，确认恢复？'))return null;
  return current(snapshot)?saved.text:null;
 }
 return {subscribe,snapshot:()=>state,reload,save,restore,clear};
}
