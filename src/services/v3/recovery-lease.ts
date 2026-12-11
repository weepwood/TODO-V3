// Lifetime proof, not a timestamp/heartbeat: Web Locks are released when
// the owning browsing context dies. Every managed slot mutation holds one
// exclusive lock until its last transaction settles. Never steal a lock.
export type LeaseResult<T>={acquired:true;value:T}|{acquired:false};
export interface RecoveryLease{
 tryRun<T>(slot:string,work:()=>Promise<T>):Promise<LeaseResult<T>>;
}
export function webRecoveryLease(locks:LockManager|undefined=globalThis.navigator?.locks):RecoveryLease|undefined{
 if(!locks)return undefined;
 return {async tryRun(slot,work){
  return locks.request('todo-v3-isolated-slot:'+slot,{mode:'exclusive',ifAvailable:true},async lock=>lock?{acquired:true as const,value:await work()}:{acquired:false as const});
 }};
}
