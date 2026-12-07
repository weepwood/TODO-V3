import {lazy,Suspense} from 'react';
import type {ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {useAccount} from '../../cloud.jsx';
import {CLOUD_CONFIGURED} from '../../cloud-config.js';
import {useNativeQuit} from '../desktop/native.jsx';
import {AccountPanel} from '../../components/AccountPanel.jsx';

// No workspace or storage modules until an authenticated account exists.
const AuthenticatedHost=lazy(()=>import('./AuthenticatedHost.tsx'));
const preview=import.meta.env.VITE_TODO_V3_PREVIEW==='1';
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
 return <Suspense fallback={<ExitGate>正在加载 V3 工作空间…</ExitGate>}><AuthenticatedHost key={session.user.id} owner={session.user.id}/></Suspense>;
}
