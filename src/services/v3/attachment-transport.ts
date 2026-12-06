import {syncEpochRoute} from '../../core/v3/sync-epoch.ts';
import {exact,validateRow} from '../../core/v3/contracts.ts';
import type {AttachmentRow} from '../../core/v3/contracts.ts';
import {checkScope} from './transport.ts';
import type {Scope} from './transport.ts';
import {readAttachmentBytes,readBoundedAttachment,verifyAttachmentBytes} from './attachment-binary.ts';
// Only a configured, trusted server can receive file bytes. The manifest is
// synced first; uploads/downloads are separately retriable and hash verified.
export function createV3AttachmentTransport(base:URL,scope:Scope,token:()=>Promise<string>,fetcher:typeof fetch=fetch,publishableKey?:string){
 checkScope(scope);
 if(base.username||base.password||base.search||base.hash||base.protocol!=='https:'&&!(base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('invalid attachment endpoint');
 const endpoint=base.href.replace(/\/$/,'');
 async function call(row:AttachmentRow,route:string,body?:ArrayBuffer){
  validateRow(row,scope.workspaceId);if(row.kind!=='attachment'||row.archived)throw Error('attachment unavailable');
  const access=await token();if(!access||/[\r\n]/.test(access))throw Error('authentication required');
  const url=new URL(endpoint+'/'+syncEpochRoute(route));for(const [k,v] of Object.entries({...scope,attachmentId:row.id}))url.searchParams.set(k,v);
  const r=await fetcher(url,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+access,'content-type':'application/octet-stream',...(publishableKey?{apikey:publishableKey}:{})},body,signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error('attachment HTTP '+r.status+(r.status===426?'：请升级客户端与同步服务':''));
  return r;
 }
 return {
  async upload(row:AttachmentRow,blob:Blob){
   const bytes=await readAttachmentBytes(blob);await verifyAttachmentBytes(bytes,row);
   const response=await call(row,'attachment-upload',bytes),reply=await response.json();
   if(!exact(reply,['stored'])||reply.stored!==true)throw Error('invalid attachment upload reply');
  },
  async download(row:AttachmentRow):Promise<Blob>{
   const r=await call(row,'attachment-download');
   const bytes=await readBoundedAttachment(r.body,row.size);await verifyAttachmentBytes(bytes,row);
   return new Blob([bytes],{type:'application/octet-stream'});
  }
 };
}
