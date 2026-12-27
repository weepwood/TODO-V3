import {lazy,Suspense,useEffect,useState,type ComponentProps} from 'react';
import type {PhoneTheme} from '../../features/mobile/v3/PhoneSettings.tsx';
import type {V3TaskWorkspace} from '../../features/tasks/v3/TaskWorkspace.tsx';
import {WorkspaceLoadBoundary} from '../../features/tasks/v3/WorkspaceLoadBoundary.tsx';
import {browserWorkspaceUI} from './workspace-ui.ts';

const Desktop=lazy(()=>import('../../features/tasks/v3/TaskWorkspace.tsx').then(m=>({default:m.V3TaskWorkspace})));
const Mobile=lazy(()=>import('../../features/mobile/v3/MobileWorkspace.tsx'));

type Props=ComponentProps<typeof V3TaskWorkspace>&{native?:boolean;phoneTheme?:PhoneTheme};
export function WorkspaceEntry({native,phoneTheme,...props}:Props){
 const [surface]=useState(()=>browserWorkspaceUI(native));
 useEffect(()=>{
  if(native||surface!=='desktop'||!props.onSettings)return;
  const url=new URL(location.href);
  if(url.searchParams.get('ui')!=='desktop'||url.searchParams.get('panel')!=='settings')return;
  url.searchParams.delete('panel');history.replaceState(history.state,'',url.href);
  props.onSettings();
 },[surface,native,props.onSettings]);
 return <WorkspaceLoadBoundary title="工作区" onBack={()=>location.reload()} fallback={
  <section className="account-gate" role="alert"><p>工作区加载失败，请检查连接后重新打开。</p>
   <button className="primary" onClick={()=>location.reload()}>重新打开</button></section>
 }>
 <Suspense fallback={<div className="account-gate" role="status">正在打开任务…</div>}>
  {surface==='mobile'?<Mobile app={props.app} preferences={props.preferences} headerActions={props.headerActions}
   hostTools={props.hostTools} appearance={phoneTheme}/>:<Desktop {...props}/>}
 </Suspense>
 </WorkspaceLoadBoundary>;
}
