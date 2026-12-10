import {scheduleIndexMaintenance} from './index-maintenance.ts';
import {createCapacityMonitor} from './storage-pressure.ts';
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
  let channel:BroadcastChannel|undefined,unlisten=()=>{},maintenance:ReturnType<typeof scheduleIndexMaintenance>|undefined;
  try{
   channel=new BroadcastChannel(name+':'+scope.generation);
   const signal=channel;
   const exclusive=async<T>(kind:'sync'|'delivery',work:()=>Promise<T>):Promise<T>=>await locks.request(name+':'+kind,{mode:'exclusive'},work);
   const priorityName=name+':'+scope.generation+':foreground';
   // Shared foreground leases can overlap; maintenance requests an exclusive
   // lease only if immediately available. Never queue maintenance ahead of UI.
   const foreground=async<T>(work:()=>Promise<T>):Promise<T>=>{
    signal.postMessage('foreground');maintenance?.pause();
    return await locks.request(priorityName,{mode:'shared'},work);
   };
   const storage=globalThis.navigator?.storage,capacity=createCapacityMonitor(typeof storage?.estimate==='function'?()=>storage.estimate():undefined);
   const app=await exclusive('sync',()=>openV3Application(store,scope,transport,undefined,{exclusive,changed:()=>signal.postMessage('changed'),deferIndexes:true,capacity,foreground}));
   let seen=await app.catalogVersion(),seenIndexes=JSON.stringify(await app.indexMaintenanceStatus());
   const inspect=()=>{void app.catalogVersion().then(v=>{if(BigInt(v)>BigInt(seen)){seen=v;app.refreshFromPeer()}},()=>{})};
   // Always read the database rather than trusting message payloads. The
   // focus check covers suspended tabs and messages missed during startup.
   const inspectIndexes=()=>{void app.indexMaintenanceStatus().then(status=>{const key=JSON.stringify(status);if(key!==seenIndexes){seenIndexes=key;app.refreshFromIndexes()}},()=>{})};
   maintenance=scheduleIndexMaintenance({capacity,status:app.indexMaintenanceStatus,steps:[app.maintainSearchIndex,app.maintainBrowseIndex,app.maintainPlanningIndex,app.maintainStatisticsIndex,app.maintainReviewIndex,app.maintainTaskFocusIndex,app.maintainSessionIndex,app.maintainListStatisticsAggregate,app.maintainStatisticsAggregate,app.maintainPartitions,app.maintainEvidence,app.maintainReviewReport],busy:app.indexMaintenanceBusy,lease:async work=>await locks.request(name+':'+scope.generation+':index-maintenance',{mode:'exclusive',ifAvailable:true},async lock=>{if(!lock)return false;return await locks.request(priorityName,{mode:'exclusive',ifAvailable:true},async priority=>{if(!priority)return false;await work();return true})}),activity:()=>signal.postMessage('foreground'),quotaChanged:cooldown=>{if(cooldown.failures)signal.postMessage({kind:'maintenance-quota',...cooldown})},changed:()=>{inspectIndexes();signal.postMessage('indexes')}});
   signal.onmessage=e=>{if(e.data==='changed'){inspect();maintenance?.wake()}else if(e.data==='indexes')inspectIndexes();else if(e.data==='foreground')maintenance?.pause();else if(e.data&&typeof e.data==='object'&&e.data.kind==='maintenance-quota')maintenance?.acceptQuota(e.data)};
   const onFocus=()=>{inspect();inspectIndexes();maintenance?.wake()};
   globalThis.addEventListener('focus',onFocus);
   globalThis.document?.addEventListener('visibilitychange',onFocus);
   unlisten=()=>{globalThis.removeEventListener('focus',onFocus);globalThis.document?.removeEventListener('visibilitychange',onFocus)};
   inspect();
   let closing:Promise<void>|undefined;
   resolveSession({app,close:()=>closing??=(async()=>{try{unlisten();signal.onmessage=null;await maintenance?.stop();await app.dispose()}finally{release()}await request})()});
   await held;
  }finally{unlisten();await maintenance?.stop();channel?.close();store.close()}
 });
 void request.catch(rejectSession);
 return ready;
}
