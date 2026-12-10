import assert from 'node:assert/strict';
import {openSync,writeSync,fsyncSync,closeSync} from 'node:fs';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
// Optional durable per-round JSONL checkpoint. Use a new output file for
// every experiment; a restarted browser is not the same storage history.
const output=process.argv.find(x=>x.startsWith('--output='))?.slice('--output='.length);
const scheduled=process.argv.includes('--scheduled');
const fixed=process.argv.includes('--fixed'),repeat=process.argv.includes('--repeat'),diagnostic=process.argv.includes('--diagnostic');
const rounds=Number(process.argv.find(x=>x.startsWith('--rounds='))?.split('=')[1]??(repeat?2:1));
if(!Number.isSafeInteger(rounds)||rounds<1||rounds>20)throw Error('invalid rounds');
const sizes=process.argv.slice(2).filter(x=>!x.startsWith('--')).map(Number);if(!sizes.length)sizes.push(10000,50000,100000);
const fixture=`
import {adaptiveIndexBatch} from './src/services/v3/index-batch.ts';
import {openV3IndexedDB} from './src/services/v3/indexeddb.ts';
import {createV3Repository} from './src/services/v3/repository.ts';
import {statisticsRecord} from './src/services/v3/statistics-index.ts';
import {reviewRecord} from './src/services/v3/review-index.ts';
import {viewIndex,lifecycleIndex,writeView} from './src/services/v3/view-projection.ts';
import {openV3WebSession} from './src/services/v3/web-session.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',scope={workspaceId:w,deviceId:d,generation:'1'},ns=JSON.stringify([w,d,'1']),at='2026-12-05T00:00:00.000Z',today='2026-12-06',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
let capture=null;
const timingEnabled=new URL(location.href).searchParams.has('diagnostic');
const store=await openV3IndexedDB('guest',indexedDB,timingEnabled?t=>{if(capture)capture.push(t)}:undefined),repo=createV3Repository(store,scope);
const priority='todo-v3-session:'+JSON.stringify(['guest',w,d])+':1:foreground';
const channel=new BroadcastChannel('idb-benchmark-probes');
let probeResults=[];
const measureForeground=async({round,batch,kind})=>{
 const start=performance.now(),requestedAt=performance.timeOrigin+start;let wait;
 await navigator.locks.request(priority,{mode:'shared'},async()=>{
  wait=performance.now()-start;
  if(kind==='query'){const rows=await repo.listTasks(list.id,20);if(rows.length!==20)throw Error('bad foreground page')}
  else {const row=await repo.find(id(2));await repo.execute(id(900000+round*100000+batch),{type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'Edited '+batch}},at)}
 });
 return {round,batch,kind,requestedAt,wait,total:performance.now()-start};
};
if(new URL(location.href).searchParams.has('peer'))channel.onmessage=async e=>{
 if(e.data.type!=='probe')return;
 try{channel.postMessage({type:'result',...await measureForeground(e.data)})}catch(e){channel.postMessage({type:'error',error:String(e)})}
};
else channel.onmessage=e=>{if(e.data.type==='result')probeResults.push(e.data);if(e.data.type==='error')probeResults.push(e.data)};
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task=i=>({kind:'task',id:id(i+2),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const enc=new TextEncoder(),bytes=(k,v)=>enc.encode(k).length+enc.encode(v).length;
const mem=()=>performance.memory?.usedJSHeapSize??null;
const estimate=async()=>{try{return (await navigator.storage.estimate()).usage??null}catch{return null}};
let peak=null;const sample=()=>{const n=mem();if(n!==null)peak=Math.max(peak??0,n)};
window.seed=async (count,full=false)=>{
 await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list]});
 let logical=0;
 // Minimal synthetic legacy image: authoritative entity and lifecycle/list
 // directories plus two stale fact families; unrelated indexes not seeded.
 for(let i=0;i<count;i+=500)await store.transact(ns,'readwrite',async t=>{
  for(let j=i;j<Math.min(i+500,count);j++){
   const r=task(j),body=JSON.stringify(r),ref=JSON.stringify(r.id);
   if(full){await t.put('confirmed:'+r.id,body);await writeView(t,r)}
   else for(const [k,v] of [['confirmed:'+r.id,body],['view:'+r.id,body],[viewIndex(r),ref],[lifecycleIndex(r),ref]])await t.put(k,v);
   for(const fact of [statisticsRecord(r),reviewRecord(r)]){const value=JSON.stringify(fact.value);logical+=bytes(fact.key,value);if(!full)await t.put(fact.key,value)}
  }
 });
 await store.transact(ns,'readwrite',async t=>{const m=JSON.parse(await t.get('meta'));m.viewVersion='2';await t.put('meta',JSON.stringify(m))});
 return {logical,usage:await estimate()};
};
window.invalidate=()=>store.transact(ns,'readwrite',async t=>{const m=JSON.parse(await t.get('meta'));m.viewVersion=String(BigInt(m.viewVersion)+1n);await t.put('meta',JSON.stringify(m))});
window.measure=async ({count,fixed,round,diagnostic})=>{
 const traces=[],probeWindows=[];probeResults=[];
 const durations=[],reads=[],writes=[];let cleanup=0,backfill=0,batches=0,peakStart=mem();peak=peakStart;
 const observer=setInterval(sample,10);
 try{
  for(const [name,maintain] of [['stat',repo.maintainStatisticsIndex],['review',repo.maintainReviewIndex]]){
   let done=false,clearing=true;const controller=adaptiveIndexBatch();
   while(!done){
    const size=fixed?100:controller.size(),start=performance.now();
    if(diagnostic)capture=[];
    const work=diagnostic?navigator.locks.request(priority,{mode:'exclusive'},async()=>{
     const lockAt=performance.timeOrigin+performance.now();
     const pending=maintain(size);
     if(batches%50===0){
      channel.postMessage({type:'probe',round,batch:batches,kind:batches%200===0?'edit':'query'});
     }
     const done=await pending;
     if(batches%50===0)probeWindows.push({batch:batches,lockAt,releaseAt:performance.timeOrigin+performance.now()});
     return done;
    }):maintain(size);
    if(!diagnostic&&batches%50===0){
     const t=performance.now(),rows=await repo.listTasks(list.id,20);reads.push(performance.now()-t);if(rows.length!==20)throw Error('bad page');
     if(batches%200===0){const row=await repo.find(id(2)),s=performance.now();await repo.execute(id(900000+round*100000+batches),{type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'Edited '+batches}},at);writes.push(performance.now()-s)}
    }
    done=await work;const elapsed=performance.now()-start;
    if(diagnostic){const timings=capture;capture=null;const tx=timings.find(t=>t.mode==='readwrite');if(tx)traces.push({round,batch:batches,index:name,phase:clearing?'cleanup':'backfill',size,elapsed,...tx});}
    durations.push(elapsed);controller.observe(elapsed);batches++;sample();
    const marker=await store.transact(ns,'readonly',t=>t.get('view-'+name+'-ready-cleanup'));
    if(clearing&&marker!==undefined)cleanup+=elapsed;else{clearing=false;backfill+=elapsed}
    if(batches%100===0)await new Promise(r=>setTimeout(r,0));
   }
  }
  if(diagnostic){
   const expected=Math.ceil(batches/50);
   const until=performance.now()+10000;
   while(probeResults.length<expected&&performance.now()<until)await new Promise(r=>setTimeout(r,10));
   if(probeResults.length!==expected||probeResults.some(r=>r.type==='error'))throw Error('foreground probe mismatch '+JSON.stringify(probeResults));
  }
  const v=await repo.catalogVersion(),r=await repo.find(id(2));
  const facts=await store.transact(ns,'readonly',async t=>{let n=0,b=0;for(const p of ['view-stat:','view-review:task:']){let after;for(;;){const page=await t.scan(p,501,after);for(const [k,v] of page.slice(0,500)){n++;b+=bytes(k,v)}if(page.length<=500)break;after=page[499][0]}}return {n,b}});
  if(facts.n!==count*2)throw Error('bad fact count '+facts.n);
  const report=async()=>{const result={};for(const [key,fn] of [['stats',()=>repo.statisticsWorkspace(today,zone,v)],['review',()=>repo.reviewModel({since:today,until:today},{since:'2026-12-05',until:'2026-12-05'},today,zone,v)]]){const s=performance.now();try{await fn();result[key]={status:'ok',ms:performance.now()-s}}catch(e){if(!/安全.*上限/.test(String(e)))throw e;result[key]={status:'budget-rejected',ms:performance.now()-s}}}return result};
  const indexed=await report();sample();
  return {count,batches,cleanup,backfill,durations,reads,writes,facts,usage:await estimate(),heapStart:peakStart,heapPeakSample:peak,indexed,edited:r.title,traces,probes:probeResults.map(p=>{const w=probeWindows.find(w=>w.batch===p.batch);return {...p,overlap:!!w&&p.requestedAt>=w.lockAt&&p.requestedAt<=w.releaseAt}})};
 }finally{clearInterval(observer)}
};
let session,start,readyAt=null,lastStatus=[],unsub,probeNumber=0;
const observeReady=async()=>{lastStatus=await session.app.indexMaintenanceStatus();if(lastStatus.every(Boolean)&&readyAt===null)readyAt=performance.now()-start;return lastStatus};
window.openScheduled=async()=>{
 start=performance.now();
 session=await openV3WebSession('guest',scope,{bootstrap(){throw Error('unexpected network')}});
 unsub=session.app.subscribe(()=>{void observeReady().catch(()=>{})});
 await observeReady();return {openMs:performance.now()-start,status:lastStatus,visibility:document.visibilityState};
};
window.scheduledProbe=async()=>{
 const status=await observeReady();
 if(readyAt!==null)return {done:true,readyMs:readyAt,status};
 const n=probeNumber++,app=session.app,t=performance.now();
 const rows=await app.listTasks(list.id,20);
 if(rows.length!==20)throw Error('bad scheduled page');
 const queryMs=performance.now()-t;let editMs=null;
 if(n%4===0){const row=await app.find(id(2)),e=performance.now();await app.execute({type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'Scheduled '+n}},id(800000+n));editMs=performance.now()-e}
 return {done:false,elapsedMs:performance.now()-start,status,queryMs,editMs};
};
window.finishScheduled=async count=>{
 unsub?.();await session.close();
 let facts=0,logical=0;
 await store.transact(ns,'readonly',async t=>{
  for(const p of ['view-stat:','view-review:task:']){let after;for(;;){const page=await t.scan(p,501,after);for(const [k,v] of page.slice(0,500)){facts++;logical+=bytes(k,v)}if(page.length<=500)break;after=page[499][0]}}
 });
 if(facts!==2*count||!(await repo.indexMaintenanceStatus()).every(Boolean))throw Error('incomplete scheduled facts');
 const row=await repo.find(id(2)),fact=reviewRecord(row),stored=await store.transact(ns,'readonly',t=>t.get(fact.key));
 if(!stored||JSON.parse(stored).title!==row.title)throw Error('stale scheduled edit');
 return {facts,logical,readyMs:readyAt,usage:await estimate(),edited:row.title};
};
window.ready=true;
`;
const bundle=await build({stdin:{contents:fixture,loader:'ts',resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',logLevel:'error'});
const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script type="module" src="/fixture.js"></script>')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--enable-precise-memory-info']});
const fd=output?openSync(output,'wx'):undefined;
const checkpoint=(type,data)=>{
 const line=JSON.stringify({type,...data})+'\n';
 if(fd!==undefined){writeSync(fd,line);fsyncSync(fd)}
};
const summary=a=>{if(!a.length)return {n:0};const b=[...a].sort((x,y)=>x-y);return {n:b.length,p50:b[Math.floor(b.length*.5)],p95:b[Math.floor(b.length*.95)],p99:b[Math.floor(b.length*.99)],max:b.at(-1)}};
try{for(const count of sizes){const context=await browser.newContext({timezoneId:'UTC'});try{const page=await context.newPage();const url='http://127.0.0.1:'+server.address().port;await page.goto(url+(diagnostic?'?diagnostic':''));await page.waitForFunction(()=>window.ready);const seeded=await page.evaluate(({count,scheduled})=>window.seed(count,scheduled),{count,scheduled});console.log('SEEDED '+JSON.stringify({count,...seeded}));checkpoint('seeded',{count,...seeded});
if(scheduled){
 const opened=await page.evaluate(()=>window.openScheduled());checkpoint('scheduled-open',{count,...opened});
 assert.equal(opened.visibility,'visible');assert.ok(opened.status.some(x=>!x));
 const samples=[];const deadline=Date.now()+15*60*1000;
 while(Date.now()<deadline){
  await new Promise(r=>setTimeout(r,2000));
  const probe=await page.evaluate(()=>window.scheduledProbe());
  checkpoint('scheduled-probe',{count,...probe});
  if(probe.done){const result=await page.evaluate(n=>window.finishScheduled(n),count);const report={count,...result,openMs:opened.openMs,queries:summary(samples.map(x=>x.queryMs)),edits:summary(samples.filter(x=>x.editMs!==null).map(x=>x.editMs))};checkpoint('scheduled-complete',report);console.log('IDB_SCHEDULED '+JSON.stringify(report));break}
  samples.push(probe);
 }
 if(!samples.length||Date.now()>=deadline)throw Error('scheduled maintenance timeout');
 continue;
}
if(diagnostic){const peer=await context.newPage();await peer.goto(url+'?peer');await peer.waitForFunction(()=>window.ready)}for(let round=0;round<rounds;round++){if(round)await page.evaluate(()=>window.invalidate());const r=await page.evaluate(x=>window.measure(x),{count,fixed,round,diagnostic});assert.equal(r.facts.n,count*2);const {traces,probes,...rest}=r;
const result={...rest,round,fixed,durations:summary(r.durations),reads:summary(r.reads),writes:summary(r.writes),seeded};
checkpoint('round',result);console.log('IDB_CAPACITY '+JSON.stringify(result));
if(diagnostic){for(const t of traces)console.log('IDB_TX '+JSON.stringify(t));for(const p of probes)console.log('IDB_FOREGROUND '+JSON.stringify(p));}}}finally{await context.close()}}}finally{if(fd!==undefined)closeSync(fd);await browser.close();await new Promise(r=>server.close(r))}
