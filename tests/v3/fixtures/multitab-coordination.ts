import {openV3WebSession} from '../../../src/services/v3/web-session.ts';
import {openAccountHost,webAccountBinding} from '../../../src/services/v3/account-host.ts';
import {canonical,uuid,counter} from '../../../src/core/v3/contracts.ts';
import {reminderIdentity} from '../../../src/core/v3/reminder-delivery.ts';
import type {TaskRow,ReminderRow,ListRow} from '../../../src/core/v3/contracts.ts';
import type {Transport} from '../../../src/services/v3/transport.ts';
const owner='30000000-0000-4000-8000-000000000001',w=uuid('10000000-0000-4000-8000-000000000001','workspace'),d=uuid('20000000-0000-4000-8000-000000000001','device'),scope={workspaceId:w,deviceId:d,generation:'1'},revision=counter('1','revision'),cursor=counter('0','cursor');
const id=(n:number)=>uuid('40000000-0000-4000-8000-'+String(n).padStart(12,'0'),'entity');
const at=new Date().toISOString(),list:ListRow={kind:'list',id:id(1),workspaceId:w,revision,name:'Inbox',folderId:null};
const task:TaskRow={kind:'task',id:id(2),workspaceId:w,listId:list.id,revision,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'1000000000000000',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Fixture',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const reminder:ReminderRow={kind:'reminder',id:id(3),workspaceId:w,revision,taskId:task.id,when:{kind:'instant',timestamp:new Date(Date.now()-5000).toISOString()},enabled:true};
const probe={bootstraps:0,pulls:0,deliveries:0,connects:0,notifications:0,hold:false,release:()=>{},deliveryRelease:()=>{},session:null as Awaited<ReturnType<typeof openV3WebSession>>|null,host:null as Awaited<ReturnType<typeof openAccountHost>>|null};
const transport:Transport={async bootstrap(){probe.bootstraps++;await new Promise(r=>setTimeout(r,80));return {workspaceId:w,cursor,rows:[list,task,reminder]}},async push(){throw Error('synthetic only')},async pull(){probe.pulls++;if(probe.hold)await new Promise<void>(r=>{probe.release=r});return {status:'ok',head:cursor,commits:[]}},async ack(){}};
const base=new URL(location.origin+'/v3/sync'),key='todo-v3-account:'+canonical([owner,base.href]),storage=webAccountBinding(owner);
const fetcher:typeof fetch=async(input,init)=>{
 const url=String(input);
 if(url.endsWith('/epoch2-connect-account')){probe.connects++;const request=JSON.parse(String(init?.body));if(request.deviceId!==d)throw Error('unexpected device identity');return Response.json({protocolVersion:1,owner,...scope})}
 if(url.endsWith('/epoch2-devices'))return Response.json({currentRevoked:true,canRevoke:false,rows:[],next:null});
 throw Error('unexpected synthetic request '+url)
};
Object.assign(window,{probe,async openFixture(){probe.session=await openV3WebSession(owner,scope,transport);probe.session.app.subscribe(()=>probe.notifications++)},async closeFixture(){await probe.session?.close()},syncFixture(){return probe.session!.app.sync()},async deliverFixture(hold=false){const rows=await probe.session!.app.reminderPage(Date.now());if(!rows.rows.length)return false;const r=rows.rows[0].reminder;return probe.session!.app.deliverReminder(r.id,reminderIdentity(r),async()=>{probe.deliveries++;if(hold)await new Promise<void>(res=>{probe.deliveryRelease=res})})},async reserveBinding(){await storage.setItem(key,canonical({owner,endpoint:base.href,deviceId:d,scope:null}))},async openHost(){probe.host=await openAccountHost({owner,base,storage,credentials:async()=>({owner,accessToken:'synthetic'}),locks:navigator.locks,fetcher});return probe.host.scope},async rebindHost(){return probe.host!.rebind()},async closeHost(){await probe.host?.close()},readBinding:()=>storage.getItem(key)});
