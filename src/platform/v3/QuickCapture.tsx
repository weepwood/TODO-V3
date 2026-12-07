import {V3Select,V3Option} from '../../components/TypedSelect.ts';
import {captureTaskCommand} from '../../features/tasks/v3/task-defaults.ts';
import type {UiPreferences} from '../../features/tasks/v3/ui-preferences.ts';
import type {Command} from '../../core/v3/contracts.ts';
import {dayKey} from '../../core/civil-date.ts';
import {useEffect,useState,useRef} from 'react';
import {listen} from '@tauri-apps/api/event';
import {desktopNative} from '../runtime.js';
import type {AccountHost} from '../../services/v3/account-host.ts';
import type {EntityId} from '../../core/v3/contracts.ts';
import {uuid} from '../../core/v3/contracts.ts';
import {Modal} from '../../ui.jsx';
export function QuickCapture({host,hideTrigger=false,openSignal=0,preferences}:{host:AccountHost;hideTrigger?:boolean;openSignal?:number;preferences:UiPreferences}){
 const [opened,setOpened]=useState(false),[title,setTitle]=useState(''),[list,setList]=useState<EntityId|null>(null),[lists,setLists]=useState<Awaited<ReturnType<typeof host.app.listCatalog>>>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(openSignal>0)setOpened(true)},[openSignal]);
 const busyRef=useRef(false),request=useRef<ReturnType<typeof makeRequest>|null>(null);
 function makeRequest(target:EntityId,content:string){const command:Command=captureTaskCommand(preferences,target,dayKey(),uuid(crypto.randomUUID(),'entity'),content,()=>uuid(crypto.randomUUID(),'entity'));return {id:uuid(crypto.randomUUID(),'operation'),command}}
 useEffect(()=>{if(!desktopNative)return;let active=true,unlisten:(()=>void)|undefined;void listen('todo-quick-add',()=>{if(active)setOpened(true)}).then(fn=>{if(active)unlisten=fn;else fn()});return()=>{active=false;unlisten?.()}},[]);
 useEffect(()=>{if(!opened)return;let active=true;host.app.listCatalog('list',100).then(rows=>{if(active){setLists(rows);setList(old=>old&&rows.some(r=>r.id===old)?old:rows[0]?.id??null)}}).catch(e=>{if(active)setError(String(e))});return()=>{active=false}},[host,opened]);
 const submit=async()=>{if(busyRef.current||!list||!title.trim())return;busyRef.current=true;setBusy(true);setError('');
  try{const r=request.current??=makeRequest(list,title.trim());await host.app.capture(r.command,r.id);setTitle('');request.current=null;setOpened(false)}
  catch(e){setError(String(e))}
  finally{busyRef.current=false;setBusy(false)}
 };
 const close=()=>{if(!busy&&(!title.trim()||window.confirm('放弃尚未保存的录入草稿？'))){setOpened(false);setTitle('');request.current=null}};
 return <>{!hideTrigger&&<button className="secondary" onClick={()=>setOpened(true)} disabled={busy}>快捷录入</button>}<Modal open={opened} onClose={close} title="快捷录入" description={undefined} onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}><form className="v3-form" aria-label="快捷录入" onSubmit={e=>{e.preventDefault();void submit()}}>
  <label>任务<input autoFocus aria-label="快捷任务标题" maxLength={1000} value={title} disabled={busy} onChange={e=>{request.current=null;setTitle(e.target.value)}}/></label>
  <label>清单<V3Select aria-label="快捷任务清单" value={list??''} disabled={busy} onValueChange={value=>{request.current=null;setList(uuid(value,'entity'))}}>{lists.filter(r=>r.kind==='list').map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
  {error&&<p role="alert">{error}</p>}<div className="v3-actions"><button className="primary" disabled={busy||!title.trim()||!list}>保存快捷任务</button><button type="button" className="secondary" disabled={busy} onClick={close}>关闭快捷录入</button></div>
 </form></Modal></>
}
