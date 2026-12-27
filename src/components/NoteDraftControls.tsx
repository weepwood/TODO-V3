import {useMemo,useSyncExternalStore} from 'react';
import {noteTextIssue} from '../core/note-draft.ts';
import type {LocalPreference} from '../core/v3/local-preference.ts';
import {createNoteDraftStore} from './note-draft-store.ts';

interface Props {
 storage:LocalPreference;taskId:string;original:string;draft:string;
 stale:boolean;open:boolean;maxLength?:number;invalid:boolean;onRestore:(value:string)=>void;
}
export function NoteDraftControls({storage,taskId,original,draft,stale,open,maxLength,invalid,onRestore}:Props){
 const store=useMemo(()=>createNoteDraftStore(storage,taskId,maxLength),[storage,taskId,maxLength]);
 const invalidBase=useMemo(()=>!!noteTextIssue(original,maxLength),[original,maxLength]);
 const state=useSyncExternalStore(store.subscribe,store.snapshot);
 const {saved,error,busy,message}=state;
 const blocked=!open||busy||!!error;
 const old=saved&&saved.base!==original;
 function restore(){
  if(stale||blocked)return;
  const value=store.restore(state,original,draft,confirm);
  if(value!==null)onRestore(value);
 }
 return <div className="workspace-actions note-local-draft" aria-busy={busy}>
  <button type="button" className="secondary compact"
   disabled={blocked||draft===original||invalid||invalidBase||(!old&&saved?.text===draft)}
   onClick={()=>void store.save(state,original,draft,confirm)}>本机保留草稿</button>
  {saved&&<>
   <small className="muted">保留于 {new Date(saved.at).toLocaleString()}</small>
   <button type="button" className="secondary compact" disabled={blocked||!!old||stale} onClick={restore}>恢复本机草稿</button>
   <button type="button" className="text-link" disabled={blocked} onClick={()=>void store.clear(state,confirm)}>清除本机草稿</button>
   {(old||saved.text!==draft)&&<details>
    <summary>{old?'旧草稿（只读，不覆盖当前备注）':'查看已保留的草稿'}</summary>
    <textarea readOnly aria-label={old?'旧备注草稿':'已保留的备注草稿'} value={saved.text}/>
   </details>}
  </>}
  {error&&<><small role="alert">{error}</small><button type="button" className="secondary compact" disabled={!open||busy} onClick={store.reload}>重新读取草稿</button></>}
  {invalidBase&&<small role="status">原备注超出范围，请先应用修正后的内容再保留草稿。</small>}
  {message&&<small role="status">{message}</small>}
 </div>
}
