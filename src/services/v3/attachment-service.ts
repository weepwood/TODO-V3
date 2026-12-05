import {uuid} from '../../core/v3/contracts.ts';
import type {AttachmentRow,Cursor,EntityId} from '../../core/v3/contracts.ts';
import {describeV3Attachment,openV3AttachmentCache} from './attachment-cache.ts';
import {createV3AttachmentTransport} from './attachment-transport.ts';
import type {Scope} from './transport.ts';
import type {V3Application} from './web-session.ts';

type App=Pick<V3Application,'find'|'findConfirmed'|'executeFromView'|'sync'>;
type Cache=Awaited<ReturnType<typeof openV3AttachmentCache>>;
type Remote=ReturnType<typeof createV3AttachmentTransport>;
export type AttachmentPort=Omit<ReturnType<typeof createAttachmentService>,'close'>;
// Only a bound account host creates this port. Domain metadata and bytes
// remain separate; an optimistic manifest is never evidence of cloud bytes.
export function createAttachmentService(app:App,scope:Scope,openCache:()=>Promise<Cache>,remote:Remote,active:()=>boolean=()=>true){
 let closed=false,cache:Promise<Cache>|undefined;
 const pending=new Set<Promise<unknown>>();
 const check=()=>{if(closed||!active())throw Error('附件会话已关闭')};
 const getCache=()=>cache??=openCache().catch(e=>{cache=undefined;throw e});
 function run<A extends unknown[],T>(fn:(...args:A)=>Promise<T>){
  return (...args:A)=>{try{check()}catch(e){return Promise.reject(e)}
   const p=Promise.resolve().then(()=>{check();return fn(...args)});pending.add(p);void p.then(()=>pending.delete(p),()=>pending.delete(p));return p};
 }
 async function current(id:EntityId){
  uuid(id,'entity');const row=await app.find(id);check();
  if(row?.kind!=='attachment'||row.archived||row.workspaceId!==scope.workspaceId)throw Error('附件已不可用');
  return row;
 }
 const same=(a:AttachmentRow,b:AttachmentRow)=>a.id===b.id&&a.workspaceId===b.workspaceId&&a.taskId===b.taskId&&a.sha256===b.sha256&&a.size===b.size&&a.name===b.name;
 async function authority(id:EntityId){
  const local=await current(id),row=await app.findConfirmed(id);check();
  if(row?.kind!=='attachment'||row.archived||!same(row,local))throw Error('请先同步附件清单，等待云端确认');
  return row;
 }
 const inspect=run(async(id:EntityId)=>{
  const row=await current(id),confirmed=await app.findConfirmed(id);check();
  const local=await (await getCache()).availability(row);check();
  return {local,confirmed:confirmed?.kind==='attachment'&&!confirmed.archived&&same(row,confirmed)};
 });
 const attach=run(async(taskId:EntityId,file:File,version:Cursor)=>{
  const task=await app.find(taskId);check();
  if(task?.kind!=='task'||task.status!=='pending'||task.workspaceId!==scope.workspaceId)throw Error('任务已不可编辑');
  const fields=await describeV3Attachment(file.name,file);check();const id=uuid(crypto.randomUUID(),'entity');
  // The manifest is committed first. If a cache write fails, keep the
  // manifest and explicitly ask for the same file again; no ghost bytes or
  // invisible orphan cache entry can be created before a domain operation.
  await app.executeFromView({type:'attachment.create',id,taskId,...fields},version);check();
  const row=await current(id);
  try{await (await getCache()).put(row,file)}catch(e){return {row,cached:false,warning:'附件清单已保存，但本机文件缓存失败；请保留原文件并重新选择。'+String(e)}}
  check();return {row,cached:true,warning:''};
 });
 const recoverLocal=run(async(id:EntityId,file:Blob)=>{
  const row=await current(id);await (await getCache()).put(row,file);check();
 });
 const upload=run(async(id:EntityId)=>{
  // A manual sync request is not sufficient evidence: verify the actual
  // confirmed manifest and the exact immutable byte hash.
  await app.sync();check();const row=await authority(id),blob=await (await getCache()).read(row);check();
  if(!blob)throw Error('本机缺少文件，请重新选择原文件');
  await remote.upload(row,blob);check();await authority(id);
 });
 const download=run(async(id:EntityId)=>{
  const row=await current(id),c=await getCache(),local=await c.read(row);check();
  if(local){const latest=await current(id);if(!same(row,latest))throw Error('附件已变化');return {name:row.name,blob:local,cached:true}}
  const confirmed=await authority(id);const blob=await remote.download(confirmed);check();
  await authority(id);let cached=true;try{await c.put(confirmed,blob)}catch{cached=false}
  check();await authority(id);return {name:row.name,blob,cached};
 });
 return {inspect,attach,recoverLocal,upload,download,async close(){closed=true;await Promise.allSettled([...pending]);try{(await cache)?.close()}catch{}}};
}
export function boundAttachmentService(app:App,owner:string,scope:Scope,base:URL,token:()=>Promise<string>,fetcher?:typeof fetch,publishableKey?:string,active?:()=>boolean){
 return createAttachmentService(app,scope,()=>openV3AttachmentCache(owner,scope.workspaceId),createV3AttachmentTransport(base,scope,token,fetcher,publishableKey),active);
}
