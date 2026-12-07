import {lazy,Suspense} from 'react';
import type {ComponentType} from 'react';
import {Modal} from '../../ui.jsx';
import {useDialogPresence} from '../../design-system/useDialogPresence.js';
import {WorkspaceLoadBoundary} from '../../features/tasks/v3/WorkspaceLoadBoundary.tsx';
import type {WorkspaceSettingsProps} from './WorkspaceSettings.tsx';
const Content=lazy(()=>import('./WorkspaceSettings.tsx').then(m=>({default:m.WorkspaceSettingsContent})));
const Dialog=Modal as unknown as ComponentType<Record<string,unknown>>;
// Keep a single dialog/overlay mounted through loading, content and close.
export function V3WorkspaceSettings(props:WorkspaceSettingsProps){
 const presence=useDialogPresence(props.open,{requireMount:true});
 return <Dialog open={props.open} onPresented={presence.onPresented} onExited={presence.onExited} onClose={props.onClose} title="设置与数据管理" className="settings-dialog v3-settings-dialog">
 {presence.present&&<WorkspaceLoadBoundary key={presence.session} title="设置" onBack={props.onClose} fallback={<div className="v3-settings-load" role="alert">设置暂不可用。请先保存其他编辑，再刷新页面重新加载。</div>}><Suspense fallback={<div className="v3-settings-load" role="status">正在加载设置…</div>}><Content {...props}/></Suspense></WorkspaceLoadBoundary>}
 </Dialog>;
}
