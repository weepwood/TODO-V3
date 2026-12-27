import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {validText,TASK_NOTES_LIMIT} from '../../../core/v3/contracts.ts';
import type {Cursor,TaskFields,TaskRow,TaskTiming} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from './ui-preferences.ts';
import {draftFromTask,draftStatus,persistDraft,sameDraft,type TaskDraft} from './task-draft.ts';
import {taskEditFingerprint} from './task-intents.ts';

type Options={
 app:V3Application;
 task:TaskRow;
 version:Cursor;
 preferences:UiPreferences;
 run:(work:()=>Promise<unknown>)=>Promise<boolean>;
 busy:boolean;
 closing:boolean;
 notesExpanded:boolean;
 extensionsDirty:boolean;
 editingPlan:boolean;
 pendingEntry:boolean;
};
type Flight={afterSave?:()=>void};
const modeKey='todo-v3-detail-save-mode';

export function useTaskDraft({app,task,version,preferences,run,busy,closing,notesExpanded,extensionsDirty,editingPlan,pendingEntry}:Options){
 const [draft,setDraft]=useState(()=>draftFromTask(task));
 const [failedDraft,setFailedDraft]=useState<TaskDraft|null>(null);
 const [awaitView,setAwaitView]=useState<Cursor|null>(null);
 const [composing,setComposing]=useState(false);
 const [autoSave,setAutoSave]=useState(()=>{
  try{return preferences.getItem(modeKey)!=='manual'}catch{return true}
 });
 const setSaveMode=()=>{
  try{preferences.setItem(modeKey,autoSave?'manual':'auto')}catch{/* Keep the in-memory preference. */}
  setAutoSave(!autoSave);
 };
 const {base,fields,timing,points,progress}=draft;
 const validNotes=useMemo(()=>validText(fields.notes,TASK_NOTES_LIMIT),[fields.notes]);
 const {dirty,valid:validDraft}=useMemo(()=>draftStatus(draft,validNotes),[draft,validNotes]);
 const failed=failedDraft!==null&&sameDraft(draft,failedDraft);
 const waiting=awaitView!==null&&BigInt(version)<=BigInt(awaitView);
 const changed=useMemo(()=>task!==base&&taskEditFingerprint(task)!==taskEditFingerprint(base),[task,base]);
 // Even a clean draft must stay locked until it adopts the new task.
 // Only a local edit needs a conflict notice and an explicit decision.
 const outdated=!waiting&&changed;
 const stale=outdated&&dirty;
 const blocked=busy||waiting||outdated||task.status!=='pending';
 const otherDraft=pendingEntry||extensionsDirty||notesExpanded||editingPlan;
 const unsaved=dirty||otherDraft;
 const flight=useRef<Flight|null>(null);
 const current=useRef({draft,otherDraft});
 useLayoutEffect(()=>{current.current={draft,otherDraft}},[draft,otherDraft]);
 useLayoutEffect(()=>()=>{flight.current=null},[app,task.id]);

 function reset(row:TaskRow){
  setFailedDraft(null);
  setAwaitView(null);
  setDraft(draftFromTask(row));
 }
 useEffect(()=>{
  if(waiting)return;
  if(awaitView!==null)setAwaitView(null);
  if(!dirty&&outdated)reset(task);
 },[task,dirty,outdated,waiting,awaitView]);

 async function commit(afterSave?:()=>void){
  if(blocked||closing||composing||notesExpanded||!validDraft||!dirty||flight.current)return;
  const request:Flight={afterSave};
  flight.current=request;
  try{
   const ok=await run(async()=>{
    const saved=await persistDraft(app,draft,version);
    if(!saved||flight.current!==request)return;
    setAwaitView(saved.savedAgainst);
    // If an input event arrived during the transition to read-only, only
    // move its base forward. Never replace the user's more recent input.
    setDraft(latest=>latest===draft?draftFromTask(saved.expected):{...latest,base:saved.expected});
   });
   if(flight.current!==request)return;
   setFailedDraft(ok?null:draft);
   if(ok&&request.afterSave&&!current.current.otherDraft){
    const latest=current.current.draft;
    if(latest===draft||!draftStatus(latest).dirty)request.afterSave();
   }
  }finally{
   if(flight.current===request)flight.current=null;
  }
 }

 const canAutoSave=autoSave&&dirty&&!blocked&&!closing&&!composing&&!notesExpanded&&
  !extensionsDirty&&!editingPlan&&validDraft&&!failed;
 useEffect(()=>{
  if(!canAutoSave)return;
  const timer=setTimeout(()=>{void commit()},900);
  return()=>clearTimeout(timer);
 },[canAutoSave,draft,version]);

 function guardLeave(next:()=>void){
  if(flight.current){
   // Bind a close to this write only. A rejection, unmount, or other draft
   // cancels the request. Repeated clicks never enqueue another write.
   if(!otherDraft)flight.current.afterSave??=next;
   return;
  }
  if(canAutoSave&&!pendingEntry){void commit(next);return}
  if(!unsaved||window.confirm('放弃尚未保存的任务编辑？'))next();
 }

 const setFields=(change:(fields:TaskFields)=>TaskFields)=>setDraft(d=>({...d,fields:change(d.fields)}));
 const setTiming=(change:(timing:TaskTiming)=>TaskTiming)=>setDraft(d=>({...d,timing:change(d.timing)}));
 const setPoints=(points:string)=>setDraft(d=>({...d,points}));
 const setProgress=(progress:number|null)=>setDraft(d=>({...d,progress}));
 return {fields,setFields,timing,setTiming,points,setPoints,progress,setProgress,
  autoSave,setSaveMode,composing,setComposing,dirty,unsaved,validDraft,validNotes,failed,
  blocked,waiting,stale,reset,commit,guardLeave};
}
