import {createRoot} from 'react-dom/client';
import {useState,useMemo} from 'react';
import {openV3WebSession} from '../../../src/services/v3/web-session.ts';
import {V3TaskWorkspace} from '../../../src/features/tasks/v3/TaskWorkspace.tsx';
import {V3WorkspaceSettings} from '../../../src/platform/v3/WorkspaceSettingsShell.tsx';
import {useAppearance} from '../../../src/appearance.jsx';
import {defaults} from '../../../src/core/shortcuts.js';
import {accountUiPreferences,accountAppearancePreferences} from '../../../src/platform/v3/ui-preferences.ts';
import {uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow} from '../../../src/core/v3/contracts.ts';
import type {Transport} from '../../../src/services/v3/transport.ts';
import '../ui-entry.tsx';
if(location.hostname!=='127.0.0.1')throw Error('loopback only');
const id=(n:number)=>uuid('40000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity');
const mode=new URLSearchParams(location.search).get('mode')??'source';
const w=uuid(id(mode==='dest'?2:1),'workspace'),d=uuid(id(3),'device'),owner=id(mode==='dest'?5:4),revision=counter('1','revision'),at='2026-12-05T00:00:00.000Z';
const list={kind:'list' as const,id:id(10),workspaceId:w,revision,name:mode==='dest'?'Destination':'收集箱',folderId:null};
const task:TaskRow={kind:'task',id:id(11),workspaceId:w,revision,listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'1000000000000000',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'R7 source task',notes:'R7 archived notes',priority:2,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const rows:EntityRow[]=mode==='dest'?[list]:[list,task];
let changed=false;
const transport:Transport={bootstrap:async()=>({workspaceId:w,cursor:counter('0','cursor'),rows}),push:async o=>{changed=true;return {workspaceId:w,deviceId:d,generation:'1',operationId:o.operationId,status:'conflict',cursor:counter('1','cursor'),reason:'revision-conflict',entityRevision:null}},pull:async cursor=>({status:'ok',head:counter(changed?'1':'0','cursor'),commits:changed&&cursor==='0'?[{workspaceId:w,from:counter('0','cursor'),to:counter('1','cursor'),changes:[{...task,title:'R7 authority title',revision:counter('2','revision')}]}]:[]}),ack:async()=>{}};
(async()=>{
 const session=await openV3WebSession(owner,{workspaceId:w,deviceId:d,generation:counter('1','generation')},transport);
 const app=session.app;
 function UI(){
  const [open,setOpen]=useState(true),preferences=useMemo(()=>accountUiPreferences(owner,localStorage),[]);
  const port=useMemo(()=>accountAppearancePreferences(owner,localStorage),[]),appearance=useAppearance(port);
  return <><V3TaskWorkspace app={app} preferences={preferences} onSettings={()=>setOpen(true)}/><V3WorkspaceSettings open={open} initialSection="data" onClose={()=>setOpen(false)} app={app} appearance={appearance} theme="light" onTheme={()=>{}} shortcuts={defaults()} onShortcuts={()=>true} account={<p>Isolated</p>} platform={<p>Isolated</p>} preferences={preferences}/></>;
 }
 Object.assign(window,{fixture:{app,close:session.close}});createRoot(document.getElementById('root')!).render(<UI/>);
})().catch(e=>Object.assign(window,{fixtureError:String(e)}));
