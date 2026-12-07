import {counter} from '../../core/v3/contracts.ts';
import type {createV3Repository} from './repository.ts';
import {SyncTransportError} from './transport.ts';
import type {Transport} from './transport.ts';
type Repo=ReturnType<typeof createV3Repository>;
// Foreground or background hosts may call the same pump. Only one run per
// instance; durable receipts/outbox survive transient network failures.
export function createSyncEngine(repo:Repo,transport:Transport,policy:{sleep?:(ms:number)=>Promise<void>;random?:()=>number}={}){
 const sleep=policy.sleep??(ms=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
 const random=policy.random??Math.random;
 const retry=async<T>(call:()=>Promise<T>):Promise<T>=>{
  for(let attempt=0;;attempt++){
   try{return await call()}
   catch(e){
    if(!(e instanceof SyncTransportError)||!e.retryable||attempt>=2||e.retryAfterMs!==undefined&&e.retryAfterMs>5000)throw e;
    const delay=Math.max(e.retryAfterMs??0,Math.round(250*(2**attempt)*(1+random())));
    await sleep(delay);
   }
  }
 };

 let running:Promise<void>|null=null;
 const run=async()=>{
  await repo.maintainLocalImages();
  let scheduled=false;
  for(let step=0;step<1000;step++){
   const state=await repo.syncState();
   const first=state.first,op=first&&!first.receipt&&!first.blocked?first.operation:null;
   if(op){await repo.receiveReceipt(await retry(()=>transport.push(op)));continue}
   const page=await retry(()=>transport.pull(state.cursor,50,repo));
   if(page.status==='reset-required'){if(transport.bootstrapInto)await retry(()=>transport.bootstrapInto!(repo,page.head,state.cursor));else{const b=await retry(()=>transport.bootstrap());if(BigInt(counter(b.cursor,'cursor'))<BigInt(page.head))throw Error('stale recovery bootstrap');await repo.bootstrap(b)}continue}
   if(page.commits.length===0){
    if(page.head!==state.cursor||state.first?.receipt?.status==='accepted')throw Error('missing committed changes');
    // Only after user outbox has settled. A server maintenance call is not
    // a speculative local command and cannot block a user's outbox.
    if(!scheduled&&!state.first&&transport.schedule&&await repo.hasAutomaticSeries()){
     scheduled=true;await retry(()=>transport.schedule!());continue;
    }
    await retry(()=>transport.ack(state.cursor));return;
   }
   for(const frame of page.commits){
    if(BigInt(counter(frame.to,'cursor'))>BigInt(page.head))throw Error('commit beyond head');
    await repo.receiveCommit(frame);
   }
  }
  throw Error('sync work limit reached');
 };
 return {sync(){if(!running)running=run().finally(()=>{running=null});return running}};
}
