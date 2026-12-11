import {canonical,exact,uuid} from '../../core/v3/contracts.ts';
import type {DeviceId} from '../../core/v3/contracts.ts';
import {checkScope,connectV3Account,createV3Transport} from './transport.ts';
import type {Scope,Transport} from './transport.ts';
import {createV3Repository} from './repository.ts';
import {openV3IndexedDB} from './indexeddb.ts';
import {openV3WebSession} from './web-session.ts';
import type {V3Session} from './web-session.ts';
import {openBackupWriter} from './backup-capture.ts';
import {boundAttachmentService} from './attachment-service.ts';
import type {AttachmentPort} from './attachment-service.ts';
export type StoragePort={replaceItem?(key:string,expected:string,next:string):void|Promise<void>;getItem(key:string):string|null|Promise<string|null>;setItem(key:string,value:string):void|Promise<void>};
type Credentials={owner:string;accessToken:string};
type OpenSession=(owner:string,scope:Scope,transport:Transport)=>Promise<V3Session>;
type Binding={owner:string;endpoint:string;deviceId:DeviceId;scope:Scope|null};
export type AccountHost=V3Session&{scope:Scope;attachments:AttachmentPort;devices:ReturnType<typeof createV3Transport>['devices'];revoke:ReturnType<typeof createV3Transport>['revoke'];rebind():Promise<void>};
export class AccountChanged extends Error{}
export function accountToken(owner:string,credentials:()=>Promise<Credentials|null>,active:()=>boolean){
 return async()=>{
  if(!active())throw new AccountChanged('account session closed');
  const c=await credentials();
  if(!active()||c?.owner!==owner||!c.accessToken)throw new AccountChanged('account session changed');
  return c.accessToken;
 };
}
// Identity binding is installation metadata, not a source of authorization.
// Never overwrite a cached device/scope after rejection or invalid data.
type AccountHostOptions={owner:string;base:URL;storage:StoragePort;credentials:()=>Promise<Credentials|null>;locks:LockManager|undefined;openSession?:OpenSession;fetcher?:typeof fetch;publishableKey?:string;active?:()=>boolean};
export async function openAccountHost(options:AccountHostOptions):Promise<AccountHost>{
 const writer=await openBackupWriter(options.owner,options.locks);
 try{
  const host=await openAccountHostInner(options);let closing:Promise<void>|undefined;
  return {...host,close:()=>closing??=(async()=>{try{await host.close()}finally{await writer.close()}})()};
 }catch(e){await writer.close();throw e}
}
async function openAccountHostInner(options:AccountHostOptions):Promise<AccountHost>{
 const {owner,base,storage,locks,credentials}=options;uuid(owner,'account');
 if(!locks)throw Error('V3 account lock unavailable');
 const endpoint=base.href.replace(/\/$/,'');
 if(base.username||base.password||base.search||base.hash||base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname)))throw Error('invalid sync endpoint');
 const key='todo-v3-account:'+canonical([owner,endpoint]);
 let active=true;const current=()=>active&&(options.active?.()??true);
 const token=accountToken(owner,credentials,current);
 let resolveReady!:(s:AccountHost)=>void,rejectReady!:(e:unknown)=>void,release!:()=>void;
 const ready=new Promise<AccountHost>((res,rej)=>{resolveReady=res;rejectReady=rej});
 const held=new Promise<void>(res=>{release=res});
 const shared=!options.openSession;
 const lock=locks.request(key,{mode:shared?'shared':'exclusive',ifAvailable:true},async lease=>{
  if(!lease)throw Error('V3 account already open');
  const initialize=async()=>{
  await token();
  const raw=await storage.getItem(key);let binding:Binding;
  if(raw===null){
   binding={owner,endpoint,deviceId:uuid(crypto.randomUUID(),'device'),scope:null};
   await storage.setItem(key,canonical(binding)); // reserve before any network call
  }else{
   const b:unknown=JSON.parse(raw);
   if(!exact(b,['owner','endpoint','deviceId','scope'])||b.owner!==owner||b.endpoint!==endpoint)throw Error('invalid account binding');
   const deviceId=uuid(b.deviceId,'device');
   if(b.scope!==null){checkScope(b.scope);if(b.scope.deviceId!==deviceId)throw Error('account device mismatch')}
   binding={owner,endpoint,deviceId,scope:b.scope};
  }
  const scope=binding.scope??await connectV3Account(base,owner,binding.deviceId,token,options.fetcher,options.publishableKey);
  if(!current())throw new AccountChanged('account session changed');
  if(binding.scope===null)await storage.setItem(key,canonical({...binding,scope}));
  const transport=createV3Transport(base,scope,token,options.fetcher,options.publishableKey);
  const session=await (options.openSession??openV3WebSession)(owner,scope,transport);
  if(!current()){await session.close();throw new AccountChanged('account session changed')}
  return {binding,scope,transport,session};
  };
  const {binding,scope,transport,session}=shared?await locks.request(key+':initialize',{mode:'exclusive'},initialize):await initialize();
  const attachments=boundAttachmentService(session.app,owner,scope,base,token,options.fetcher,options.publishableKey,current);
  let closing:Promise<void>|undefined;
  const close=()=>closing??=(async()=>{active=false;try{await attachments.close();await session.close()}finally{release()}await lock})();
  let rebinding=false;
  resolveReady({...session,scope,attachments,devices:transport.devices,revoke:async target=>{if(target===scope.deviceId)throw Error('请从其他设备撤销本机');await transport.revoke(target)},close,
   async rebind(){
    if(rebinding||closing||!current()||!storage.replaceItem)throw Error('重新绑定不可用');
    rebinding=true;
    try{
     const info=await transport.devices(null,1);if(!info.currentRevoked)throw Error('只有已撤销设备可以重新绑定');
     await attachments.close();await session.app.freezeForRebind();
     await session.close();
     if(!current())throw new AccountChanged('account session changed');
     const next:Binding={owner,endpoint,deviceId:uuid(crypto.randomUUID(),'device'),scope:null};
     if(shared){
      // Never rotate the durable binding while another tab retains a lease.
      // Close this tab before attempting exclusive acquisition; if another
      // tab wins the race the rotation is rejected, not silently forced.
      release();await lock;
      await locks.request(key,{mode:'exclusive',ifAvailable:true},async exclusive=>{
       if(!exclusive)throw Error('请先关闭其他标签页，再重新绑定设备');
       if(!current())throw new AccountChanged('account session changed');
       const workspaceKey='todo-v3-session:'+canonical([owner,scope.workspaceId,scope.deviceId]);
       await locks.request(workspaceKey,{mode:'exclusive',ifAvailable:true},async workspaceLease=>{
        if(!workspaceLease)throw Error('请先关闭其他工作空间标签页');
        const db=await openV3IndexedDB(owner);
        try{
         const repository=createV3Repository(db,scope);
         if((await repository.syncState()).pendingCount!==0||(await repository.conflicts()).length!==0)throw Error('未同步或冲突操作仍在旧设备中，禁止重新绑定');
         if(!current())throw new AccountChanged('account session changed');
         await storage.replaceItem!(key,canonical({...binding,scope}),canonical(next));
        }finally{db.close()}
       });
      });
     }else await storage.replaceItem(key,canonical({...binding,scope}),canonical(next));
    }finally{await close()}
   }
  });
  await held;
 });
 void lock.catch(rejectReady);
 return ready;
}

