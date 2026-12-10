// One bounded transaction per turn. No queued maintenance lock requests,
// no forced idle deadline, and no cancellation inside an active transaction.
export type MaintenanceStatus=readonly boolean[];
type Options={
 status:()=>Promise<MaintenanceStatus>;
 steps:readonly (()=>Promise<boolean>)[];
 lease:(work:()=>Promise<void>)=>Promise<boolean>;
 changed:()=>void;
 busy:()=>boolean;
};
export function scheduleIndexMaintenance(options:Options){
 let stopped=false,active:Promise<void>|undefined,timer:ReturnType<typeof setTimeout>|undefined,idle:number|undefined;
 let next=0,quietUntil=0;
 const cancelWait=()=>{if(timer!==undefined)clearTimeout(timer);timer=undefined;if(idle!==undefined)globalThis.cancelIdleCallback?.(idle);idle=undefined};
 const queue=(delay=40)=>{
  if(stopped||active||timer!==undefined||idle!==undefined)return;
  timer=setTimeout(()=>{
   timer=undefined;if(stopped)return;
   if(options.busy()||Date.now()<quietUntil||globalThis.document?.visibilityState==='hidden'){queue(250);return}
   if(typeof globalThis.requestIdleCallback==='function'){
    idle=globalThis.requestIdleCallback(deadline=>{idle=undefined;if(deadline.timeRemaining()<5){queue();return}launch()});
   }else launch();
  },delay);
 };
 const launch=()=>{
  if(stopped)return;
  if(options.busy()||Date.now()<quietUntil||globalThis.document?.visibilityState==='hidden'){queue(250);return}
  let delay=40,complete=false;
  active=(async()=>{
   try{
    const held=await options.lease(async()=>{
     if(stopped||options.busy()||Date.now()<quietUntil)return;
     const before=await options.status();
     if(before.every(Boolean)){complete=true;return}
     if(stopped||options.busy()||Date.now()<quietUntil)return;
     for(let i=0;i<before.length;i++){const n=(next+i)%before.length;if(!before[n]){
      next=(n+1)%before.length;await options.steps[n]();break;
     }}
     const after=await options.status();
     if(after.some((v,i)=>v!==before[i]))options.changed();
     complete=after.every(Boolean);
    });
    if(!held)delay=250;
   }catch{delay=1000}
  })().finally(()=>{active=undefined;if(!stopped)queue(complete?2000:delay)});
 };
 const activity=()=>{quietUntil=Date.now()+350;cancelWait();queue(350)};
 const wake=()=>{cancelWait();queue()};
 globalThis.addEventListener?.('pointerdown',activity,{passive:true});
 globalThis.addEventListener?.('keydown',activity,{passive:true});
 globalThis.document?.addEventListener('visibilitychange',wake);
 queue();
 return {wake,async stop(){stopped=true;cancelWait();globalThis.removeEventListener?.('pointerdown',activity);globalThis.removeEventListener?.('keydown',activity);globalThis.document?.removeEventListener('visibilitychange',wake);await active}};
}
