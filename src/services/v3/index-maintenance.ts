import {adaptiveIndexBatch} from './index-batch.ts';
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
type Options={
 status:()=>Promise<MaintenanceStatus>;
 steps:readonly ((batch:number)=>Promise<boolean>)[];
 lease:(work:()=>Promise<void>)=>Promise<boolean>;
 changed:()=>void;
 busy:()=>boolean;
 activity?:()=>void;
};
export function scheduleIndexMaintenance(options:Options){
 let stopped=false,active:Promise<void>|undefined,timer:ReturnType<typeof setTimeout>|undefined,idle:number|undefined;
 let next=0,quietUntil=0;
 const controllers=options.steps.map(()=>adaptiveIndexBatch()),pacing=indexMaintenancePacing();
 const cancelWait=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;if(idle!==undefined)globalThis.cancelIdleCallback?.(idle);idle=undefined};
 const queue=(delay=pacing.delay())=>{
  if(stopped||active||timer!==undefined||idle!==undefined)return;
  timer=setTimeout(()=>{
   timer=undefined;if(stopped)return;
   if(options.busy()||performance.now()<quietUntil||globalThis.document?.visibilityState==='hidden'){queue(250);return}
   if(typeof globalThis.requestIdleCallback==='function'){
    idle=globalThis.requestIdleCallback(deadline=>{idle=undefined;if(deadline.timeRemaining()<5){queue();return}launch()});
   }else launch();
  },delay);
 };
 const launch=()=>{
  if(stopped)return;
  if(options.busy()||performance.now()<quietUntil||globalThis.document?.visibilityState==='hidden'){queue(250);return}
  let delay:number|undefined,complete=false;
  active=(async()=>{
   try{
    const held=await options.lease(async()=>{
     if(stopped||options.busy()||performance.now()<quietUntil)return;
     const before=await options.status();
     complete=before.every(Boolean);pacing.before(complete);
     if(complete)return;
     if(stopped||options.busy()||performance.now()<quietUntil)return;
     for(let i=0;i<before.length;i++){const n=(next+i)%before.length;if(!before[n]){
      next=(n+1)%before.length;const controller=controllers[n],start=performance.now();
      try{await options.steps[n](controller.size())}finally{controller.observe(performance.now()-start)}break;
     }}
     const after=await options.status();
     if(after.some((v,i)=>v!==before[i]))options.changed();
     complete=after.every(Boolean);pacing.after(complete);
    });
    if(!held)delay=250;
   }catch{delay=1000}
  })().finally(()=>{active=undefined;if(!stopped)queue(complete?2000:delay??pacing.delay())});
 };
 const pause=()=>{quietUntil=performance.now()+350;cancelWait();queue(350)};
 const activity=()=>{pause();options.activity?.()};
 const wake=()=>{cancelWait();queue()};
 globalThis.addEventListener?.('pointerdown',activity,{passive:true});
 globalThis.addEventListener?.('keydown',activity,{passive:true});
 globalThis.document?.addEventListener('visibilitychange',wake);
 queue();
 return {wake,pause,async stop(){stopped=true;cancelWait();globalThis.removeEventListener?.('pointerdown',activity);globalThis.removeEventListener?.('keydown',activity);globalThis.document?.removeEventListener('visibilitychange',wake);await active}};
}