// Browser identity belongs in the same durable database as its outbox,
// rather than in localStorage, which may be cleared independently.
export function webAccountBinding(owner:string):StoragePort{
 uuid(owner,'account');
 const store=()=>openV3IndexedDB(owner);
 return {
  async getItem(key){
   const db=await store();try{return await db.transact('account-binding','readonly',t=>t.get(key))??null}finally{db.close()}
  },
  async replaceItem(key,expected,next){
   const db=await store();try{await db.transact('account-binding','readwrite',async t=>{
    const raw=await t.get(key);if(raw!==expected)throw Error('账号绑定已变化');
    const a=JSON.parse(expected) as Binding,b=JSON.parse(next) as Binding;
    if(a.owner!==owner||b.owner!==owner||a.endpoint!==b.endpoint||!a.scope||b.scope!==null||a.deviceId===b.deviceId)throw Error('invalid binding rotation');
    uuid(b.deviceId,'device');const archive='archive:'+a.deviceId;
    if(await t.get(archive)!==undefined)throw Error('binding already archived');
    await t.put(archive,expected);await t.put(key,next);
   })}finally{db.close()}
  },
  async setItem(key,value){
   const db=await store();try{await db.transact('account-binding','readwrite',async t=>{
    const raw=await t.get(key),next=JSON.parse(value) as Binding;
    if(raw!==undefined){
     const prior=JSON.parse(raw) as Binding;
     if(prior.owner!==next.owner||prior.endpoint!==next.endpoint||prior.deviceId!==next.deviceId||prior.scope!==null&&canonical(prior.scope)!==canonical(next.scope))throw Error('V3 account binding already established');
    }else if(next.scope!==null)throw Error('V3 device identity must be reserved first');
    await t.put(key,value);
   })}finally{db.close()}
  }
 };
}
