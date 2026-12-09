import {V3Select,V3Option} from '../../components/TypedSelect.ts';
import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {desktopNative,mobileNative} from '../runtime.js';
import {requireMobileNotificationPermission} from '../android/notifications.js';
import {startV3Reminders,startV3HabitReminders,startV3Followups} from '../../services/v3/reminder-service.ts';
import {Modal} from '../../ui.jsx';
import {uuid,exact} from '../../core/v3/contracts.ts';
import type {EntityId} from '../../core/v3/contracts.ts';
import type {AccountHost} from '../../services/v3/account-host.ts';
export function PlatformTools({host,hideTrigger=false,openSignal=0}:{host:AccountHost;hideTrigger?:boolean;openSignal?:number}){
 const [opened,setOpened]=useState(false),[notifications,setNotifications]=useState(false),[error,setError]=useState(''),[cli,setCli]=useState<EntityId|null>(null),[list,setList]=useState<EntityId|null>(null),[lists,setLists]=useState<Awaited<ReturnType<typeof host.app.listCatalog>>>([]);
 useEffect(()=>{if(openSignal>0)setOpened(true)},[openSignal]);
 const [history,setHistory]=useState<{host:AccountHost;rows:Awaited<ReturnType<AccountHost['app']['notificationHistory']>>}|null>(null),[historyError,setHistoryError]=useState(''),[historyBusy,setHistoryBusy]=useState(false);
 const [busy,setBusy]=useState(false);const running=useRef<ReturnType<typeof startV3Reminders>|null>(null),polling=useRef(false);
 useEffect(()=>{
  if(!notifications)return;
  const service=startV3Reminders(host.app,async ({reminder,task,identity})=>{
   if(host.native){if(mobileNative)await requireMobileNotificationPermission(invoke);await host.native.invoke('native_v3_notify',{reminderId:reminder.id,identity});return}
   if(typeof Notification==='undefined'||Notification.permission!=='granted')throw Error('浏览器通知权限已撤销');
   const reg=await navigator.serviceWorker?.getRegistration();
   if(reg?.active)await reg.showNotification('TODO',{body:task.title,tag:'todo-v3:'+reminder.id});
   else new Notification('TODO',{body:task.title,tag:'todo-v3:'+reminder.id});
  },setError);
  const habits=startV3HabitReminders(host.app,async ({habit,identity})=>{
   if(host.native){if(mobileNative)await requireMobileNotificationPermission(invoke);await host.native.invoke('native_v3_notify',{reminderId:habit.id,identity});return}
   if(typeof Notification==='undefined'||Notification.permission!=='granted')throw Error('浏览器通知权限已撤销');
   const reg=await navigator.serviceWorker?.getRegistration(),options={body:'习惯提醒：'+habit.name,tag:'todo-v3-habit:'+habit.id};
   if(reg?.active)await reg.showNotification('TODO',options);else new Notification('TODO',options);
  },setError);
  const followups=startV3Followups(host.app,async ({task,identity})=>{
   if(host.native){if(mobileNative)await requireMobileNotificationPermission(invoke);await host.native.invoke('native_v3_notify',{reminderId:task.id,identity});return}
   if(typeof Notification==='undefined'||Notification.permission!=='granted')throw Error('浏览器通知权限已撤销');
   const reg=await navigator.serviceWorker?.getRegistration(),options={body:'待跟进：'+task.title,tag:'todo-v3-followup:'+task.id};
   if(reg?.active)await reg.showNotification('TODO',options);else new Notification('TODO',options);
  },setError);
  const combined={async close(){await Promise.all([service.close(),habits.close(),followups.close()])}};running.current=combined;
  return()=>{running.current=null;void combined.close()}
 },[host,notifications]);
 const enable=async()=>{
  if(busy)return;setBusy(true);setError('');
  try{
   if(notifications){await running.current?.close();setNotifications(false);return}
   if(host.native){if(mobileNative)await requireMobileNotificationPermission(invoke,{request:true})}
   else{if(typeof Notification==='undefined')throw Error('当前浏览器不支持通知');if(await Notification.requestPermission()!=='granted')throw Error('未授予通知权限')}
   setNotifications(true);
  }catch(e){setError(String(e))}finally{setBusy(false)}
 };
 const refreshCli=async()=>{if(!host.native||!desktopNative)return;const state=await host.native.invoke<{listId:EntityId|null}>('native_v3_cli_binding',{listId:null,change:false});setCli(state.listId);return state};
 useEffect(()=>{if(!opened||!desktopNative||!host.native)return;let live=true;host.app.listCatalog('list',100).then(rows=>{if(live){setLists(rows);setList(rows[0]?.id??null)}}).catch(e=>{if(live)setError(String(e))});void refreshCli().catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[host,opened]);
 // The durable native queue remains bound to the exact owner/device scope.
 // Only the live app port can create the domain operation.
 useEffect(()=>{
  const port=host.native;if(!desktopNative||!port)return;
  let active=true;
  const tick=async()=>{
   if(!active||polling.current)return;polling.current=true;
   try{
    const req=await port.invoke<unknown>('native_v3_cli_pending',{});
    if(!active||req===null)return;
    if(!exact(req,['requestId','listId','title'])||typeof req.title!=='string')throw Error('invalid CLI capture');
    const requestId=uuid(req.requestId,'operation'),id=uuid(req.requestId,'entity'),listId=uuid(req.listId,'entity');
    await host.app.capture({type:'task.create',id,listId,title:req.title,notes:'',priority:0},requestId);
    await port.invoke('native_v3_cli_ack',{requestId});
   }catch(e){if(active)setError('CLI：'+String(e))}
   finally{polling.current=false}
  };
  const timer=setInterval(()=>void tick(),1000);void tick();
  return()=>{active=false;clearInterval(timer)}
 },[host]);
 const bind=async(value:EntityId|null)=>{
  if(!host.native||busy)return;
  if(value&&!window.confirm('授权本机 CLI 向这个清单提交任务？不允许读取其他账号或直接修改数据库。'))return;
  setBusy(true);setError('');try{const result=await host.native.invoke<{listId:EntityId|null}>('native_v3_cli_binding',{listId:value,change:true});setCli(result.listId)}catch(e){setError(String(e))}finally{setBusy(false)}
 };
 return <>{!hideTrigger&&<button className="secondary" onClick={()=>setOpened(true)}>通知与 CLI</button>}<Modal open={opened} onClose={()=>{if(!busy)setOpened(false)}} title="通知与 CLI" description={undefined} onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}><section className="v3-form" aria-label="通知与 CLI">
  <h2>本机平台功能</h2><p>提醒在本会话运行期间检查，应用关闭或系统挂起时不保证投递。每台设备独立去重，任务提醒超过 24 小时不再补发；习惯只提醒本机当日未达标的进行中计划日；等待任务在跟进日09:00后提醒一次，不补发往日。</p>
  <button className="secondary" disabled={busy} onClick={()=>void enable()}>{notifications?'关闭本机提醒':'启用本机提醒'}</button>
  <details><summary>本机提醒记录</summary><p className="muted small">最近200次成功提交通知接口的记录，不代表已读；旧版未保存投递时间，不补造历史。</p>
   <button type="button" className="secondary compact" disabled={historyBusy} onClick={()=>{setHistoryBusy(true);setHistoryError('');host.app.notificationHistory().then(rows=>setHistory({host,rows}),e=>setHistoryError(String(e))).finally(()=>setHistoryBusy(false))}}>读取提醒记录</button>
   {historyError&&<p role="alert">{historyError}</p>}
   {history?.host===host&&<div>{history.rows.length===0?<small>暂无提醒记录。</small>:history.rows.map(r=><div className="record-row" key={r.identity}><span>{r.kind==='followup'?'跟进':r.kind==='habit'?'习惯':'任务'} · {r.title}</span><small>{new Date(r.submittedAt).toLocaleString('zh-CN',{hour12:false})}</small></div>)}</div>}
  </details>
  {desktopNative&&host.native&&<><h3>CLI 快捷录入</h3><p>授权后可使用 todo v3 add TITLE。received 表示入队，saved 表示 V3 本地操作持久化，不代表云端确认。</p>
   <label>默认清单<V3Select aria-label="CLI 默认清单" value={list??''} onValueChange={value=>setList(uuid(value,'entity'))}>{lists.filter(r=>r.kind==='list').map(r=><V3Option key={r.id} value={r.id}>{r.name}</V3Option>)}</V3Select></label>
   <p>{cli?'已授权：'+cli:'未授权'}</p><button className="secondary" disabled={busy||!list} onClick={()=>void bind(list)}>授权 CLI 录入</button><button className="secondary" disabled={busy||!cli} onClick={()=>void bind(null)}>撤销 CLI 授权</button></>}
  {error&&<p role="alert">{error}</p>}
 </section></Modal></>
}
