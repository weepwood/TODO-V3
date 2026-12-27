import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const fixture=`
import {openV3IndexedDB} from './src/services/v3/indexeddb.ts';
import {createV3Repository} from './src/services/v3/repository.ts';
import {openV3Application} from './src/services/v3/application.ts';
import {openV3WebSession} from './src/services/v3/web-session.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',scope={workspaceId:w,deviceId:d,generation:'1'},ns=JSON.stringify([w,d,'1']);
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z',today='2026-12-06',zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const tasks=Array.from({length:250},(_,i)=>({kind:'task',id:id(100+i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at}));
const period={since:today,until:today},prior={since:'2026-12-05',until:'2026-12-05'};
const offline={bootstrap(){throw Error('unexpected network')}};
const store=await openV3IndexedDB('guest'),repo=createV3Repository(store,scope);
const reports=async(r=repo)=>{const v=await r.catalogVersion();return [await r.statisticsWorkspace(today,zone,v),await r.reviewModel(period,prior,today,zone,v)]};
const edit=(r,i,title,rev='1')=>r.execute(id(1000+i),{type:'task.edit',id:tasks[i].id,baseRevision:rev,patch:{title}},at);
window.dropFacts=()=>store.transact(ns,'readwrite',async t=>{for(const p of ['view-stat','view-review','view-derived-','view-aggregate'])for(const [k] of await t.scan(p))await t.remove(k)});
window.seed=async()=>{await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...tasks]});await window.dropFacts();return reports()};
window.openLegacy=async()=>{const app=await openV3Application(store,scope,offline);const result=await reports(app);await app.dispose();return result};
window.reports=()=>reports();
window.inspect=()=>store.transact(ns,'readonly',async t=>({stat:await t.get('view-stat-ready'),review:await t.get('view-review-ready'),sp:await t.get('view-stat-progress'),rp:await t.get('view-review-progress'),count:(await t.scan('view-review:task:')).length}));
window.finish=async()=>{for(const maintain of [repo.maintainStatisticsIndex,repo.maintainReviewIndex]){let done=false;for(let i=0;i<12&&!done;i++)done=await maintain();if(!done)throw Error('backfill incomplete')}return reports()};
window.legacyEdit=()=>edit(createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,put:(k,v)=>/^view-(derived-|review|stat:|task-focus|session-)/.test(k)?Promise.resolve():t.put(k,v),remove:k=>/^view-(derived-|review|stat:|task-focus|session-)/.test(k)?Promise.resolve():t.remove(k)}))},scope),0,'Legacy edit');
window.edit=i=>edit(repo,i,'Peer '+i);
window.version=()=>repo.catalogVersion();
window.overview=async()=>repo.statisticsOverview(today,zone,await repo.catalogVersion());
window.finishAggregate=async()=>{for(let i=0;i<20;i++)if(await repo.maintainStatisticsAggregate(32))return window.overview();throw Error('aggregate not ready')};
window.r57Complete=async()=>{const old=createV3Repository({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get:k=>k.startsWith('view-aggregate')?Promise.resolve(undefined):t.get(k),put:(k,v)=>k.startsWith('view-aggregate')?Promise.resolve():t.put(k,v),remove:k=>k.startsWith('view-aggregate')?Promise.resolve():t.remove(k)}))},scope);const row=await old.find(tasks[6].id);return old.execute(id(2006),{type:'task.complete',id:row.id,baseRevision:row.revision},at)};
window.stale=v=>repo.statisticsWorkspace(today,zone,v);
window.startRead=async(kind,abort)=>{let release,entered;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r);window.releaseRead=release;
 const controller=new AbortController();window.abortRead=()=>controller.abort();let paused=false;
 const instrument=createV3Repository({transact:async(s,m,fn)=>{let page=false;const result=await store.transact(s,m,t=>fn({...t,scan:(p,...a)=>{if(p===(kind==='review'?'view-review:task:':'view-stat:task:'))page=true;return t.scan(p,...a)}}));if(page&&!paused){paused=true;entered();await gate}return result}},scope);
 const v=await repo.catalogVersion();window.pendingRead=(kind==='review'?instrument.reviewModel(period,prior,today,zone,v,controller.signal):instrument.statisticsWorkspace(today,zone,v,controller.signal)).then(()=>({ok:true}),e=>({error:String(e)}));await ready;
};
let session,unsub,notices=0;
window.openSession=async()=>{session=await openV3WebSession('guest',scope,offline);unsub=session.app.subscribe(()=>notices++);return session.app.indexMaintenanceStatus()};
window.closeSession=async()=>{unsub?.();await session?.close()};
window.notices=()=>notices;
window.maintenanceStatus=()=>session.app.indexMaintenanceStatus();
window.lockMaintenance=async()=>{let entered;const ready=new Promise(r=>entered=r);window.lockDone=navigator.locks.request('todo-v3-session:'+JSON.stringify(['guest',w,d])+':1:index-maintenance',async()=>{await new Promise(r=>{window.unlockMaintenance=r;entered()})});await ready};
window.holdForeground=async()=>{let entered;const ready=new Promise(r=>entered=r);window.foregroundDone=navigator.locks.request('todo-v3-session:'+JSON.stringify(['guest',w,d])+':1:foreground',{mode:'shared'},async()=>{await new Promise(r=>{window.releaseForeground=r;entered()})});await ready};
window.frontRead=()=>session.app.listTasks(list.id,20);
window.frontEdit=async()=>{const row=await session.app.find(tasks[4].id);return session.app.execute({type:'task.edit',id:row.id,baseRevision:row.revision,patch:{title:'Foreground edit'}},id(9999))};
window.checkTiming=async()=>{
 const samples=[],diagnostic=await openV3IndexedDB('guest',indexedDB,t=>{samples.push(t);throw Error('observer failure')});
 const isolated=ns+':diagnostic';
 try{
  await diagnostic.transact(isolated,'readwrite',async t=>{await t.get('missing');await t.put('row','1');await t.scan('row');await t.remove('row')});
  await diagnostic.transact(isolated,'readwrite',async t=>{await t.put('rollback','1');throw Error('abort fixture')}).catch(()=>{});
  const value=await diagnostic.transact(isolated,'readonly',t=>t.get('rollback'));
  return {samples,value};
 }finally{diagnostic.close()}
};
window.ready=true;
`;
test('real IndexedDB legacy index backfill, old writer and cross-tab paginated fences',async()=>{
 const bundle=await build({stdin:{contents:fixture,loader:'ts',resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script type="module" src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const context=await browser.newContext({timezoneId:'UTC'}),a=await context.newPage(),b=await context.newPage();
   const open=async p=>{await p.goto('http://127.0.0.1:'+server.address().port);await p.waitForFunction(()=>window.ready)};
   await open(a);
   const timing=await a.evaluate(()=>window.checkTiming());
   assert.equal(timing.value,undefined);assert.equal(timing.samples.length,2);
   const t=timing.samples[0];assert.equal(t.mode,'readwrite');assert.equal(t.firstKind,'get');
   for(const k of ['put','getAll','delete']){assert.equal(t.requests[k].count,1);assert.ok(t.requests[k].ms>=0)}
   assert.ok(t.totalMs>=0&&t.firstResponseMs>=0&&t.completionMs>=0);
   const initial=await a.evaluate(()=>window.seed());
   assert.equal(await a.evaluate(()=>window.overview()),null);
   assert.deepEqual(await a.evaluate(()=>window.openLegacy()),initial);
   const partial=await a.evaluate(()=>window.inspect());assert.equal(partial.stat,undefined);assert.equal(partial.review,undefined);assert.ok(partial.sp&&partial.rp);
   await a.reload();await a.waitForFunction(()=>window.ready);await open(b);
   assert.deepEqual(await a.evaluate(()=>window.finish()),initial);
   const v=await a.evaluate(()=>window.version());await b.evaluate(()=>window.legacyEdit());
   await assert.rejects(a.evaluate(v=>window.stale(v),v),/view-changed/);
   const fallback=await a.evaluate(()=>window.reports());assert.ok(fallback[0].data.tasks.some(t=>t.title==='Legacy edit'));
   assert.deepEqual(await a.evaluate(()=>window.finish()),fallback);
   await a.evaluate(()=>window.startRead('review'));await b.evaluate(()=>window.edit(1));await a.evaluate(()=>window.releaseRead());
   assert.match((await a.evaluate(()=>window.pendingRead)).error,/view-changed/);
   await a.evaluate(()=>window.startRead('statistics'));await a.evaluate(()=>{window.abortRead();window.releaseRead()});
   assert.match((await a.evaluate(()=>window.pendingRead)).error,/abort/i);
   await Promise.all([a.evaluate(()=>window.edit(2)),b.evaluate(()=>window.edit(3))]);
   const result=await a.evaluate(()=>window.reports());assert.deepEqual(await b.evaluate(()=>window.reports()),result);
   for(const title of ['Legacy edit','Peer 1','Peer 2','Peer 3'])assert.ok(result[0].data.tasks.some(t=>t.title===title));
   assert.equal((await a.evaluate(()=>window.inspect())).count,250);
   const before=await a.evaluate(()=>window.finishAggregate());
   assert.equal(before.active,250);assert.equal(before.pending,250);
   assert.deepEqual(await b.evaluate(()=>window.overview()),before);
   await b.evaluate(()=>window.r57Complete());assert.equal(await a.evaluate(()=>window.overview()),null);
   await a.reload();await a.waitForFunction(()=>window.ready);
   const rebuilt=await a.evaluate(()=>window.finishAggregate());
   assert.equal(rebuilt.active,250);assert.equal(rebuilt.pending,249);
   assert.equal(rebuilt.days.find(d=>d.date==='2026-12-05').completed,1);
   assert.deepEqual(await b.evaluate(()=>window.overview()),rebuilt);
   console.log('V3_AGGREGATE_REAL_IDB_OK '+engine.name());
   console.log('V3_INDEX_LIFECYCLE_REAL_IDB_OK '+engine.name());
   // Explicitly hold the same production lease to verify non-queuing and
   // no writes while another tab owns maintenance.
   await a.evaluate(()=>window.dropFacts());
   await a.evaluate(()=>window.lockMaintenance());
   await Promise.all([a.evaluate(()=>window.openSession()),b.evaluate(()=>window.openSession())]);
   await a.waitForTimeout(500);
   const blocked=await b.evaluate(()=>window.inspect());assert.equal(blocked.sp,undefined);assert.equal(blocked.rp,undefined);
   const queued=await b.evaluate(async()=> (await navigator.locks.query()).pending.filter(l=>l.name.endsWith(':index-maintenance')).length);assert.equal(queued,0);
   await a.evaluate(()=>window.holdForeground());
   await a.evaluate(()=>window.unlockMaintenance());
   await b.waitForTimeout(700);
   const protectedState=await b.evaluate(()=>window.inspect());assert.deepEqual(protectedState,blocked);
   assert.equal((await a.evaluate(()=>window.frontRead())).length,20);
   await a.evaluate(()=>window.frontEdit());
   assert.equal((await b.evaluate(()=>window.inspect())).count,1);
   assert.equal(await b.evaluate(async()=> (await navigator.locks.query()).pending.filter(l=>l.name.endsWith(':foreground')).length),0);
   await a.evaluate(()=>window.releaseForeground());
   // Repeated input in A must defer maintenance in B even without a DB call.
   for(let i=0;i<6;i++){await a.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'x'})));await b.waitForTimeout(100)}
   assert.equal((await b.evaluate(()=>window.inspect())).sp,undefined);
   assert.equal((await b.evaluate(()=>window.inspect())).rp,undefined);
   await waitForState(b,async()=>{const x=await window.inspect();return !!x.sp||!!x.rp},null,{timeout:15000});
   await a.evaluate(()=>window.closeSession());
   for(let i=0;i<200;i++){if((await b.evaluate(()=>window.maintenanceStatus())).every(Boolean))break;await b.waitForTimeout(100)}
   assert.ok((await b.evaluate(()=>window.maintenanceStatus())).every(Boolean));
   const scheduledOverview=await b.evaluate(()=>window.overview());assert.equal(scheduledOverview.pending,249);
   await b.waitForFunction(()=>window.notices()>0,null,{timeout:5000});
   const final=await b.evaluate(()=>window.inspect());assert.equal(final.count,250);assert.equal(final.sp,undefined);assert.equal(final.rp,undefined);
   await b.evaluate(()=>window.closeSession());
   assert.equal(await b.evaluate(async()=> (await navigator.locks.query()).held.filter(l=>l.name.endsWith(':index-maintenance')).length),0);
   console.log('V3_INDEX_MAINTENANCE_COORDINATION_OK '+engine.name());
  }finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
