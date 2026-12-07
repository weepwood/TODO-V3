import 'react-day-picker/style.css';
import {createRoot} from 'react-dom/client';
import {openV3WebSession} from '../../src/services/v3/web-session.ts';
import {boundAttachmentService} from '../../src/services/v3/attachment-service.ts';
import {createV3Transport} from '../../src/services/v3/transport.ts';
import type {Scope} from '../../src/services/v3/transport.ts';
import {accountUiPreferences} from '../../src/platform/v3/ui-preferences.ts';
import {V3TaskWorkspace} from '../../src/features/tasks/v3/TaskWorkspace.tsx';
import '../../src/design-system/tokens.css';
import '../../src/styles.css';
import '../../src/design-system/overlays.css';
import '../../src/workbench.css';
import '../../src/workbench-interactions.css';
import '../../src/layouts/mobile/android.css';
import '../../src/product-ui.css';
import '../../src/refined-ui.css';
import '../../src/polished-ui.css';
import '../../src/controls-ui.css';
import '../../src/workspace-ui.css';
import '../../src/business-views.css';
import '../../src/visual-system.css';
import '../../src/mobile-capture.css';
import '../../src/planner-layout.css';
import '../../src/command-points.css';
import '../../src/shell-design.css';
import '../../src/selection-detail.css';
import '../../src/business-design.css';
import '../../src/clean-rows.css';
import '../../src/desktop-list-interaction.css';
import '../../src/detail-sections.css';
import '../../src/focus-appearance.css';
import '../../src/components/quantity-habit.css';
import '../../src/components/settings-layout.css';
import '../../src/design-system/controls.css';
import '../../src/design-system/glisse-theme.css';
import '../../src/design-system/native-appearance.css';
// Only test harness imports this entry. No production session or credentials.
export async function mount(owner:string,scope:Scope,token:string){
 if(!['127.0.0.1','localhost'].includes(location.hostname))throw Error('isolated UI fixture required');
 const session=await openV3WebSession(owner,scope,createV3Transport(new URL(location.origin+'/v3/sync'),scope,async()=>token));
 const node=document.getElementById('root');if(!node){await session.close();throw Error('missing root')}
 const root=createRoot(node);
 const attachments=boundAttachmentService(session.app,owner,scope,new URL(location.origin+'/v3/sync'),async()=>token);
 const preferences=accountUiPreferences(owner,window.localStorage);preferences.setItem('todo-v3-detail-save-mode','manual');
 root.render(<V3TaskWorkspace app={session.app} attachments={attachments} preferences={preferences}/>);
 return {app:session.app,async close(){root.unmount();await attachments.close();await session.close()}};
}

import {openAccountHost,webAccountBinding} from '../../src/services/v3/account-host.ts';
import {startV3AutoSync} from '../../src/services/v3/auto-sync.ts';
export async function mountAccount(owner:string,token:string,online=true){
 if(location.hostname!=='127.0.0.1')throw Error('isolated account fixture required');
 let credentials={owner,accessToken:token},wake=()=>{};
 const host=await openAccountHost({owner,base:new URL(location.origin+'/v3/sync'),storage:webAccountBinding(owner),credentials:async()=>credentials,locks:navigator.locks});
 const node=document.getElementById('root');if(!node){await host.close();throw Error('missing root')}
 const root=createRoot(node);root.render(<V3TaskWorkspace app={host.app}/>);
 let state='idle';const auto=startV3AutoSync(host.app,{online:()=>online,visible:()=>true,listen(fn){wake=fn;return()=>{wake=()=>{}}},report:s=>{state=s.phase}},{debounce:20,poll:1000,maxBackoff:4000});
 return {app:host.app,scope:host.scope,devices:host.devices,async rebind(){root.unmount();await auto.close();await host.rebind()},setOnline(value:boolean){online=value;wake()},setCredentials(owner:string,token:string){credentials={owner,accessToken:token}},state:()=>state,retry:()=>auto.retry(),async close(){root.unmount();await auto.close();await host.close()}};
}
