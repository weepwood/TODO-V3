// Advisory origin capacity. Never a write authorization check.
export type CapacityMode='normal'|'protect'|'critical';
export type CapacityStatus={mode:CapacityMode;usage:number|null;quota:number|null;sampledAt:number|null;available:boolean;deferred:readonly string[]};
const aggregateFamilies=['P1','P0','P2','P3','P4'] as const;
const criticalFamilies=['statistics','review',...aggregateFamilies] as const;
export const maintenanceFamilies=['search','browse','planning','statistics','review','taskFocus','session',...aggregateFamilies] as const;
export const unknownCapacity:CapacityStatus={mode:'normal',usage:null,quota:null,sampledAt:null,available:false,deferred:[]};
export const allowedMaintenance=(mode:CapacityMode,index:number)=>!(mode==='critical'?criticalFamilies:mode==='protect'?aggregateFamilies:[]).some(f=>f===maintenanceFamilies[index]);
type Estimate=()=>Promise<{usage?:number;quota?:number}>;
export function createCapacityMonitor(estimate?:Estimate,clock=()=>Date.now()){
 let state=unknownCapacity,lastAttempt=-Infinity,pending=false,recovery=0,initialAt:number|null=null,quotaEpoch=0;
 const listeners=new Set<()=>void>();
 const publish=(next:CapacityStatus)=>{state=next;for(const listener of listeners)try{listener()}catch{/* diagnostic only */}};
 const refresh=()=>{
  const now=clock();
  if(!estimate||pending||now-lastAttempt<30000)return;
  lastAttempt=now;initialAt??=now;pending=true;const epoch=quotaEpoch;
  void Promise.resolve().then(estimate).then(({usage,quota})=>{
   if(typeof usage!=='number'||typeof quota!=='number'||!Number.isFinite(usage)||!Number.isFinite(quota)||usage<0||quota<=0)throw Error('invalid storage estimate');
   const ratio=usage/quota,old=state.mode;
   let mode=old;
   if(ratio>=.9){mode='critical';recovery=0}
   else if(old==='normal'&&ratio>=.8){mode='protect';recovery=0}
   else if(old==='critical'||old==='protect'){
    const low=epoch===quotaEpoch&&ratio<(old==='critical'?.85:.75);
    recovery=low?recovery+1:0;
    if(recovery>=2){mode=old==='critical'&&ratio>=.75?'protect':'normal';recovery=0}
   }
   publish({mode,usage,quota,sampledAt:clock(),available:true,deferred:mode==='critical'?criticalFamilies:mode==='protect'?aggregateFamilies:[]});
  }).catch(()=>{recovery=0;publish({...state,available:false})}).finally(()=>{pending=false});
 };
 const quotaExceeded=()=>{quotaEpoch++;recovery=0;publish({...state,mode:'critical',deferred:criticalFamilies})};
 return {refresh,quotaExceeded,status:()=>state,initialPending:()=>pending&&state.sampledAt===null&&initialAt!==null&&clock()-initialAt<2000,
  subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)}}};
}
export type CapacityMonitor=ReturnType<typeof createCapacityMonitor>;
