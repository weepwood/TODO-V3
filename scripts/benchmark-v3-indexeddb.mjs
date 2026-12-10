import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const fixed=process.argv.includes('--fixed'),repeat=process.argv.includes('--repeat');
const sizes=process.argv.slice(2).filter(x=>!x.startsWith('--')).map(Number);if(!sizes.length)sizes.push(10000,50000,100000);
const fixture=`
import {adaptiveIndexBatch} from './src/services/v3/index-batch.ts';
import {openV3IndexedDB} from './src/services/v3/indexeddb.ts';
import {createV3Repository} from './src/services/v3/repository.ts';
import {statisticsRecord} from './src/services/v3/statistics-index.ts';
import {reviewRecord} from './src/services/v3/review-index.ts';
import {viewIndex,lifecycleIndex} from './src/services/v3/view-projection.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',scope={workspaceId:w,deviceId:d,generation:'1'},ns=JSON.stringify([w,d,'1']),at='2026-12-05T00:00:00.000Z',today='2026-12-06',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const store=await openV3IndexedDB('guest'),repo=createV3Repository(store,scope);
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task=i=>({kind:'task',id:id(i+2),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const enc=new TextEncoder(),bytes=(k,v)=>enc.encode(k).length+enc.encode(v).length;
const mem=()=>performance.memory?.usedJSHeapSize??null;
const estimate=async()=>{try{return (await navigator.storage.estimate()).usage??null}catch{return null}};
let peak=null;const sample=()=>{const n=mem();if(n!==null)peak=Math.max(peak??0,n)};
window.seed=async count=>{
 await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list]});
 let logical=0;
 // Minimal synthetic legacy image: authoritative entity and lifecycle/list
 // directories plus two stale fact families; unrelated indexes not seeded.
 for(let i=0;i<count;i+=500)await store.transact(ns,'readwrite',async t=>{
  for(let j=i;j<Math.min(i+500,count);j++){
   const r=task(j),body=JSON.stringify(r),ref=JSON.stringify(r.id);
   for(const [k,v] of [['confirmed:'+r.id,body],['view:'+r.id,body],[viewIndex(r),ref],[lifecycleIndex(r),ref]])await t.put(k,v);
   for(const fact of [statisticsRecord(r),reviewRecord(r)]){const value=JSON.stringify(fact.value);logical+=bytes(fact.key,value);await t.put(fact.key,value)}
  }
 });
 await store.transact(ns,'readwrite',async t=>{const m=JSON.parse(await t.get('meta'));m.viewVersion='2';await t.put('meta',JSON.stringify(m))});
 return {logical,usage:await estimate()};
};
window.invalidate=()=>store.transact(ns,'readwrite',async t=>{const m=JSON.parse(await t.get('meta'));m.viewVersion=String(BigInt(m.viewVersion)+1n);await t.put('meta',JSON.stringify(m))});
window.measure=async ({count,fixed,round})=>{
 const durations=[],reads=[],writes=[];let cleanup=0,backfill=0,batches=0,peakStart=mem();peak=peakStart;
 const observer=setInterval(sample,10);
 try{
  for(const [name,maintain] of [['stat',repo.maintainStatisticsIndex],['review',repo.maintainReviewIndex]]){
   let done=false,clearing=true;const controller=adaptiveIndexBatch();
   while(!done){
    const start=performance.now();
    const work=maintain(fixed?100:controller.size());
    if(batches%50===0){
     const t=performance.now(),rows=await repo.listTasks(list.id,20);reads.push(performance.now()-t);if(rows.length!==20)throw Error('bad page');
     if(batches%200===0){const row=await repo.find(id(2)),s=performance.now();await repo.execute(id(900000+round*100000+batches),{type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'Edited '+batches}},at);writes.push(performance.now()-s)}
    }
    done=await work;const elapsed=performance.now()-start;durations.push(elapsed);controller.observe(elapsed);batches++;sample();
    const marker=await store.transact(ns,'readonly',t=>t.get('view-'+name+'-ready-cleanup'));
    if(clearing&&marker!==undefined)cleanup+=elapsed;else{clearing=false;backfill+=elapsed}
    if(batches%100===0)await new Promise(r=>setTimeout(r,0));
   }
  }
  const v=await repo.catalogVersion(),r=await repo.find(id(2));
  const facts=await store.transact(ns,'readonly',async t=>{let n=0,b=0;for(const p of ['view-stat:','view-review:task:']){let after;for(;;){const page=await t.scan(p,501,after);for(const [k,v] of page.slice(0,500)){n++;b+=bytes(k,v)}if(page.length<=500)break;after=page[499][0]}}return {n,b}});
  if(facts.n!==count*2)throw Error('bad fact count '+facts.n);
  const report=async()=>{const result={};for(const [key,fn] of [['stats',()=>repo.statisticsWorkspace(today,zone,v)],['review',()=>repo.reviewModel({since:today,until:today},{since:'2026-12-05',until:'2026-12-05'},today,zone,v)]]){const s=performance.now();try{await fn();result[key]={status:'ok',ms:performance.now()-s}}catch(e){if(!/安全.*上限/.test(String(e)))throw e;result[key]={status:'budget-rejected',ms:performance.now()-s}}}return result};
  const indexed=await report();sample();
  return {count,batches,cleanup,backfill,durations,reads,writes,facts,usage:await estimate(),heapStart:peakStart,heapPeakSample:peak,indexed,edited:r.title};
 }finally{clearInterval(observer)}
};
window.ready=true;
`;
const bundle=await build({stdin:{contents:fixture,loader:'ts',resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',logLevel:'error'});
const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script type="module" src="/fixture.js"></script>')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--enable-precise-memory-info']});
const summary=a=>{const b=[...a].sort((x,y)=>x-y);return {n:b.length,p50:b[Math.floor(b.length*.5)],p95:b[Math.floor(b.length*.95)],p99:b[Math.floor(b.length*.99)],max:b.at(-1)}};
try{for(const count of sizes){const context=await browser.newContext({timezoneId:'UTC'});try{const page=await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.ready);const seeded=await page.evaluate(n=>window.seed(n),count);console.log('SEEDED '+JSON.stringify({count,...seeded}));for(let round=0;round<(repeat?2:1);round++){if(round)await page.evaluate(()=>window.invalidate());const r=await page.evaluate(x=>window.measure(x),{count,fixed,round});assert.equal(r.facts.n,count*2);console.log('IDB_CAPACITY '+JSON.stringify({...r,round,fixed,durations:summary(r.durations),reads:summary(r.reads),writes:summary(r.writes),seeded}));}}finally{await context.close()}}}finally{await browser.close();await new Promise(r=>server.close(r))}
