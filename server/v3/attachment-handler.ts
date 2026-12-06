import {readSyncEpochRoute,SYNC_UPGRADE_REQUIRED} from '../../src/core/v3/sync-epoch.ts';
import {canonical,uuid,validateRow} from '../../src/core/v3/contracts.ts';
import type {AttachmentRow,EntityId} from '../../src/core/v3/contracts.ts';
import {checkScope} from '../../src/services/v3/transport.ts';
import type {Scope} from '../../src/services/v3/transport.ts';
import {readBoundedAttachment,verifyAttachmentBytes} from '../../src/services/v3/attachment-binary.ts';
import {AccessDenied} from './handler.ts';
/** Private provider. putIfAbsent must be atomic and must not overwrite an
 * existing object. No browser receives credentials or signed object URLs. */
export interface PrivateAttachmentObjects{
 get(key:string):Promise<ArrayBuffer|null>;
 putIfAbsent(key:string,bytes:ArrayBuffer):Promise<void>;
}
type Authorize=(actor:string,scope:Scope,attachmentId:EntityId,writing:boolean)=>Promise<AttachmentRow>;
export interface UploadReservations {
 begin(actor:string,scope:Scope,id:EntityId,token:string):Promise<AttachmentRow>;
 finish(actor:string,scope:Scope,id:EntityId,token:string):Promise<void>;
}
export function createAttachmentHandler(objects:PrivateAttachmentObjects,authorize:Authorize,verify:(token:string)=>Promise<string|null>,reservations:UploadReservations){
 const json=(status:number,error:string)=>new Response(JSON.stringify({error}),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
 return async(req:Request):Promise<Response>=>{
  if(req.method!=='POST')return json(405,'method-not-allowed');
  const token=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];if(!token)return json(401,'unauthorized');
  let actor:string|null;
  try{actor=await verify(token);if(actor!==null)uuid(actor,'user')}catch{return json(503,'authentication-unavailable')}
  if(!actor)return json(401,'unauthorized');
  let scope:Scope,id:EntityId,writing:boolean;
  try{
   const u=new URL(req.url),route=readSyncEpochRoute(u.pathname),q=u.searchParams;
   if(route===null)return json(426,SYNC_UPGRADE_REQUIRED);
   if(route!=='attachment-upload'&&route!=='attachment-download')return json(404,'not-found');
   if([...q.keys()].sort().join(',')!=='attachmentId,deviceId,generation,workspaceId')throw Error('invalid query');
   const s={workspaceId:q.get('workspaceId'),deviceId:q.get('deviceId'),generation:q.get('generation')};checkScope(s);scope=s;id=uuid(q.get('attachmentId'),'entity');writing=route==='attachment-upload';
  }catch{return json(400,'invalid-request')}
  const resolve=async()=>{
   const row=await authorize(actor,scope,id,writing);validateRow(row,scope.workspaceId);
   if(row.kind!=='attachment'||row.id!==id||row.archived)throw new AccessDenied('attachment unavailable');
   return row;
  };
  try{
   const row=await resolve();
   // Content identity, not filename, determines the private object path.
   const key=scope.workspaceId+'/'+row.id+'/'+row.sha256;
   const verifyStillAuthorized=async()=>{
    const current=await resolve();if(canonical(current)!==canonical(row))throw new AccessDenied('attachment changed');
   };
   if(writing){
    let bytes:ArrayBuffer;
    try{bytes=await readBoundedAttachment(req.body,row.size);await verifyAttachmentBytes(bytes,row)}catch{return json(400,'attachment-integrity')}
    const reservation=crypto.randomUUID();
    const reserved=await reservations.begin(actor,scope,id,reservation);
    // If the provider's write result is ambiguous, keep the durable
    // reservation. Expiring it could race an eventually completed upload.
    let safeToRelease=true;
    try{
     validateRow(reserved,scope.workspaceId);
     if(canonical(reserved)!==canonical(row))throw new AccessDenied('attachment changed');
     const existing=await objects.get(key);
     if(existing!==null)await verifyAttachmentBytes(existing,row);
     else{
      safeToRelease=false;
      await objects.putIfAbsent(key,bytes);
      safeToRelease=true;
     }
     const stored=await objects.get(key);if(stored===null)throw Error('attachment write not confirmed');
     await verifyAttachmentBytes(stored,row);await verifyStillAuthorized();
     return new Response(JSON.stringify({stored:true}),{headers:{'content-type':'application/json','cache-control':'no-store'}});
    }finally{if(safeToRelease)await reservations.finish(actor,scope,id,reservation)}
   }
   const bytes=await objects.get(key);if(bytes===null)return json(404,'attachment-missing');
   await verifyAttachmentBytes(bytes,row);await verifyStillAuthorized();
   return new Response(bytes,{headers:{'content-type':'application/octet-stream','content-disposition':'attachment','cache-control':'no-store','x-content-type-options':'nosniff'}});
  }catch(e){return e instanceof AccessDenied?json(403,'forbidden'):json(503,'attachment-unavailable')}
 };
}
