import {adaptiveIndexBatch} from './index-batch.ts';
import {allowedMaintenance,type CapacityMonitor} from './storage-pressure.ts';
// One bounded transaction per turn. No queued maintenance lock requests,
// no forced idle deadline, and no cancellation inside an active transaction.
export type MaintenanceStatus=readonly boolean[];
const NORMAL_DELAY=40,REBUILD_DELAY=16;
// Enter fast mode only after two consecutive leased rounds observe missing
// indexes; any complete snapshot returns immediately to conservative pacing.
export function indexMaintenancePacing(){
 let incompleteRounds=0;
 return {
  before(ready:boolean){incompleteRounds=ready?0:Math.min(2,incompleteRounds+1)},
  after(ready:boolean){if(ready)incompleteRounds=0},
  delay:()=>incompleteRounds>=2?REBUILD_DELAY:NORMAL_DELAY
 };
}
export type MaintenanceQuotaCooldown={failures:number;until:number};
export function isMaintenanceQuotaError(error:unknown){
 return typeof error==='object'&&error!==null&&'name' in error&&error.name==='QuotaExceededError';
}
type Options={
 status:()=>Promise<MaintenanceStatus>;
 steps:readonly ((batch:number)=>Promise<boolean>)[];
 lease:(work:()=>Promise<void>)=>Promise<boolean>;
 changed:()=>void;
 busy:()=>boolean;
 activity?:()=>void;
 capacity?:CapacityMonitor;
 quotaChanged?:(cooldown:MaintenanceQuotaCooldown)=>void;
};
export function scheduleIndexMaintenance(options:Options){
 let stopped=false,active:Promise<void>|undefined,timer:ReturnType<typeof setTimeout>|undefined,idle:number|undefined;
 let next=0,quietUntil=0;
 let quota:MaintenanceQuotaCooldown={failures:0,until:0};
 const remainingCooldown=()=>Math.max(0,quota.until-Date.now());
 const controllers=options.steps.map(()=>adaptiveIndexBatch()),pacing=indexMaintenancePacing();
 const cancelWait=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;if(idle!==undefined)globalThis.cancelIdleCallback?.(idle);idle=undefined};
 const reportQuota=(next:MaintenanceQuotaCooldown,notify=true)=>{
  quota=next;if(notify)try{options.quotaChanged?.(quota)}catch{/* diagnostics must not break maintenance */}
 };
 const queue=(delay=pacing.delay())=>{
  if(stopped||active||timer!==undefined||idle!==undefined)return;
  delay=Math.max(delay,remainingCooldown());
  timer=setTimeout(()=>{
   timer=undefined;if(stopped)return;
   if(remainingCooldown()>0){queue();return}
   if(options.busy()||performance.now()<quietUntil||globalThis.document?.visibilityState==='hidden'){queue(250);return}
   if(typeof globalThis.requestIdleCallback==='function'){
    idle=globalThis.requestIdleCallback(deadline=>{idle=undefined;if(deadline.timeRemaining()<5){queue();return}launch()});
   }else launch();
  },delay);
 };
 const launch=()=>{
  if(stopped)return;
  if(remainingCooldown()>0){queue();return}
  if(options.busy()||performance.now()<quietUntil||globalThis.document?.visibilityState==='hidden'){queue(250);return}
  // Never await an estimate while holding the foreground exclusion lock.
  options.capacity?.refresh();
  if(options.capacity?.initialPending()){queue(250);return}
  const allowed=(i:number)=>allowedMaintenance(options.capacity?.status().mode??'normal',i);
  let delay:number|undefined,complete=false;
  active=(async()=>{
   try{
    const held=await options.lease(async()=>{
     if(stopped||remainingCooldown()>0||options.busy()||performance.now()<quietUntil)return;
     const before=await options.status();
     complete=before.every(Boolean);pacing.before(complete);
     if(complete){if(quota.failures)reportQuota({failures:0,until:0});return}
     // Deferred families remain explicitly not ready. Poll slowly when
     // only optional work remains; resume automatically on lower pressure.
     if(before.every((v,i)=>v||!allowed(i))){delay=2000;return}
     if(stopped||remainingCooldown()>0||options.busy()||performance.now()<quietUntil)return;
     for(let i=0;i<before.length;i++){const n=(next+i)%before.length;if(!before[n]&&allowed(n)){
      next=(n+1)%before.length;const controller=controllers[n],start=performance.now();
      try{await options.steps[n](controller.size())}finally{controller.observe(performance.now()-start)}break;
     }}
     const after=await options.status();
     if(after.some((v,i)=>v!==before[i]))options.changed();
     complete=after.every(Boolean);pacing.after(complete);
     if(complete&&quota.failures)reportQuota({failures:0,until:0});
    });
    if(!held)delay=250;
   }catch(e){
    if(isMaintenanceQuotaError(e)){
     const failures=Math.min(6,quota.failures+1),until=Date.now()+Math.min(300000,10000*2**(failures-1));
     options.capacity?.quotaExceeded();reportQuota({failures,until});delay=remainingCooldown();
    }else delay=1000;
   }
  })().finally(()=>{active=undefined;if(!stopped)queue(complete?2000:delay??pacing.delay())});
 };
 const pause=()=>{quietUntil=performance.now()+350;cancelWait();queue(350)};
 const activity=()=>{pause();options.activity?.()};
 const wake=()=>{cancelWait();queue()};
 globalThis.addEventListener?.('pointerdown',activity,{passive:true});
 globalThis.addEventListener?.('keydown',activity,{passive:true});
 globalThis.document?.addEventListener('visibilitychange',wake);
 queue();
 // Peers only extend a cooldown; stale/forged messages cannot clear it.
 // The next leased status check can still prove the workspace fully ready.
 const acceptQuota=(value:MaintenanceQuotaCooldown)=>{
  if(!Number.isInteger(value.failures)||value.failures<1||value.failures>6||!Number.isFinite(value.until)||value.until<=Date.now()||value.until>Date.now()+300000||value.until<=quota.until)return;
  options.capacity?.quotaExceeded();reportQuota({failures:Math.max(quota.failures,value.failures),until:value.until},false);wake();
 };
 return {wake,pause,acceptQuota,async stop(){stopped=true;cancelWait();globalThis.removeEventListener?.('pointerdown',activity);globalThis.removeEventListener?.('keydown',activity);globalThis.document?.removeEventListener('visibilitychange',wake);await active}};
}
