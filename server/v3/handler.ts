import {SYNC_REQUEST_BYTES,SYNC_RESPONSE_BYTES,jsonBytes} from '../../src/core/v3/sync-budget.ts';
import {readSyncEpochRoute,SYNC_UPGRADE_REQUIRED} from '../../src/core/v3/sync-epoch.ts';
// Transport-neutral HTTP handler for a verified-auth server. Never trust an
// actor in the request body. Backend credentials must not reach the browser.
import {exact,uuid,counter,validateOperation} from '../../src/core/v3/contracts.ts';
import type {Bootstrap,BootstrapPage,Cursor,EntityId,Operation,Receipt} from '../../src/core/v3/contracts.ts';
import {checkScope} from '../../src/services/v3/transport.ts';
import type {Scope,PullResponse,CommitFragment,SnapshotManifest,SnapshotPage,HandshakeRequest,Handshake,AccountHandshake,ScheduleResult,DevicePage} from '../../src/services/v3/transport.ts';
export interface SyncDatabase{
 devices(actor:string,scope:Scope,afterId:string|null,limit:number):Promise<DevicePage>;
 schedule(actor:string,scope:Scope):Promise<ScheduleResult>;
 connectAccount(actor:string,deviceId:string):Promise<AccountHandshake>;
 handshake(actor:string,input:HandshakeRequest):Promise<Handshake>;
 revoke(actor:string,scope:Scope,targetDeviceId:string):Promise<void>;
 bootstrap(actor:string,scope:Scope):Promise<Bootstrap>;
 bootstrapPage(actor:string,scope:Scope,expected:Cursor|null,afterId:EntityId|null,limit:number):Promise<BootstrapPage>;
 push(actor:string,operation:Operation):Promise<Receipt>;
 pull(actor:string,scope:Scope,cursor:Cursor,limit:number):Promise<PullResponse>;
 snapshotOpen(actor:string,scope:Scope):Promise<SnapshotManifest>;
 snapshotPage(actor:string,scope:Scope,snapshotId:string,afterId:EntityId|null):Promise<SnapshotPage>;
 snapshotClose(actor:string,scope:Scope,snapshotId:string):Promise<unknown>;
 commitFragment(actor:string,scope:Scope,cursor:Cursor,offset:number):Promise<CommitFragment>;
 ack(actor:string,scope:Scope,cursor:Cursor):Promise<void>;
}
export class AccessDenied extends Error{}
export class InvalidDatabaseRequest extends Error{}
export class SyncResponseTooLarge extends Error{}
// Select only a contiguous prefix. A commit is indivisible; a nonempty
// page can never become an empty successful page that stalls its cursor.
function prefixWithinBudget<T>(items:T[],envelope:unknown):T[]{
 let size=jsonBytes(envelope);let count=0;
 for(const item of items){
  const next=jsonBytes(item)+(count?1:0);
  if(size+next>SYNC_RESPONSE_BYTES)break;
  size+=next;count++;
 }
 return items.slice(0,count);
}
export function createSyncHandler(db:SyncDatabase,verify:(token:string)=>Promise<string|null>){
 const response=(body:string,status:number)=>new Response(body,{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
 const oversized=()=>response(JSON.stringify({error:'sync-response-too-large'}),413);
 const json=(body:unknown,status=200)=>{
  const serialized=JSON.stringify(body);
  return new TextEncoder().encode(serialized).byteLength>SYNC_RESPONSE_BYTES?oversized():response(serialized,status);
 };
 const bootstrapPageResponse=(page:BootstrapPage)=>{
  if(page.status!=='ok'||!page.rows.length)return page;
  // Reserve a UUID continuation even for a terminal source page.
  const rows=prefixWithinBudget(page.rows,{...page,rows:[],next:page.rows[0].id});
  if(!rows.length)return null;
  return {...page,rows,next:rows.length<page.rows.length?rows[rows.length-1].id:page.next};
 };
 const pullResponse=(page:PullResponse)=>{
  if(page.status!=='ok'||!page.commits.length)return page;
  const commits=prefixWithinBudget(page.commits,{...page,commits:[]});
  return commits.length?{...page,commits}:null;
 };
 return async(req:Request):Promise<Response>=>{
  if(req.method!=='POST')return json({error:'method-not-allowed'},405);
  const token=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  if(!token)return json({error:'unauthorized'},401);
  let actor:string|null;
  try{actor=await verify(token);if(actor!==null)uuid(actor,'user')}catch{return json({error:'authentication-unavailable'},503)}
  if(!actor)return json({error:'unauthorized'},401);
  const route=readSyncEpochRoute(new URL(req.url).pathname);
  if(route===null)return json({error:SYNC_UPGRADE_REQUIRED},426);
  // Read bounded bytes even when Content-Length is absent or dishonest.
  let input:unknown;
  try{
   const reader=req.body?.getReader();if(!reader)throw Error('missing body');
   const chunks:Uint8Array[]=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>SYNC_REQUEST_BYTES){await reader.cancel();return json({error:'body-too-large'},413)}chunks.push(value)}
   const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length}
   input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch{return json({error:'invalid-json'},400)}
  let call:()=>Promise<unknown>;
  try{
   if(route==='connect-account'){
    if(!exact(input,['protocolVersion','deviceId'])||input.protocolVersion!==1)throw Error('invalid account connection');
    const deviceId=uuid(input.deviceId,'device');call=()=>db.connectAccount(actor,deviceId);
   }else if(route==='handshake'){
    if(!exact(input,['protocolVersion','workspaceId','deviceId','createWorkspace'])||input.protocolVersion!==1||typeof input.createWorkspace!=='boolean')throw Error('invalid handshake');
    const body:HandshakeRequest={protocolVersion:1,workspaceId:uuid(input.workspaceId,'workspace'),deviceId:uuid(input.deviceId,'device'),createWorkspace:input.createWorkspace};
    call=()=>db.handshake(actor,body);
   }else if(route==='devices'){
    if(!exact(input,['workspaceId','deviceId','generation','afterId','limit']))throw Error('invalid device page');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const after=input.afterId===null?null:uuid(input.afterId,'device'),limit=input.limit;
    if(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid device page');
    call=()=>db.devices(actor,scope,after,limit);
   }else if(route==='revoke'){
    if(!exact(input,['workspaceId','deviceId','generation','targetDeviceId']))throw Error('invalid revocation');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const target=uuid(input.targetDeviceId,'device');call=async()=>{await db.revoke(actor,scope,target);return {ok:true}};
   }else if(route==='push'){validateOperation(input);const op=input;call=()=>db.push(actor,op)}
   else if(route==='schedule'){checkScope(input);const scope=input;call=()=>db.schedule(actor,scope)}
   else if(route==='bootstrap'){checkScope(input);const scope=input;call=()=>db.bootstrap(actor,scope)}
   else if(route==='bootstrap-page'){
    if(!exact(input,['workspaceId','deviceId','generation','expected','afterId','limit']))throw Error('invalid bootstrap page');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const expected=input.expected===null?null:counter(input.expected,'cursor'),afterId=input.afterId===null?null:uuid(input.afterId,'entity'),limit=input.limit;
    if((expected===null)!==(afterId===null)||typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid bootstrap page');
    call=()=>db.bootstrapPage(actor,scope,expected,afterId,limit);
   }
   else if(route==='ack'){
    if(!exact(input,['workspaceId','deviceId','generation','cursor']))throw Error('invalid acknowledgement');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const cursor=counter(input.cursor,'cursor');call=async()=>{await db.ack(actor,scope,cursor);return {ok:true}};
   }else if(route==='snapshot-open'){
    checkScope(input);const scope=input;call=()=>db.snapshotOpen(actor,scope);
   }else if(route==='snapshot-page'||route==='snapshot-close'){
    if(!exact(input,route==='snapshot-page'?['workspaceId','deviceId','generation','snapshotId','afterId']:['workspaceId','deviceId','generation','snapshotId']))throw Error('invalid snapshot request');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const snapshotId=uuid(input.snapshotId,'snapshot');
    if(route==='snapshot-page'){
     const afterId=input.afterId===null?null:uuid(input.afterId,'entity');call=()=>db.snapshotPage(actor,scope,snapshotId,afterId);
    }else call=()=>db.snapshotClose(actor,scope,snapshotId);
   }else if(route==='commit-fragment'){
    if(!exact(input,['workspaceId','deviceId','generation','cursor','offset']))throw Error('invalid fragment request');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const cursor=counter(input.cursor,'cursor'),offset=input.offset;
    if(typeof offset!=='number'||!Number.isInteger(offset)||offset<0||offset>=1000)throw Error('invalid fragment offset');
    call=()=>db.commitFragment(actor,scope,cursor,offset);
   }else if(route==='pull'){
    if(!exact(input,['workspaceId','deviceId','generation','cursor','limit']))throw Error('invalid pull');
    const scope={workspaceId:input.workspaceId,deviceId:input.deviceId,generation:input.generation};checkScope(scope);
    const cursor=counter(input.cursor,'cursor'),limit=input.limit;
    if(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid limit');
    call=()=>db.pull(actor,scope,cursor,limit);
   }else return json({error:'not-found'},404)
  }catch{return json({error:'invalid-request'},400)}
  try{
   const result=await call();
   const bounded=route==='bootstrap-page'?bootstrapPageResponse(result as BootstrapPage):route==='pull'?pullResponse(result as PullResponse):result;
   return bounded===null?oversized():json(bounded);
  }catch(e){return e instanceof SyncResponseTooLarge?oversized():e instanceof AccessDenied?json({error:'forbidden'},403):e instanceof InvalidDatabaseRequest?json({error:'invalid-request'},400):json({error:'sync-unavailable'},503)}
 };
}
