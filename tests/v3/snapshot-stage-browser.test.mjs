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
import {createV3Transport} from './src/services/v3/transport.ts';
import {createSyncEngine} from './src/services/v3/sync-engine.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',owner='30000000-0000-4000-8000-000000000001';
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'};
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task={kind:'task',id:id(2),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'date',date:'2026-12-05'},deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at};
const rows=[list,task,{...task,id:id(3)}],manifest={workspaceId:w,snapshotId:id(100),cursor:'0',total:3};
window.checkCandidate=async step=>{
 const store=await openV3IndexedDB(id(999)),repo=createV3Repository(store,scope);
 const ns=JSON.stringify([w,d,'1']),m={...manifest,snapshotId:id(998),cursor:'1',total:64};
 const prefix='image:'+m.snapshotId+':';
 const raw=()=>store.transact(ns,'readonly',tx=>tx.scan(''));
 try{
  if(step==='view'){
   await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list]});
   const batch=[list,...Array.from({length:63},(_,i)=>({...task,id:id(2+i)}))];
   await repo.appendSnapshot(await repo.beginSnapshot(m),{...m,status:'ok',rows:batch,next:null});
   await store.transact(ns,'readwrite',tx=>tx.remove(prefix+'view:'+id(33)));
  }else if(step==='balance'){
   await store.transact(ns,'readwrite',async tx=>{
    await tx.put(prefix+'view:'+id(33),await tx.get(prefix+'confirmed:'+id(33)));
    await tx.put(prefix+'wallet:balance','1');
   });
  }else await store.transact(ns,'readwrite',tx=>tx.put(prefix+'wallet:balance','0'));
  const p=await repo.snapshotProgress(),before=await raw(),report=await repo.inspectStaging();
  let error=null;
  try{await repo.publishSnapshot(p)}catch(e){error=e.message}
  return {error,issues:report.snapshot.issues,unchanged:JSON.stringify(before)===JSON.stringify(await raw()),
   cursor:(await repo.status()).cursor,count:(await repo.list()).length,staged:(await repo.snapshotProgress())?.count??null};
 }finally{store.close()}
};
window.readActive=async()=>{
 const store=await openV3IndexedDB(owner),repo=createV3Repository(store,scope);
 try{const initialized=await repo.openLocalFormat(),search=await repo.taskPage({kind:'search',text:'Task'}),browse=await repo.taskPage({kind:'browse',view:'all',day:'2026-12-05',timeZone:'UTC',text:'',priority:0,listId:null,tagId:null});return {initialized,rows:await repo.list(),indexed:await repo.listTasks(list.id),search:search.rows,browse:browse.rows,planning:(await repo.planningPage({mode:'day',day:'2026-12-05',timeZone:'UTC',listId:null})).tasks,statistics:(await repo.statisticsWorkspace('2026-12-05',Intl.DateTimeFormat().resolvedOptions().timeZone,await repo.catalogVersion())).data.tasks}}finally{store.close()}
};
window.runFragment=async(interrupt)=>{
 const store=await openV3IndexedDB(owner),repo=createV3Repository(store,scope),offsets=[],acks=[];
 const changes=[{...task,revision:'2',title:'Committed title'},{...task,id:id(4)}];
 const frameManifest={status:'fragment-required',head:'1',from:'0',to:'1',total:2,fingerprint:'e'.repeat(64)};
 const transport=createV3Transport(new URL(location.origin+'/sync'),scope,async()=>'fixture',async(input,init)=>{
  const route=String(input).split('/').at(-1),body=JSON.parse(init.body);let result;
  if(route==='epoch2-pull')result=body.cursor==='0'?frameManifest:{status:'ok',head:'1',commits:[]};
  else if(route==='epoch2-commit-fragment'){
   offsets.push(body.offset);
   if(interrupt&&body.offset===1)return new Response('{}',{status:503});
   result={status:'ok',workspaceId:w,head:'1',from:'0',to:'1',total:2,fingerprint:frameManifest.fingerprint,offset:body.offset,next:body.offset===0?1:null,changes:[changes[body.offset]]};
  }else if(route==='epoch2-ack'){acks.push(body.cursor);result={ok:true}}
  else throw Error('unexpected route '+route);
  return new Response(JSON.stringify(result));
 });
 try{
  let error=null;try{await createSyncEngine(repo,transport,{sleep:async()=>{}}).sync()}catch(e){error=String(e)}
  const stage=await store.transact(JSON.stringify([w,d,'1']),'readonly',t=>t.scan('fragment-stage:'));
  return {error,offsets,acks,diagnostics:await repo.inspectStaging(),stage:stage.length,cursor:(await repo.syncState()).cursor,rows:await repo.list(),indexed:await repo.listTasks(list.id)};
 }finally{store.close()}
};
window.run=async(interrupt)=>{
 const store=await openV3IndexedDB(owner),repo=createV3Repository(store,scope),requests=[];
 const transport=createV3Transport(new URL(location.origin+'/sync'),scope,async()=>'fixture',async(input,init)=>{
  const route=String(input).split('/').at(-1),body=JSON.parse(init.body);requests.push([route,body.afterId??null]);let p;
  if(route==='epoch2-bootstrap-page')p={status:'ok',workspaceId:w,cursor:'0',rows:[list],next:list.id};
  else if(route==='epoch2-snapshot-open')p=manifest;
  else if(route==='epoch2-snapshot-close')p={ok:true};
  else if(route==='epoch2-snapshot-page'){
   if(interrupt&&body.afterId!==null)return new Response('{}',{status:503});
   const offset=body.afterId===null?0:rows.findIndex(r=>r.id===body.afterId)+1;
   p={status:'ok',...manifest,rows:rows.slice(offset,offset+1),next:offset+1===rows.length?null:rows[offset].id};
  }else throw Error('unexpected route '+route);
  return new Response(JSON.stringify(p));
 });
 try{
  let error=null;try{await transport.bootstrapInto(repo,'0')}catch(e){error=String(e)}
  return {error,requests,diagnostics:await repo.inspectStaging(),progress:await repo.snapshotProgress(),initialized:await repo.isInitialized(),rows:await repo.list()};
 }finally{store.close()}
};
`;
test('Chromium and WebKit persist snapshot and frame checkpoints across page reload and atomically publish',async()=>{
 const bundle=await build({stdin:{contents:fixture,loader:'ts',resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script src="/fixture.js"></script>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>typeof window.run==='function');
   const first=await page.evaluate(()=>window.run(true));
   assert.match(first.error,/503/);assert.equal(first.initialized,false);assert.equal(first.rows.length,0);assert.equal(first.progress.count,1);assert.equal(first.diagnostics.snapshot.state,'partial');
   await page.reload();await page.waitForFunction(()=>typeof window.run==='function');
   const second=await page.evaluate(()=>window.run(false));
   assert.equal(second.error,null);assert.equal(second.initialized,true);assert.equal(second.rows.length,3);assert.equal(second.progress,null);assert.equal(second.diagnostics.snapshot.state,'absent');
   assert.deepEqual(second.requests.map(r=>r[0]),['epoch2-snapshot-page','epoch2-snapshot-page','epoch2-snapshot-close']);
   assert.equal(second.requests[0][1],first.progress.afterId);
   await page.reload();await page.waitForFunction(()=>typeof window.readActive==='function');
   const active=await page.evaluate(()=>window.readActive());
   assert.equal(active.initialized,true);assert.deepEqual(active.rows,second.rows);assert.equal(active.indexed.length,2);assert.equal(active.search.length,2);assert.deepEqual(active.search,active.browse);assert.deepEqual(active.planning,active.browse);assert.deepEqual(active.statistics.map(r=>r.id),active.browse.map(r=>r.id));
   console.log('V3_DURABLE_SNAPSHOT_INDEXEDDB_OK '+engine.name());
   const partial=await page.evaluate(()=>window.runFragment(true));
   assert.match(partial.error,/503/);assert.deepEqual(partial.rows,active.rows);assert.equal(partial.cursor,'0');assert.equal(partial.stage,3);assert.equal(partial.diagnostics.fragment.state,'partial');assert.deepEqual(partial.offsets,[0,1,1,1]);assert.deepEqual(partial.acks,[]);
   await page.reload();await page.waitForFunction(()=>typeof window.runFragment==='function');
   const resumed=await page.evaluate(()=>window.runFragment(false));
   assert.equal(resumed.error,null);assert.equal(resumed.cursor,'1');assert.equal(resumed.stage,0);assert.equal(resumed.diagnostics.fragment.state,'absent');assert.deepEqual(resumed.offsets,[1]);assert.deepEqual(resumed.acks,['1']);assert.equal(resumed.rows.length,4);assert.equal(resumed.indexed.length,3);assert.ok(resumed.rows.some(r=>r.title==='Committed title'));
   console.log('V3_DURABLE_FRAGMENT_INDEXEDDB_OK '+engine.name());
   for(const [step,issue,message] of [
    ['view','snapshot-view-mismatch','snapshot view mismatch'],
    ['balance','snapshot-wallet-mismatch','snapshot wallet mismatch'],
    ['retry',null,null],
   ]){
    await page.reload();
    await page.waitForFunction(()=>typeof window.checkCandidate==='function');
    const result=await page.evaluate(step=>window.checkCandidate(step),step);
    assert.deepEqual(result,issue
     ?{error:message,issues:[issue],unchanged:true,cursor:'0',count:1,staged:64}
     :{error:null,issues:[],unchanged:false,cursor:'1',count:64,staged:null});
   }
   console.log('V3_SNAPSHOT_PROJECTION_RETRY_OK '+engine.name());
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
