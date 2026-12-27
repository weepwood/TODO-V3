import {setTimeout as delay} from 'node:timers/promises';

// Playwright can treat a Promise as a truthy predicate before it settles.
// Await page.evaluate on every attempt, without overlapping storage reads.
// A rejected read fails immediately. The deadline also covers a stuck read.
export async function waitForState(page,predicate,arg,{timeout=10000}={}){
 let timer;
 const deadline=new Promise((_,reject)=>{
  const error=Error('Timed out waiting for persisted browser state: '+predicate.toString());
  timer=setTimeout(()=>reject(error),timeout);
 });
 try{
  for(;;){
   if(await Promise.race([page.evaluate(predicate,arg),deadline]))return;
   await Promise.race([delay(50),deadline]);
  }
 }finally{clearTimeout(timer)}
}
