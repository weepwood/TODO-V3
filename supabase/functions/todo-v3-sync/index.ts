import {readSyncEpochRoute} from '../../../src/core/v3/sync-epoch.ts';
// V3 Edge entry; schema provisioning and deployment are intentionally separate.
import {createClient} from 'npm:@supabase/supabase-js@2.119.2';
import {createSyncHandler,AccessDenied,InvalidDatabaseRequest,SyncResponseTooLarge} from '../../../server/v3/handler.ts';
import {createAttachmentHandler} from '../../../server/v3/attachment-handler.ts';
import {readAttachmentBytes} from '../../../src/services/v3/attachment-binary.ts';
import {ATTACHMENT_LIMIT} from '../../../src/core/v3/contracts.ts';
import type {Bootstrap,BootstrapPage,Receipt,AttachmentRow} from '../../../src/core/v3/contracts.ts';
import type {PullResponse,CommitFragment,SnapshotManifest,SnapshotPage,Handshake,AccountHandshake,ScheduleResult,DevicePage} from '../../../src/services/v3/transport.ts';
const url=Deno.env.get('SUPABASE_URL');
// Prefer the platform-provided modern server key. Never send it to clients.
const supplied=Deno.env.get('SUPABASE_SECRET_KEYS');
const key=(supplied?JSON.parse(supplied).default:undefined)??Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if(!url||!key)throw Error('server credentials unavailable');
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
async function rpc<T>(actor:string,action:string,payload:unknown):Promise<T>{
 const {data,error}=await (action==='commit-fragment'?client.rpc('todo_v3_commit_fragment_epoch2',{p_actor:actor,p_payload:payload}):action.startsWith('snapshot-')?client.rpc('todo_v3_snapshot_epoch2',{p_actor:actor,p_action:action,p_payload:payload}):client.rpc('todo_v3_sync_epoch2',{p_actor:actor,p_action:action,p_payload:payload}));
 if(error){if(error.code==='TV301')throw new SyncResponseTooLarge('sync response exceeds database budget');if(error.code==='42501')throw new AccessDenied('forbidden');if(error.code==='22023')throw new InvalidDatabaseRequest('invalid request');throw Error('database request failed')}
 return data as T;
}
async function verify(token:string){
 const {data,error}=await client.auth.getUser(token);
 if(error){if(error.status===400||error.status===401||error.status===403)return null;throw Error('auth unavailable')}
 return data.user?.id??null;
}
const handler=createSyncHandler({
 devices:(actor,scope,afterId,limit)=>rpc<DevicePage>(actor,'devices',{...scope,afterId,limit}),
 schedule:(actor,scope)=>rpc<ScheduleResult>(actor,'schedule',scope),
 connectAccount:(actor,deviceId)=>rpc<AccountHandshake>(actor,'connect-account',{protocolVersion:1,deviceId}),
 handshake:(actor,request)=>rpc<Handshake>(actor,'handshake',request),
 revoke:async(actor,scope,targetDeviceId)=>{await rpc(actor,'revoke',{...scope,targetDeviceId})},
 bootstrap:(actor,scope)=>rpc<Bootstrap>(actor,'bootstrap',scope),
 bootstrapPage:(actor,scope,expected,afterId,limit)=>rpc<BootstrapPage>(actor,'bootstrap-page',{...scope,expected,afterId,limit}),
 push:(actor,operation)=>rpc<Receipt>(actor,'push',operation),
 pull:(actor,scope,cursor,limit)=>rpc<PullResponse>(actor,'pull',{...scope,cursor,limit}),
 snapshotOpen:(actor,scope)=>rpc<SnapshotManifest>(actor,'snapshot-open',scope),
 snapshotPage:(actor,scope,snapshotId,afterId)=>rpc<SnapshotPage>(actor,'snapshot-page',{...scope,snapshotId,afterId}),
 snapshotClose:(actor,scope,snapshotId)=>rpc(actor,'snapshot-close',{...scope,snapshotId}),
 commitFragment:(actor,scope,cursor,offset)=>rpc<CommitFragment>(actor,'commit-fragment',{...scope,cursor,offset}),
 ack:async(actor,scope,cursor)=>{await rpc(actor,'ack',{...scope,cursor})}
},verify);
// The cloud bucket has been provisioned and verified. The operator can disable
// transfers explicitly; every transfer still requires a private bounded bucket.
const bucket='todo-v3-attachments',enabled=(Deno.env.get('TODO_V3_ATTACHMENTS_ENABLED')??'true')==='true';
async function privateBucket(){
 const {data,error}=await client.storage.getBucket(bucket);
 if(error||data?.public!==false||typeof data.file_size_limit!=='number'||data.file_size_limit<1||data.file_size_limit>ATTACHMENT_LIMIT)throw Error('private bounded attachment bucket required');
 return client.storage.from(bucket);
}
async function getObject(path:string){
 const store=await privateBucket(),{data,error}=await store.download(path);
 if(error){
  if('statusCode' in error&&String(error.statusCode)==='404')return null;
  throw Error('attachment storage unavailable');
 }
 return await readAttachmentBytes(data);
}
const attachmentHandler=enabled?createAttachmentHandler({
 get:getObject,
 async putIfAbsent(path,bytes){
  const store=await privateBucket(),{error}=await store.upload(path,bytes,{upsert:false,contentType:'application/octet-stream',cacheControl:'0'});
  // Only an authoritative existing-object result is a completed no-op.
  // Avoid sending a new PUT when exact bytes already exist. Any ambiguous
  // upload failure must leave the durable reservation for reconciliation.
  if(error)throw Error('attachment storage write failed');
 }
},(actor,scope,attachmentId,writing)=>rpc<AttachmentRow>(actor,'attachment-authorize',{...scope,attachmentId,writing}),verify,{
 begin:(actor,scope,attachmentId,reservation)=>rpc<AttachmentRow>(actor,'attachment-upload-begin',{...scope,attachmentId,reservation}),
 finish:async(actor,scope,attachmentId,reservation)=>{await rpc(actor,'attachment-upload-finish',{...scope,attachmentId,reservation})}
}):null;
// Explicit origin allowlist for browser/WebView callers. No cookie credentials.
// Known release origins. Operators can override the complete allowlist;
// local QA origins must be explicitly configured, not accepted by wildcard.
const releaseOrigins='https://weepwood.github.io,tauri://localhost,http://tauri.localhost,https://tauri.localhost';
const origins=new Set((Deno.env.get('TODO_V3_ALLOWED_ORIGINS')??releaseOrigins).split(',').map(x=>x.trim()).filter(Boolean));
Deno.serve(async req=>{
 const origin=req.headers.get('origin'),allowed=origin!==null&&origins.has(origin);
 if(origin!==null&&!allowed)return new Response(null,{status:403});
 const cors=allowed?{'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type,apikey,x-client-info','access-control-allow-methods':'POST,OPTIONS','vary':'Origin'}:undefined;
 if(req.method==='OPTIONS')return new Response(null,{status:allowed?204:403,headers:cors});
 const route=readSyncEpochRoute(new URL(req.url).pathname);
 const binary=route==='attachment-upload'||route==='attachment-download';
 const reply=binary?(attachmentHandler?await attachmentHandler(req):new Response(null,{status:404})):await handler(req);
 if(!cors)return reply;
 const headers=new Headers(reply.headers);for(const [k,v] of Object.entries(cors))headers.set(k,v);
 return new Response(reply.body,{status:reply.status,headers});
});
