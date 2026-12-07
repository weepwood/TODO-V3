// Run with: node --import=tsx scripts/benchmark-v3-architecture.mjs
// Synthetic temporary SQLite only. No network, real accounts or native data.
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
const projection=process.argv.includes('--full')?'full':'incremental';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task=i=>({kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});
function fixture(){
 const s=sqliteFixture(),metrics={get:0,put:0,scan:0,remove:0},instrument={transact:(scope,mode,fn)=>s.transact(scope,mode,tx=>fn(Object.fromEntries(Object.entries(tx).map(([k,f])=>[k,(...a)=>{metrics[k]++;return f(...a)}]))))};
 return {s,repo:createV3Repository(instrument,{workspaceId:w,deviceId:d,generation:'1'},{projection}),metrics,reset(){for(const k in metrics)metrics[k]=0}}
}
for(const count of [10000,100000]){
 const f=fixture();
 try{
  await f.repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:count},(_,i)=>task(i+1))]});
  f.reset();const t=performance.now();let examined=0,pages=0,token=null;
  do{const r=await f.repo.taskPage({kind:'search',text:'nonexistent-unique-needle'},50,token);assert.equal(r.status,'ok');assert.equal(r.rows.length,0);examined+=r.examined;pages++;token=r.next;assert.ok(pages<=count+1)}while(token);
  console.log('AUDIT_SEARCH',JSON.stringify({count,examined,pages,ms:+(performance.now()-t).toFixed(2),metrics:f.metrics}));
 }finally{f.s.destroy()}
}
for(const pending of [0,10,100,500]){
 const f=fixture();
 try{
  await f.repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:pending+1},(_,i)=>task(i+1))]});
  for(let i=1;i<=pending;i++)await f.repo.execute(op(i),{type:'task.edit',id:id(i),baseRevision:'1',patch:{title:'Offline '+i}},at);
  f.reset();const t=performance.now();await f.repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task(pending+1),revision:'2',title:'Remote unrelated edit'}]});
  console.log('AUDIT_REPLAY',JSON.stringify({projection,pending,ms:+(performance.now()-t).toFixed(2),metrics:f.metrics}));
  assert.equal((await f.repo.find(id(pending+1))).title,'Remote unrelated edit');
  assert.equal((await f.repo.syncState()).pendingCount,pending);
  if(pending)assert.equal((await f.repo.find(id(pending))).title,'Offline '+pending);
 }finally{f.s.destroy()}
}
