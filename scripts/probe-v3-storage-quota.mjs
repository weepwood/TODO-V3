import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync,statfsSync,openSync,writeSync,fsyncSync,closeSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const output=process.argv.find(x=>x.startsWith('--output='))?.slice(9);
assert.ok(output,'unique --output required');
const MiB=1024**2,GiB=1024**3,chunk=16*MiB,max=14*GiB;
const fd=openSync(output,'wx');
const disk=()=>{const s=statfsSync(tmpdir());return s.bavail*s.bsize};
const log=(type,data)=>{writeSync(fd,JSON.stringify({type,at:Date.now(),free:disk(),...data})+'\n');fsyncSync(fd)};
const server=createServer((_,res)=>res.end('<!doctype html><title>Isolated quota probe</title>'));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/';
try{
 for(const mode of ['temporary','persistent']){
  const profile=mode==='persistent'?mkdtempSync(join(tmpdir(),'todo-v3-quota-probe-')):null;
  let browser,context;
  try{
   if(profile)context=await chromium.launchPersistentContext(profile,{headless:true});
   else {browser=await chromium.launch({headless:true});context=await browser.newContext()}
   await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   const page=await context.newPage();await page.goto(url);
   const initial=await page.evaluate(async()=>{
    window.db=await new Promise((resolve,reject)=>{const r=indexedDB.open('quota-probe',1);r.onupgradeneeded=()=>r.result.createObjectStore('chunks');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
    return {storage:await navigator.storage.estimate(),persisted:await navigator.storage.persisted(),ua:navigator.userAgent};
   });
   log('start',{mode,profile,chunk,max,...initial});
   let written=0,reason='safety-cap';
   while(written<max&&disk()>20*GiB){
    const result=await page.evaluate(async ({key,size})=>{
     const bytes=new Uint8Array(size);for(let i=0;i<size;i+=65536)crypto.getRandomValues(bytes.subarray(i,i+65536));
     let requestError=null;
     const tx=window.db.transaction('chunks','readwrite');
     const outcome=new Promise(resolve=>{tx.oncomplete=()=>resolve({ok:true});tx.onabort=()=>resolve({ok:false,name:tx.error?.name??requestError,error:tx.error?.message,requestError})});
     const r=tx.objectStore('chunks').put(bytes,key);r.onerror=()=>{requestError=r.error?.name};
     const result=await outcome;
     return {...result,storage:await navigator.storage.estimate()};
    },{key:written/chunk,size:chunk});
    if(!result.ok){reason=result.name;log('failure',{mode,written,...result});break}
    written+=chunk;
    if(written%(128*MiB)===0)log('progress',{mode,written,...result});
   }
   if(disk()<=20*GiB&&reason==='safety-cap')reason='disk-reserve';
   log('end',{mode,written,reason,storage:await page.evaluate(()=>navigator.storage.estimate())});
  }finally{await context?.close();await browser?.close();if(profile)rmSync(profile,{recursive:true,force:true})}
 }
}finally{closeSync(fd);await new Promise(r=>server.close(r))}
