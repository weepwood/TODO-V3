import {Menu} from '../../ui.jsx';
import {MoreHorizontal} from 'lucide-react';
import {useEffect,useRef,useState,useCallback,useMemo} from 'react';
import type {ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {invoke} from '@tauri-apps/api/core';
import {cloud,useAccount} from '../../cloud.jsx';
import {CLOUD_URL,CLOUD_KEY,CLOUD_CONFIGURED} from '../../cloud-config.js';
import {native,desktopNative} from '../runtime.js';
import {useNativeQuit} from '../desktop/native.jsx';
import {AccountPanel} from '../../components/AccountPanel.jsx';
import {openAccountHost,webAccountBinding} from '../../services/v3/account-host.ts';
import {openV3NativeSession} from '../../services/v3/native-session.ts';
import {startV3AutoSync} from '../../services/v3/auto-sync.ts';
import type {AutoSyncState} from '../../services/v3/auto-sync.ts';
import type {AccountHost} from '../../services/v3/account-host.ts';
import {DeviceManager} from './DeviceManager.tsx';
import {QuickCapture} from './QuickCapture.tsx';
import {PlatformTools} from './PlatformTools.tsx';
import {useAppearance} from '../../appearance.jsx';
import {V3WorkspaceSettings} from './WorkspaceSettings.tsx';
import {SHORTCUT_KEY,loadShortcuts,validBinding,SHORTCUTS,defaults} from '../../core/shortcuts.js';
import {GlisseContext,useGlisseRuntime} from '../../design-system/glisse-runtime.jsx';
import {GlisseBackdrop} from '../../design-system/GlisseBackdrop.jsx';
import {useCompactLayout} from '../../components/useCompactLayout.js';
import {Modal} from '../../ui.jsx';
import {accountUiPreferences} from './ui-preferences.ts';
import {V3TaskWorkspace} from '../../features/tasks/v3/TaskWorkspace.tsx';

// Explicit build opt-in only. No automatic fallback to V2 or conversion of
// V2 data, even if auth, storage or the V3 server is unavailable.
const preview=import.meta.env.VITE_TODO_V3_PREVIEW==='1';
const base=()=>new URL(CLOUD_URL.replace(/\/$/,'')+'/functions/v1/todo-v3-sync');
let transition:Promise<unknown>=Promise.resolve();
function ordered<T>(fn:()=>Promise<T>):Promise<T>{
 const result=transition.then(fn);transition=result.catch(()=>{});return result;
}
function AuthenticatedHost({owner}:{owner:string}){
 const appearancePort=useMemo(()=>({getItem:(key:string)=>{if(key!=='todo-appearance-v1')throw Error('invalid appearance preference');return window.localStorage.getItem('todo-account:'+owner+':'+key)},setItem:(key:string,value:string)=>{if(key!=='todo-appearance-v1')throw Error('invalid appearance preference');window.localStorage.setItem('todo-account:'+owner+':'+key,value)}}),[owner]);
 const appearance=useAppearance(appearancePort),compact=useCompactLayout(),runtime=useGlisseRuntime(appearance.value.material,compact,appearance.value.density);
 const [settingsOpen,setSettingsOpen]=useState(false),[settingsSection,setSettingsSection]=useState('account'),[captureSignal,setCaptureSignal]=useState(0),[notificationsSignal,setNotificationsSignal]=useState(0);
 const uiPreferences=useMemo(()=>accountUiPreferences(owner,window.localStorage),[owner]);
 // Theme is a V3-only presentation preference, not a V2 domain snapshot.
 const themeKey='todo-v3-theme:'+owner;
 const [theme,setTheme]=useState(()=>{try{const v=window.localStorage.getItem(themeKey);return v==='dark'||v==='system'?v:'light'}catch{return 'light'}});
 const [systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches);
 const effectiveTheme=theme==='system'?(systemDark?'dark':'light'):theme;
 useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)'),change=()=>setSystemDark(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[]);
 useEffect(()=>{document.documentElement.dataset.theme=effectiveTheme},[effectiveTheme]);
 const [themeError,setThemeError]=useState('');
 const changeTheme=(v:string)=>{if(!['system','dark','light'].includes(v))return;try{window.localStorage.setItem(themeKey,v);setTheme(v);setThemeError('')}catch{setThemeError('主题未保存')}};
 const [shortcuts,setShortcuts]=useState(()=>{const next:Record<string,string>={...loadShortcuts(uiPreferences),undo:'Mod+Z',redo:'Mod+Shift+Z'};return SHORTCUTS.every(([id])=>!validBinding(id,next[id],next))?next:defaults()});
 const saveShortcuts=(value:ReturnType<typeof defaults>)=>{const next:Record<string,string>={...value,undo:'Mod+Z',redo:'Mod+Shift+Z'};if(!SHORTCUTS.every(([id])=>!validBinding(id,next[id],next)))return false;try{uiPreferences.setItem(SHORTCUT_KEY,JSON.stringify(next));setShortcuts(next);return true}catch{return false}};
 const openSettings=(section='account')=>{setSettingsSection(section);setSettingsOpen(true)};
 const handoff=(fn:()=>void)=>{setSettingsOpen(false);fn()};

 const [session,setSession]=useState<AccountHost|null>(null),[error,setError]=useState(''),[sync,setSync]=useState<AutoSyncState>({phase:'idle',message:''}),[attempt,setAttempt]=useState(0),[closing,setClosing]=useState(false),[devices,setDevices]=useState(false);
 const autoRef=useRef<ReturnType<typeof startV3AutoSync>|null>(null);
 const closeRef=useRef<(()=>Promise<void>)|null>(null),retryRef=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  let active=true,opened:AccountHost|null=null,auto:ReturnType<typeof startV3AutoSync>|null=null;
  setSession(null);setError('');setClosing(false);
  const open=ordered(async()=>{
   if(!active)return;
   opened=await openAccountHost({owner,base:base(),storage:native?{getItem:()=>invoke<string|null>('native_v3_binding',{owner,endpoint:base().href,body:null}),setItem:async(_key,body)=>{await invoke('native_v3_binding',{owner,endpoint:base().href,body})},replaceItem:async(_key,expected,next)=>{await invoke('native_v3_rebind',{owner,endpoint:base().href,expected,next})}}:webAccountBinding(owner),locks:navigator.locks,publishableKey:CLOUD_KEY,
    active:()=>active,
    credentials:async()=>{const {data,error}=await cloud.auth.getSession();if(error)throw error;const s=data.session;return s?{owner:s.user.id,accessToken:s.access_token}:null},
    ...(native?{openSession:(owner,scope,transport)=>openV3NativeSession(owner,scope,transport,invoke)}:{})
   });
   if(!active){await opened.close();opened=null;return}
   auto=startV3AutoSync(opened.app,{online:()=>navigator.onLine,visible:()=>document.visibilityState==='visible',report:s=>{if(active)setSync(s)},listen:wake=>{
    window.addEventListener('online',wake);window.addEventListener('offline',wake);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);
    return()=>{window.removeEventListener('online',wake);window.removeEventListener('offline',wake);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake)};
   }});
   autoRef.current=auto;retryRef.current=()=>auto?.retry();setSession(opened);
  });
  let closed:Promise<void>|null=null;
  const close=()=>{
   active=false;
   return closed??=ordered(async()=>{await open.catch(()=>{});await auto?.close();await opened?.close();opened=null});
  };
  closeRef.current=close;
  void open.catch(e=>{if(active)setError(e instanceof Error?e.message:String(e))});
  return()=>{closeRef.current=null;retryRef.current=null;autoRef.current=null;void close().catch(()=>{})};
 },[owner,attempt]);
 const stop=useCallback(async()=>{setClosing(true);await closeRef.current?.();setSession(null);return()=>{}},[]);
 const quitError=useCallback((message:string)=>{setError(message);setClosing(false)},[]);
 useNativeQuit(stop,quitError);
 const rebind=async()=>{
  if(!session)return;setClosing(true);
  try{await autoRef.current?.close();await session.rebind();setDevices(false);setAttempt(n=>n+1)}
  catch(e){setError(String(e));await closeRef.current?.();setSession(null);setClosing(false)}
 };
 const logout=async()=>{
  if(!window.confirm('退出账号？已保存的本地数据及待同步操作将保留；未提交的表单草稿不会保存。'))return;
  try{await stop();const {error}=await cloud.auth.signOut({scope:'local'});if(error)throw error}
  catch(e){setError(String(e));setClosing(false)}
 };
 return <GlisseContext.Provider value={runtime}><div className="v3-account-host">{appearance.value.material==='glisse'&&<GlisseBackdrop theme={effectiveTheme}/>}
  {error&&<section className="account-gate"><p role="alert">{error}</p><button className="primary" disabled={closing} onClick={()=>setAttempt(n=>n+1)}>重新打开</button></section>}
  {closing?<div className="account-gate">正在结束工作空间会话…</div>:session?<V3TaskWorkspace key={owner} app={session.app} activityScope={owner} activityPort={desktopNative?{connect:()=>invoke('native_activitywatch_status'),load:args=>{if(args.consent!==true||args.includeWeb!==false)throw Error('活动读取未授权或范围不允许');return invoke('native_activitywatch_report',{...args,includeWeb:false})}}:undefined} preferences={uiPreferences} attachments={session.attachments} shortcuts={shortcuts}
   onRailTool={tool=>tool==='capture'?setCaptureSignal(n=>n+1):tool==='notifications'?setNotificationsSignal(n=>n+1):openSettings()}
   headerActions={<><span className="v3-sync-label" role="status" title={sync.message??undefined}>{({idle:'已检查',syncing:'同步中',offline:'离线',error:'同步暂不可用',blocked:'同步需处理'})[sync.phase]}</span><Menu trigger={<button className="icon-button" aria-label="账号与同步" title="账号与同步"><MoreHorizontal size={19}/></button>} items={[{label:'重试同步',run:()=>retryRef.current?.(),disabled:closing},{label:'设备管理',run:()=>setDevices(true),disabled:closing},{label:'外观',run:()=>openSettings('appearance'),disabled:closing},{label:'快捷录入',run:()=>setCaptureSignal(n=>n+1),disabled:closing},{label:'通知与 CLI',run:()=>setNotificationsSignal(n=>n+1),disabled:closing},{label:'退出登录',danger:true,run:()=>void logout(),disabled:closing}]} open={undefined} onOpenChange={undefined} onCloseAutoFocus={undefined}/></>}
   hostTools={<div className="v3-host-tools">{preview&&<a className="text-link" href="../">返回原版界面（V2）</a>}<QuickCapture hideTrigger host={session} openSignal={captureSignal} preferences={uiPreferences}/><PlatformTools hideTrigger host={session} openSignal={notificationsSignal}/><Modal open={devices} onClose={()=>setDevices(false)} title="设备管理" description={undefined} onCloseAutoFocus={undefined} onExited={undefined} onPresented={undefined}>{devices&&<DeviceManager host={session} onClose={()=>setDevices(false)} onRebind={rebind}/>}</Modal></div>}/>:!error?<div className="account-gate" role="status">正在打开 V3 工作空间…</div>:null}
 {session&&<V3WorkspaceSettings open={settingsOpen&&!closing} initialSection={settingsSection} onClose={()=>setSettingsOpen(false)} app={session.app} appearance={appearance} theme={theme} onTheme={changeTheme} shortcuts={shortcuts} onShortcuts={saveShortcuts} preferences={uiPreferences}
 account={<><p role="status">同步：{sync.phase}{sync.message?' · '+sync.message:''}</p>{themeError&&<p role="alert">{themeError}</p>}<div className="button-grid"><button className="secondary" onClick={()=>retryRef.current?.()}>重试同步</button><button className="secondary" onClick={()=>handoff(()=>setDevices(true))}>设备管理</button><button className="secondary" onClick={()=>void logout()}>退出登录</button></div></>}
 platform={<><p className="muted">提醒仅在本会话运行期间检查；关闭应用后不保证投递。平台权限与 CLI 授权由现有专用入口管理。</p><button className="secondary" onClick={()=>handoff(()=>setNotificationsSignal(n=>n+1))}>通知与 CLI</button></>}/>}
 </div></GlisseContext.Provider>;

}
const gateQuit=async()=>()=>{};
const gateQuitError=(message:string)=>window.alert(message);
function ExitGate({children}:{children:ReactNode}){
 useNativeQuit(gateQuit,gateQuitError);return <div className="account-gate">{children}</div>;
}
export default function AccountRoot(){
 if(!CLOUD_CONFIGURED)return <ExitGate><h2>TODO V3 · 独立工作空间</h2><p>尚未配置独立 V3 服务。不会连接原 TODO 数据库或迁移 V2 数据。</p><p className="muted small">本地开发可使用隔离测试工作区；配置独立服务后才能登录。</p></ExitGate>;
 return <ConfiguredAccountRoot/>;
}
function ConfiguredAccountRoot(){
 const {session,ready,error}=useAccount() as {session:Session|null;ready:boolean;error:string};
 if(!ready)return <ExitGate>正在恢复账号会话…</ExitGate>;
 if(error&&!session)return <ExitGate><p role="alert">账号会话恢复失败：{error}</p><button className="primary" onClick={()=>location.reload()}>重试</button></ExitGate>;
 if(!session)return <ExitGate><h2>{preview?'V3 独立预览':'V3 数据工作空间'}</h2>{preview&&<a className="text-link" href="../">返回原版界面（V2）</a>}<p>此独立构建仅支持已登录账号，不会迁移或修改 V2 数据。</p><AccountPanel v3 preview={preview} session={null} sync={null} importGuest={undefined} exportConflict={undefined} storageError="" beforeSignOut={undefined} beforeAccountChange={undefined} localData={undefined}/></ExitGate>;
 return <AuthenticatedHost key={session.user.id} owner={session.user.id}/>;
}
