import {createRoot} from 'react-dom/client';
import {openV3WebSession} from '../../../src/services/v3/web-session.ts';
import {V3TaskWorkspace} from '../../../src/features/tasks/v3/TaskWorkspace.tsx';
import {memoryPreferences} from '../../../src/features/tasks/v3/ui-preferences.ts';
import {uuid,counter} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,TaskRow,Commit,Receipt} from '../../../src/core/v3/contracts.ts';
import type {Transport} from '../../../src/services/v3/transport.ts';
import '../ui-entry.tsx';
if(location.hostname!=='127.0.0.1')throw Error('loopback only');
const id=(n:number)=>uuid('40000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity');
const w=uuid(id(70501),'workspace'),d=uuid(id(70502),'device'),revision=counter('1','revision'),listId=id(70510);
const at='2026-12-11T00:00:00.000Z';
const tasks:TaskRow[]=Array.from({length:125},(_,i)=>({kind:'task',id:id(70600+i),workspaceId:w,revision,listId,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:(0x1000000000000000n+BigInt(i)*0x100000000n).toString(16).padStart(16,'0'),start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'跨页任务 '+String(i+1).padStart(3,'0'),notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at}));
const rows:EntityRow[]=[{kind:'list',id:listId,workspaceId:w,revision,name:'收集箱',folderId:null},...tasks];
const remote=new Map(rows.map(r=>[r.id,r])),commits:Commit[]=[],receipts=new Map<string,Receipt>();let head=counter('0','cursor');
const transport:Transport={
 bootstrap:async()=>({workspaceId:w,cursor:head,rows:[...remote.values()]}),
 push:async o=>{
  const prior=receipts.get(o.operationId);if(prior)return prior;
  const c=o.command,r=remote.get(c.id);
  if(c.type!=='task.edit'||r?.kind!=='task'||c.baseRevision!==r.revision)throw Error('fixture unsupported command');
  const next:TaskRow={...r,...c.patch,revision:counter(String(BigInt(r.revision)+1n),'revision')};
  const from=head;head=counter(String(BigInt(head)+1n),'cursor');remote.set(r.id,next);commits.push({workspaceId:w,from,to:head,changes:[next]});
  const receipt:Receipt={workspaceId:w,deviceId:d,generation:o.generation,operationId:o.operationId,status:'accepted',cursor:head,reason:null,entityRevision:next.revision};receipts.set(o.operationId,receipt);return receipt;
 },
 pull:async cursor=>({status:'ok',head,commits:commits.filter(c=>BigInt(c.to)>BigInt(cursor))}),ack:async()=>{}
};
(async()=>{
 const session=await openV3WebSession(id(70503),{workspaceId:w,deviceId:d,generation:counter('1','generation')},transport);
 const app=session.app;Object.assign(window,{fixture:{app,close:session.close,target:tasks[124].id}});
 createRoot(document.getElementById('root')!).render(<V3TaskWorkspace app={app} preferences={memoryPreferences()}/>);
})().catch(e=>Object.assign(window,{fixtureError:String(e)}));
