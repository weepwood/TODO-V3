import {canonical,uuid} from '../../core/v3/contracts.ts';
import {openV3Application} from './application.ts';
import {openV3IndexedDB} from './indexeddb.ts';
import {checkScope} from './transport.ts';
import type {Scope,Transport} from './transport.ts';
export type V3Application=Awaited<ReturnType<typeof openV3Application>>;
export type V3Session={app:V3Application;close:()=>Promise<void>;native?:{invoke:<T>(cmd:string,args:Record<string,unknown>)=>Promise<T>}};
/** Shared browser lifetime lease excludes old exclusive clients. IndexedDB
 * serializes local writes; bootstrap/sync and external deliveries still have
 * separate exclusive locks. No application data is sent over the channel. */
export async function openV3WebSession(owner:string,scope:Scope,transport:Transport,locks:LockManager|undefined=globalThis.navigator?.locks):Promise<V3Session>{
 if(owner!=='guest')uuid(owner,'account');checkScope(scope);
 if(!locks)throw Error('V3 workspace lock unavailable');
 if(typeof BroadcastChannel==='undefined')throw Error('V3 multi-tab communication unavailable');
 const name='todo-v3-session:'+canonical([owner,scope.workspaceId,scope.deviceId]);
 let release!:()=>void;
 const held=new Promise<void>(resolve=>{release=resolve});
 let resolveSession!:(s:V3Session)=>void,rejectSession!:(e:unknown)=>void;
 const ready=new Promise<V3Session>((resolve,reject)=>{resolveSession=resolve;rejectSession=reject});
 const request=locks.request(name,{mode:'shared',ifAvailable:true},async lock=>{
  if(!lock)throw Error('V3 workspace already open');
  const store=await openV3IndexedDB(owner);
  let channel:BroadcastChannel|undefined,unlisten=()=>{};
  try{
   channel=new BroadcastChannel(name+':'+scope.generation);
   const signal=channel;
   const exclusive=async<T>(kind:'sync'|'delivery',work:()=>Promise<T>):Promise<T>=>await locks.request(name+':'+kind,{mode:'exclusive'},work);
   const app=await exclusive('sync',()=>openV3Application(store,scope,transport,undefined,{exclusive,changed:()=>signal.postMessage('changed')}));
   let seen=await app.catalogVersion();
   const inspect=()=>{void app.catalogVersion().then(v=>{if(BigInt(v)>BigInt(seen)){seen=v;app.refreshFromPeer()}},()=>{})};
   // Always read the database rather than trusting message payloads. The
   // focus check covers suspended tabs and messages missed during startup.
   signal.onmessage=e=>{if(e.data==='changed')inspect()};
   globalThis.addEventListener('focus',inspect);
   globalThis.document?.addEventListener('visibilitychange',inspect);
   unlisten=()=>{globalThis.removeEventListener('focus',inspect);globalThis.document?.removeEventListener('visibilitychange',inspect)};
   inspect();
   let closing:Promise<void>|undefined;
   resolveSession({app,close:()=>closing??=(async()=>{try{unlisten();signal.onmessage=null;await app.dispose()}finally{release()}await request})()});
   await held;
  }finally{unlisten();channel?.close();store.close()}
 });
 void request.catch(rejectSession);
 return ready;
}
