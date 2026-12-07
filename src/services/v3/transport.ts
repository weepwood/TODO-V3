import {SYNC_RESPONSE_BYTES,SYNC_FRAME_BYTES,SYNC_SNAPSHOT_BYTES,jsonBytes} from '../../core/v3/sync-budget.ts';
import {checkSnapshotManifest} from './snapshot-stage.ts';
import type {SnapshotTarget} from './snapshot-stage.ts';
import {checkFragmentManifest,FragmentBudgetExceeded} from './fragment-stage.ts';
import type {FragmentManifest,FragmentTarget} from './fragment-stage.ts';
import {syncEpochRoute} from '../../core/v3/sync-epoch.ts';
import {counter,exact,validateCommit,validateOperation,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {Bootstrap,BootstrapPage,EntityId,EntityRow,Commit,Cursor,DeviceId,Operation,Receipt,WorkspaceId} from '../../core/v3/contracts.ts';
export type Scope={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
export type HandshakeRequest={protocolVersion:1;workspaceId:WorkspaceId;deviceId:DeviceId;createWorkspace:boolean};
export type Handshake=Scope&{protocolVersion:1};
export type AccountHandshake=Handshake&{owner:string};
export type Pull={status:'ok';head:Cursor;commits:Commit[]}|{status:'reset-required';head:Cursor};
export type PullResponse=Pull|FragmentManifest;
export type CommitFragment={status:'ok';workspaceId:WorkspaceId;head:Cursor;from:Cursor;to:Cursor;total:number;fingerprint:string;offset:number;next:number|null;changes:EntityRow[]}|{status:'reset-required';head:Cursor};
export type SnapshotManifest={workspaceId:WorkspaceId;snapshotId:string;cursor:Cursor;total:number};
export type SnapshotPage=({status:'ok';rows:EntityRow[];next:EntityId|null}&SnapshotManifest)|{status:'expired';workspaceId:WorkspaceId;snapshotId:string};
export type DeviceSummary={deviceId:DeviceId;generation:string;revoked:boolean;ackCursor:Cursor};
export type DevicePage={currentRevoked:boolean;canRevoke:boolean;rows:DeviceSummary[];next:DeviceId|null};
export type ScheduleResult={created:number;examined:number};
export interface Transport{
 schedule?():Promise<ScheduleResult>;
 bootstrap():Promise<Bootstrap>;
 bootstrapInto?(target:SnapshotTarget,minimum:Cursor,resumeMinimum?:Cursor):Promise<void>;
 push(op:Operation):Promise<Receipt>;
 pull(cursor:Cursor,limit:number,target?:FragmentTarget):Promise<Pull>;
 ack(cursor:Cursor):Promise<void>;
}
export function checkScope(v:unknown):asserts v is Scope{
 if(!exact(v,['workspaceId','deviceId','generation']))throw Error('invalid scope');
 uuid(v.workspaceId,'workspace');uuid(v.deviceId,'device');counter(v.generation,'revision');
}
export class SyncTransportError extends Error{
 readonly retryable:boolean;readonly status?:number;readonly retryAfterMs?:number;
 constructor(message:string,retryable:boolean,status?:number,retryAfterMs?:number){super(message);this.name='SyncTransportError';this.retryable=retryable;this.status=status;this.retryAfterMs=retryAfterMs}
}
// Fetch adapter. The URL must be configured by the application; credentials
// are resolved at request time, never stored in the outbox.
function requester(base:URL,token:()=>Promise<string>,fetcher:typeof fetch,publishableKey?:string){
 if(base.username||base.password||base.search||base.hash)throw Error('invalid sync endpoint');
 if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('secure transport required');
 const call=async<T>(route:string,payload:unknown):Promise<T>=>{
  const access=await token();if(!access||/[\r\n]/.test(access))throw Error('authentication required');
  const url=new URL(base.href.replace(/\/$/,'')+'/'+syncEpochRoute(route));
  let r:Response;
  try{r=await fetcher(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json',authorization:'Bearer '+access,...(publishableKey?{apikey:publishableKey}:{})},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)})}
  catch(e){if(e instanceof TypeError||e instanceof DOMException&&['TimeoutError','NetworkError'].includes(e.name))throw new SyncTransportError('sync network failure',true);throw e}
  if(!r.ok){
   const value=r.headers.get('retry-after');const seconds=value!==null&&/^[0-9]+$/.test(value)?Number(value):null;
   throw new SyncTransportError('sync HTTP '+r.status+([404,426].includes(r.status)?'：客户端与同步服务版本不兼容，请升级后重试（本机数据及待同步操作保留）':r.status===413?'：同步数据超出字节预算（本机数据及待同步操作保留）':''),[408,429,502,503,504].includes(r.status),r.status,seconds===null?undefined:seconds*1000);
  }
  // Content-Length may be absent, compressed, or dishonest. Bound the
  // decoded stream before parsing; never publish a partially received page.
  const reader=r.body?.getReader();if(!reader)throw Error('missing sync response');
  const chunks:Uint8Array[]=[];let size=0;
  try{
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>SYNC_RESPONSE_BYTES){void reader.cancel().catch(()=>{});throw new SyncTransportError('同步响应超出字节预算；本机数据及待同步操作保留',false,413)}
    chunks.push(value);
   }
  }catch(e){
   if(e instanceof TypeError||e instanceof DOMException&&['TimeoutError','NetworkError','AbortError'].includes(e.name))throw new SyncTransportError('sync network failure',true);
   throw e;
  }finally{reader.releaseLock()}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as T;
 };
 return call;
}
export async function connectV3Account(base:URL,owner:string,deviceId:DeviceId,token:()=>Promise<string>,fetcher:typeof fetch=fetch,publishableKey?:string):Promise<Scope>{
 uuid(owner,'account');uuid(deviceId,'device');
 const response=await requester(base,token,fetcher,publishableKey)<AccountHandshake>('connect-account',{protocolVersion:1,deviceId});
 if(!exact(response,['protocolVersion','workspaceId','deviceId','generation','owner'])||response.protocolVersion!==1||response.deviceId!==deviceId||response.owner!==owner)throw Error('invalid account connection');
 const scope={workspaceId:response.workspaceId,deviceId:response.deviceId,generation:response.generation};checkScope(scope);return scope;
}
export async function handshakeV3(base:URL,request:HandshakeRequest,token:()=>Promise<string>,fetcher:typeof fetch=fetch,publishableKey?:string):Promise<Handshake>{
 const response=await requester(base,token,fetcher,publishableKey)<Handshake>('handshake',request);
 if(!exact(response,['protocolVersion','workspaceId','deviceId','generation'])||response.protocolVersion!==1||response.workspaceId!==request.workspaceId||response.deviceId!==request.deviceId)throw Error('invalid handshake reply');
 checkScope({workspaceId:response.workspaceId,deviceId:response.deviceId,generation:response.generation});return response;
}
export function createV3Transport(base:URL,scope:Scope,token:()=>Promise<string>,fetcher:typeof fetch=fetch,publishableKey?:string,options:{fixedSnapshot?:boolean}={}):Transport&{revoke(target:DeviceId):Promise<void>;devices(afterId?:DeviceId|null,limit?:number):Promise<DevicePage>}{
 checkScope(scope);const call=requester(base,token,fetcher,publishableKey);
 const fixedBootstrap=async(minimum:Cursor):Promise<Bootstrap>=>{
  for(let attempt=0;attempt<3;attempt++){
   const m=await call<SnapshotManifest>('snapshot-open',scope);
   if(!exact(m,['workspaceId','snapshotId','cursor','total'])||m.workspaceId!==scope.workspaceId||BigInt(counter(m.cursor,'cursor'))<BigInt(minimum)||!Number.isInteger(m.total)||m.total<0||m.total>100000)throw Error('invalid snapshot manifest');
   const snapshotId=uuid(m.snapshotId,'snapshot'),rows:EntityRow[]=[];let afterId:EntityId|null=null,bytes=0;
   try{
    for(let page=0;page<100000;page++){
     const p:SnapshotPage=await call<SnapshotPage>('snapshot-page',{...scope,snapshotId,afterId});
     if(p.workspaceId!==scope.workspaceId||p.snapshotId!==snapshotId)throw Error('snapshot scope mismatch');
     if(p.status==='expired'){
      if(!exact(p,['status','workspaceId','snapshotId']))throw Error('invalid snapshot expiration');
      minimum=m.cursor;break;
     }
     if(!exact(p,['status','workspaceId','snapshotId','cursor','total','rows','next'])||p.status!=='ok'||p.cursor!==m.cursor||p.total!==m.total||!Array.isArray(p.rows)||p.rows.length>100||rows.length+p.rows.length>m.total)throw Error('invalid snapshot page');
     for(const row of p.rows){
      validateRow(row,scope.workspaceId);if(afterId!==null&&row.id<=afterId)throw Error('snapshot order mismatch');
      bytes+=jsonBytes(row)+2;if(bytes>SYNC_SNAPSHOT_BYTES)throw new SyncTransportError('快照超出暂存预算；本机数据保留',false,413);
      rows.push(row);afterId=row.id;
     }
     if(p.next===null){if(rows.length!==m.total)throw Error('incomplete snapshot');return {workspaceId:scope.workspaceId,cursor:m.cursor,rows}}
     if(!p.rows.length||rows.length>=m.total||uuid(p.next,'entity')!==afterId)throw Error('invalid snapshot continuation');
     if(page===99999)throw Error('snapshot page limit reached');
    }
   }finally{
    // Cleanup is best effort; a lost close or revoked device cannot publish partial data.
    try{await call('snapshot-close',{...scope,snapshotId})}catch{/* server TTL bounds access */}
   }
  }
  throw Error('snapshot expired repeatedly');
 };
 const closeSnapshot=async(snapshotId:string)=>{try{await call('snapshot-close',{...scope,snapshotId})}catch{/* TTL limits abandoned image access */}};
 const bootstrapInto=async(target:SnapshotTarget,minimum:Cursor,resumeMinimum:Cursor=minimum)=>{
  let progress=await target.snapshotProgress();
  // A saved snapshot may precede the newly observed head. The server checks
  // its floor and authorization on every page; only the live local cursor
  // is an absolute minimum for resuming an already opened snapshot.
  if(progress&&BigInt(progress.cursor)<BigInt(resumeMinimum)){await target.discardSnapshot(progress);await closeSnapshot(progress.snapshotId);progress=null}
  if(!progress){
   const p=await call<BootstrapPage>('bootstrap-page',{...scope,expected:null,afterId:null,limit:100});
   if(!exact(p,['status','workspaceId','cursor','rows','next'])||p.status!=='ok'||p.workspaceId!==scope.workspaceId||BigInt(counter(p.cursor,'cursor'))<BigInt(minimum)||!Array.isArray(p.rows)||p.rows.length>100)throw Error('invalid bootstrap page');
   let last:EntityId|null=null;
   for(const row of p.rows){validateRow(row,scope.workspaceId);if(last!==null&&row.id<=last)throw Error('bootstrap order mismatch');last=row.id}
   if(p.next===null){await target.bootstrap({workspaceId:scope.workspaceId,cursor:p.cursor,rows:p.rows});return}
   if(!p.rows.length||uuid(p.next,'entity')!==last)throw Error('invalid bootstrap continuation');
   minimum=p.cursor;
  }
  for(let attempt=0;attempt<3;attempt++){
   if(!progress){
    const m=await call<SnapshotManifest>('snapshot-open',scope);checkSnapshotManifest(m,scope.workspaceId,minimum);
    try{progress=await target.beginSnapshot(m)}catch(e){await closeSnapshot(m.snapshotId);throw e}
   }
   const sid=progress.snapshotId;
   // Even a completed stage must revalidate the server lease before publish.
   // Each committed page and its checkpoint are persisted in one local transaction.
   for(let page=0;page<100001;page++){
    const response=await call<SnapshotPage>('snapshot-page',{...scope,snapshotId:sid,afterId:progress.afterId});
    if(response.status==='expired'){
     if(!exact(response,['status','workspaceId','snapshotId'])||response.workspaceId!==scope.workspaceId||response.snapshotId!==sid)throw Error('invalid snapshot expiration');
     if(BigInt(progress.cursor)>BigInt(minimum))minimum=progress.cursor;await target.discardSnapshot(progress);await closeSnapshot(sid);progress=null;break;
    }
    // Malformed responses never overwrite previously verified pages. Keep the
    // checkpoint so transient transport or storage failures can resume.
    progress=await target.appendSnapshot(progress,response);
    if(progress.complete){await target.publishSnapshot(progress);await closeSnapshot(sid);return}
    if(page===100000)throw Error('snapshot page limit reached');
   }
  }
  throw Error('snapshot expired repeatedly');
 };
 return {
  bootstrapInto,
  async devices(afterId=null,limit=50){
   if(afterId!==null)uuid(afterId,'device');if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid device page');
   const p=await call<DevicePage>('devices',{...scope,afterId,limit});
   if(!exact(p,['currentRevoked','canRevoke','rows','next'])||typeof p.currentRevoked!=='boolean'||typeof p.canRevoke!=='boolean'||!Array.isArray(p.rows)||p.rows.length>limit||p.currentRevoked&&(p.canRevoke||p.rows.length!==0||p.next!==null))throw Error('invalid device page');
   let previous=afterId;for(const r of p.rows){if(!exact(r,['deviceId','generation','revoked','ackCursor'])||typeof r.revoked!=='boolean')throw Error('invalid device row');uuid(r.deviceId,'device');counter(r.generation,'revision');counter(r.ackCursor,'cursor');if(previous!==null&&r.deviceId<=previous)throw Error('invalid device order');previous=r.deviceId}
   if(p.next!==null&&(p.rows.length!==limit||uuid(p.next,'device')!==previous))throw Error('invalid device continuation');
   return p;
  },
  async revoke(target){uuid(target,'device');await call('revoke',{...scope,targetDeviceId:target})},
  async bootstrap(){
   // Every page observes the same workspace head, or the partial result is
   // discarded. No local write occurs before the complete validated image.
   for(let attempt=0;attempt<3;attempt++){
    let expected:Cursor|null=null,afterId:EntityId|null=null;const rows:EntityRow[]=[];
    for(let page=0;page<10000;page++){
     const p:BootstrapPage=await call<BootstrapPage>('bootstrap-page',{...scope,expected,afterId,limit:100});
     if(p.workspaceId!==scope.workspaceId)throw Error('bootstrap page scope mismatch');
     const cursor:Cursor=counter(p.cursor,'cursor');
     if(p.status==='restart'){
      if(!exact(p,['status','workspaceId','cursor'])||expected===null||BigInt(cursor)<=BigInt(expected))throw Error('invalid bootstrap restart');
      break;
     }
     if(!exact(p,['status','workspaceId','cursor','rows','next'])||p.status!=='ok'||expected!==null&&cursor!==expected||!Array.isArray(p.rows)||p.rows.length>100)throw Error('invalid bootstrap page');
     expected=cursor;
     for(const row of p.rows){validateRow(row,scope.workspaceId);if(afterId!==null&&row.id<=afterId)throw Error('bootstrap order mismatch');rows.push(row);afterId=row.id}
     if(p.next===null)return {workspaceId:scope.workspaceId,cursor,rows};
     if(p.rows.length===0||uuid(p.next,'entity')!==afterId)throw Error('invalid bootstrap continuation');
     if(options.fixedSnapshot!==false)return fixedBootstrap(cursor);
     if(page===9999)throw Error('bootstrap page limit reached');
    }
   }
   throw Error('workspace changed during bootstrap');
  },
  async schedule(){
   const result=await call<ScheduleResult>('schedule',scope);
   if(!exact(result,['created','examined'])||!Number.isInteger(result.created)||result.created<0||result.created>20||!Number.isInteger(result.examined)||result.examined<result.created||result.examined>140)throw Error('invalid schedule result');
   return result;
  },
  async ack(cursor){counter(cursor,'cursor');await call('ack',{...scope,cursor})},
  push(op){validateOperation(op);if(op.workspaceId!==scope.workspaceId||op.deviceId!==scope.deviceId||op.generation!==scope.generation)throw Error('scope mismatch');return call<Receipt>('push',op)},
  async pull(cursor,limit,target){
   counter(cursor,'cursor');if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid page size');
   const p=await call<PullResponse>('pull',{...scope,cursor,limit});
   if(p.status==='fragment-required'){
    checkFragmentManifest(p,cursor);
    const {to,head}=p;
    if(target){
     let progress=await target.beginFragment(p);
     while(progress.offset<progress.total){
      const part=await call<CommitFragment>('commit-fragment',{...scope,cursor,offset:progress.offset});
      if(part.status==='reset-required'){
       if(!exact(part,['status','head'])||BigInt(counter(part.head,'cursor'))<BigInt(progress.head))throw Error('invalid fragment reset');
       return part;
      }
      try{progress=await target.appendFragment(progress,part)}catch(e){
       if(e instanceof FragmentBudgetExceeded)throw new SyncTransportError('完整提交帧超出暂存预算；本机数据及待同步操作保留',false,413);
       throw e;
      }
     }
     const frame=await target.stagedCommit(progress);
     validateCommit(frame,scope.workspaceId,cursor);
     return {status:'ok',head:progress.head,commits:[frame]};
    }
    const changes:EntityRow[]=[],seen=new Set<EntityId>();let offset=0,latestHead=head,bytes=jsonBytes({workspaceId:scope.workspaceId,from:cursor,to,changes:[]});
    // No fragment is exposed to the repository. A retry restarts the entire
    // immutable frame; compaction triggers the existing bootstrap recovery.
    while(offset<p.total){
     const part=await call<CommitFragment>('commit-fragment',{...scope,cursor,offset});
     if(part.status==='reset-required'){
      if(!exact(part,['status','head'])||BigInt(counter(part.head,'cursor'))<BigInt(latestHead))throw Error('invalid fragment reset');
      return part;
     }
     if(!exact(part,['status','workspaceId','head','from','to','total','fingerprint','offset','next','changes'])||part.status!=='ok'||part.workspaceId!==scope.workspaceId||part.from!==cursor||part.to!==to||part.total!==p.total||part.fingerprint!==p.fingerprint||part.offset!==offset||BigInt(counter(part.head,'cursor'))<BigInt(latestHead)||!Array.isArray(part.changes)||part.changes.length<1||part.changes.length>100||offset+part.changes.length>p.total)throw Error('invalid commit fragment');
     const next=offset+part.changes.length;
     if(part.next!==(next===p.total?null:next))throw Error('invalid fragment continuation');
     latestHead=part.head;
     for(const row of part.changes){
      validateRow(row,scope.workspaceId);if(seen.has(row.id))throw Error('duplicate change');seen.add(row.id);
      bytes+=jsonBytes(row)+(changes.length?1:0);
      if(bytes>SYNC_FRAME_BYTES)throw new SyncTransportError('完整提交帧超出暂存预算；本机数据及待同步操作保留',false,413);
      changes.push(row);
     }
     offset=next;
    }
    const frame={workspaceId:scope.workspaceId,from:cursor,to,changes};
    validateCommit(frame,scope.workspaceId,cursor);return {status:'ok',head:latestHead,commits:[frame]};
   }
   if(p.status==='reset-required'){
    if(!exact(p,['status','head'])||BigInt(counter(p.head,'cursor'))<=BigInt(cursor))throw Error('invalid reset');
   }else if(!exact(p,['status','head','commits'])||p.status!=='ok'||!Array.isArray(p.commits)||p.commits.length>limit||BigInt(counter(p.head,'cursor'))<BigInt(cursor))throw Error('invalid pull');
   return p;
  }
 };
}
