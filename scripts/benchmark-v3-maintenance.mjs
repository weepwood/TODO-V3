import assert from 'node:assert/strict';
import {readFileSync,openSync,writeSync,fsyncSync,closeSync,statfsSync,mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.argv.find(x=>x.startsWith('--output='))?.slice(9);
assert.ok(output,'unique --output required');
const count=Number(process.argv.find(x=>x.startsWith('--count='))?.slice(8)??100000);
assert.ok(Number.isSafeInteger(count)&&count>=100&&count<=100000);
const steady=process.argv.includes('--steady');
const persistent=process.argv.includes('--persistent');
const capacity=process.argv.includes('--capacity');
const probeMs=Number(process.argv.find(x=>x.startsWith('--probe-ms='))?.slice(11)??2000);
assert.ok(Number.isSafeInteger(probeMs)&&probeMs>=500&&probeMs<=10000);
const names=['search','browse','planning','statistics','review','taskFocus','session','P1','P0','P2','P3','P4'];
const fixture=`
import {openV3IndexedDB} from './src/services/v3/indexeddb.ts';
import {createV3Repository} from './src/services/v3/repository.ts';
import {writeView,updateBusiness} from './src/services/v3/view-projection.ts';
import {invalidateDerived} from './src/services/v3/index-lifecycle.ts';
import {openV3WebSession} from './src/services/v3/web-session.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',scope={workspaceId:w,deviceId:d,generation:'1'},ns=JSON.stringify([w,d,'1']);
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'), list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const at='2026-12-05T00:00:00.000Z',date=i=>new Date(Date.parse(at)-i%120*86400000).toISOString().slice(0,10);
const task=i=>({kind:'task',id:id(i+10),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:20+i%31,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'completed',completedAt:date(i)+'T23:00:00.000Z',deletedAt:null,createdAt:'2024-01-01T00:00:00.000Z',updatedAt:date(i)+'T23:00:00.000Z'});
const focus=(i,owner,startedAt)=>({kind:'focus',id:id(i+200000),workspaceId:w,revision:'1',taskId:id(owner+10),ownerDeviceId:d,startedAt,endedAt:new Date(Date.parse(startedAt)+(i%37+1)*60000+1).toISOString(),status:'finished'});
const store=await openV3IndexedDB('guest'),repo=createV3Repository(store,scope);
window.seed=async count=>{
 await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list]});
 await store.transact(ns,'readwrite',t=>invalidateDerived(t));
 const owners=Math.floor(count*.41),history=Math.floor(count*.024);
 const total=count+owners+history;
 for(let offset=0;offset<total;offset+=500){
  await store.transact(ns,'readwrite',async t=>{
   for(let i=offset;i<Math.min(total,offset+500);i++){
    const row=i<count?task(i):i<count+owners?focus(i-count,i-count,date(i-count)+'T08:00:00.000Z'):focus(i-count,0,new Date(Date.parse('2025-01-01T00:00:00.000Z')+(i-count-owners)*3600000).toISOString());
    await t.put('confirmed:'+row.id,JSON.stringify(row));await updateBusiness(t,'confirmed-business:',undefined,row);await writeView(t,row);
   }
  });
  if((offset+500)%10000===0||offset+500>=total){window.seedProgress=Math.min(total,offset+500);await window.persistMeasurement('seed-progress',{rows:window.seedProgress,total,storage:await navigator.storage.estimate()})}
 }
 await store.transact(ns,'readwrite',async t=>{
  await invalidateDerived(t);
  for(const k of ['view-search-ready','view-browse-ready','view-plan-ready'])await t.remove(k);
  const m=JSON.parse(await t.get('meta'));m.viewVersion=String(BigInt(m.viewVersion)+1n);await t.put('meta',JSON.stringify(m));
 });
 return {count,owners,history,total,...await navigator.storage.estimate()};
};
let session,start,step=null,n=0,ready=null,heapStart=null,heapPeak=null,heapEnd=null;
window.capacity=async()=>{
 const groups={},encoder=new TextEncoder(),scopeBytes=encoder.encode(JSON.stringify(['guest',ns])).length;
 let after;
 for(;;){
  const page=await store.transact(ns,'readonly',t=>t.scan('',1000,after));
  for(const [key,body] of page){
   const group=key.startsWith('view-')?key.split(':')[0]:key.split(':')[0];
   const g=groups[group]??={rows:0,keyBytes:0,bodyBytes:0,scopeBytes:0};
   g.rows++;g.keyBytes+=encoder.encode(key).length;g.bodyBytes+=encoder.encode(body).length;g.scopeBytes+=scopeBytes;
  }
  if(page.length<1000)break;after=page.at(-1)[0];
 }
 return {groups,...await navigator.storage.estimate(),persisted:await navigator.storage.persisted()};
};

const events=[],steps=Array.from({length:12},()=>({calls:0,ms:0,batches:{},durations:[],txMs:0,txRead:0,txWrite:0,queueCalls:0,queueOwners:0,queueMs:0,queueTxMs:0,queueRows:0})),firstReady=Array(12).fill(null);
const sums={timer16:0,timer40:0,timer250:0,timer350:0,timer1000:0,timer2000:0,timerOther:0,idle:0,active:0,status:0,step:0,leaseMiss:0,errors:0};
const sample=()=>{const h=performance.memory?.usedJSHeapSize??null;if(h!==null){heapEnd=h;heapPeak=Math.max(heapPeak??0,h)}};
let phase=null,finalTiming=null;
const errorStorage=async()=>{try{return await navigator.storage.estimate()}catch(e){return {estimateError:String(e)}}};
window.txFailure=(details)=>{
 const info={...details,index:step,phase,elapsedMs:start===undefined?null:performance.now()-start,observedAt:Date.now()};
 events.push({kind:'txFailure',...info});
 // Persist the error before obtaining the asynchronous quota estimate.
 void window.persistMeasurement('transaction-error',info).catch(()=>{});
 void errorStorage().then(storage=>window.persistMeasurement('error-storage',{...info,storage,sampledAt:Date.now()})).catch(()=>{});
};

window.measureEvent=(kind,a,b,c)=>{
 if(start===undefined)return;
 if(kind==='timer'){const key='timer'+a;sums[key in sums?key:'timerOther']+=b}
 if(kind==='idle')sums.idle+=a;
 if(kind==='active'){sums.active+=a;if(finalTiming&&finalTiming.activeAtReady===null){finalTiming.active=sums.active;finalTiming.activeAtReady=performance.now()-start;}}
 if(kind==='status')sums.status+=a;
 if(kind==='leaseMiss')sums.leaseMiss++;
 if(kind==='stepError'){const info={index:a,error:b,elapsedMs:performance.now()-start,observedAt:Date.now()};events.push({kind,...info});void window.persistMeasurement('step-error',info).catch(()=>{})}
 if(kind==='error'){sums.errors++;const info={error:String(a),elapsedMs:performance.now()-start,observedAt:Date.now()};events.push({kind,...info});void errorStorage().then(storage=>window.persistMeasurement('scheduler-error',{...info,storage,sampledAt:Date.now()})).catch(()=>{})}
 if(kind==='stepStart'){step=a;phase=null;steps[a].calls++;steps[a].batches[b]=(steps[a].batches[b]??0)+1;}
 if(kind==='queue'){if(phase!=='queue')steps[10].queueCalls++;phase='queue';steps[10].queueOwners++;steps[10].queueRows+=a}
 if(kind==='tx'&&step!==null){const s=steps[step];s.txMs+=a.totalMs;s[a.mode==='readonly'?'txRead':'txWrite']++;if(phase==='queue')s.queueTxMs+=a.totalMs;}
 if(kind==='stepEnd'){const s=steps[a];s.ms+=b;s.durations.push(b);sums.step+=b;if(phase==='queue')s.queueMs+=b;step=null;sample()}
 if(kind==='flags'){for(let i=0;i<a.length;i++)if(a[i]&&firstReady[i]===null){firstReady[i]=performance.now()-start;events.push({kind:'ready',index:i,ms:firstReady[i]})}if(a.every(Boolean)&&ready===null){ready=performance.now()-start;sample();finalTiming={...sums,activeAtReady:null};}}
};
const summary=xs=>{if(!xs.length)return {n:0};const a=[...xs].sort((a,b)=>a-b);return {n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)],max:a.at(-1)}};
window.open=async()=>{start=performance.now();heapStart=performance.memory?.usedJSHeapSize??null;sample();session=await openV3WebSession('guest',scope,{bootstrap(){throw Error('unexpected network')}});const flags=await session.app.indexMaintenanceStatus();window.measureEvent('flags',flags);return {flags,openMs:performance.now()-start,visible:document.visibilityState}};
window.probe=async()=>{const app=session.app,t=performance.now();let queryMs=null,editMs=null;
 if(ready===null){const rows=await app.listTasks(list.id,20);if(rows.length!==20)throw Error('bad query');queryMs=performance.now()-t;
 if(n++%4===0){const row=await app.find(id(10)),e=performance.now();await app.execute({type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'R59 '+n}},id(800000+n));editMs=performance.now()-e}}
 sample();return {elapsedMs:performance.now()-start,readyMs:ready,firstReady:[...firstReady],sums:{...sums},finalTiming,steps:steps.map(({durations,...s})=>({...s,latency:summary(durations)})),heapStart,heapPeak,heapEnd,storage:await navigator.storage.estimate(),queryMs,editMs,events:events.splice(0)};
};
window.finish=async()=>{await session.close();const flags=await repo.indexMaintenanceStatus();if(!flags.every(Boolean))throw Error('not all indexes ready');const row=await repo.find(id(10));const evidence=await store.transact(ns,'readonly',t=>t.scan('view-p3-aggregate:queue:',1));if(evidence.length)throw Error('queue not empty');return {flags,edited:row.title,usage:(await navigator.storage.estimate()).usage}};
window.ready=true;
`;
// Instrument only the isolated benchmark bundle; exact-match edits fail closed.
const edit=(s,old,next)=>{assert.equal(s.split(old).length,2,'instrumentation anchor '+old);return s.replace(old,next)};
const plugin={name:'measurement-only',setup(b){b.onLoad({filter:/(index-maintenance|web-session|statistics-evidence|indexeddb)\.ts$/},({path})=>{
 let s=readFileSync(path,'utf8');
 if(path.endsWith('/index-maintenance.ts')){
  if(steady)s=edit(s,'REBUILD_DELAY=16','REBUILD_DELAY=40');
  s=edit(s,'let next=0,quietUntil=0;','let next=0,quietUntil=0,waitAt=0,waitDelay=0,idleAt=0; const event=(...a:any[])=>(globalThis as any).measureEvent?.(...a);');
  s=edit(s,'if(timer!==undefined)clearTimeout(timer);','if(timer!==undefined){event("timer",waitDelay,performance.now()-waitAt);clearTimeout(timer);}');
  s=edit(s,'if(idle!==undefined)globalThis.cancelIdleCallback?.(idle);','if(idle!==undefined){event("idle",performance.now()-idleAt);globalThis.cancelIdleCallback?.(idle);}');
  s=edit(s,'timer=setTimeout(()=>{','waitAt=performance.now();waitDelay=delay;timer=setTimeout(()=>{event("timer",delay,performance.now()-waitAt);');
  s=edit(s,'idle=globalThis.requestIdleCallback(deadline=>{','idleAt=performance.now();idle=globalThis.requestIdleCallback(deadline=>{event("idle",performance.now()-idleAt);');
  s=edit(s,'active=(async()=>{','const activeAt=performance.now();active=(async()=>{');
  s=edit(s,'const before=await options.status();','const statusAt=performance.now(),before=await options.status();event("status",performance.now()-statusAt);event("flags",before);');
  s=edit(s,'try{await options.steps[n](controller.size())}finally{controller.observe(performance.now()-start)}','event("stepStart",n,controller.size());try{await options.steps[n](controller.size())}catch(e){event("stepError",n,String(e));throw e}finally{const elapsed=performance.now()-start;controller.observe(elapsed);event("stepEnd",n,elapsed)}');
  s=edit(s,'const after=await options.status();','const afterAt=performance.now(),after=await options.status();event("status",performance.now()-afterAt);event("flags",after);');
  s=edit(s,'if(!held)delay=250;','if(!held){event("leaseMiss");delay=250;}');
  s=edit(s,'}catch(e){\n    if(isMaintenanceQuotaError(e)){','}catch(e){event("error",e);\n    if(isMaintenanceQuotaError(e)){');
  s=edit(s,'active=undefined;if(!stopped)','event("active",performance.now()-activeAt);active=undefined;if(!stopped)');
 }else if(path.endsWith('/indexeddb.ts')){
  s=edit(s,'let t:IDBTransaction;','let t:IDBTransaction;let bodyDone=false,lastRequest:any=null,failedRequest:any=null;');
  s=edit(s,'if(!timings)return request(r);','lastRequest={kind};if(!timings)return request(r).catch(e=>{failedRequest={kind,error:String(e),name:e?.name};throw e});');
  s=edit(s,'entry.maxMs=Math.max(entry.maxMs,elapsed);\n     });','entry.maxMs=Math.max(entry.maxMs,elapsed);\n     }).catch(e=>{failedRequest={kind,error:String(e),name:e?.name};throw e});');
  s=edit(s,'const out=await fn(adapter);if(observe)','const out=await fn(adapter);bodyDone=true;if(observe)');
  s=edit(s,'await end.catch(()=>{});throw e','await end.catch(()=>{});try{(globalThis as any).txFailure?.({mode,stage:bodyDone?"commit":"body",lastRequest,failedRequest,name:(e as any)?.name,error:String(e),transactionError:t.error?.name??null})}catch{}throw e');
 }else if(path.endsWith('/web-session.ts'))s=edit(s,'openV3IndexedDB(owner)','openV3IndexedDB(owner,globalThis.indexedDB,t=>(globalThis as any).measureEvent?.("tx",t))');
 else {
  const anchor=s.includes('for(const [k,value] of page.slice(0,limit)){')?'limit':'batch';
  s=edit(s,'for(const [k,value] of page.slice(0,'+anchor+')){','(globalThis as any).measureEvent?.("queue",Math.min(page.length,'+anchor+'));for(const [k,value] of page.slice(0,'+anchor+')){');
 }
 return {contents:s,loader:'ts'};
})}};
const bundle=await build({stdin:{contents:fixture,loader:'ts',resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',plugins:[plugin]});
const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else res.end('<!doctype html><script type="module" src="/fixture.js"></script>')});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const fd=openSync(output,'wx');
const disk=()=>{try{const s=statfsSync(tmpdir());return {path:tmpdir(),availableBytes:s.bavail*s.bsize,totalBytes:s.blocks*s.bsize}}catch(e){return {error:String(e)}}};
const log=(type,data)=>{writeSync(fd,JSON.stringify({type,recordedAt:Date.now(),disk:disk(),...data})+'\n');fsyncSync(fd)};
const profile=persistent?mkdtempSync(join(tmpdir(),'todo-v3-maintenance-')):null;
let browser,context;
try{
 const options={timezoneId:'UTC',headless:true,args:['--enable-precise-memory-info']};
 if(profile)context=await chromium.launchPersistentContext(profile,options);
 else {browser=await chromium.launch({headless:true,args:options.args});context=await browser.newContext({timezoneId:'UTC'})}
 try{
  const page=await context.newPage();await page.exposeBinding('persistMeasurement',(_source,type,data)=>log(type,data));page.on('pageerror',e=>console.error(e));await context.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:'+server.address().port+'/')?r.continue():r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.ready);
  log('start',{count,names,steady,persistent,profile,probeMs,revision:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),chromium:context.browser()?.version()??await page.evaluate(()=>navigator.userAgent),volume:execFileSync('df',['-k',tmpdir()],{encoding:'utf8'}).trim()});
  const seeded=await page.evaluate(n=>window.seed(n),count);log('seeded',seeded);if(capacity)log('capacity-seeded',await page.evaluate(()=>window.capacity()));
  const opened=await page.evaluate(()=>window.open());log('open',opened);assert.equal(opened.visible,'visible');assert.ok(opened.flags.every(x=>!x));
  const probes=[];const deadline=Date.now()+3*3600*1000;
  while(Date.now()<deadline){
   await new Promise(r=>setTimeout(r,probeMs));
   let p;
   try{p=await page.evaluate(()=>window.probe())}catch(e){log('probe-error',{error:String(e),storage:await page.evaluate(async()=>{try{return await navigator.storage.estimate()}catch(e){return {error:String(e)}}}).catch(()=>null)});throw e}
   log('probe',p);probes.push({queryMs:p.queryMs,editMs:p.editMs});
   if(p.sums.errors){log('failure',{...p,reason:'first maintenance error; stop experiment to preserve evidence'});throw Error('maintenance error '+JSON.stringify(p.events));}
   if(p.readyMs!==null){if(capacity)log('capacity-ready',await page.evaluate(()=>window.capacity()));const result=await page.evaluate(()=>window.finish());log('complete',{...result,...p,probes});console.log('COMPLETE '+p.readyMs+'ms');break}
  }
  assert.ok(Date.now()<deadline,'maintenance timeout');
 }finally{await context.close()}
}finally{await browser?.close();if(profile)rmSync(profile,{recursive:true,force:true});closeSync(fd);await new Promise(r=>server.close(r))}
