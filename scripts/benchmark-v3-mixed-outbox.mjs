// Run with: node --import=tsx scripts/benchmark-v3-mixed-outbox.mjs
// Synthetic temporary SQLite only; measures one independent remote frame.
import assert from 'node:assert/strict';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001', id=(n)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=(n)=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null},day={kind:'date',date:'2026-12-06'};
const task=(i)=>({kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});
for (const count of [100,500]) for(const mixed of [false,true]) {
 const store=sqliteFixture(), metrics={get:0,put:0,scan:0,remove:0};let measuring=false;
 const instrument={transact:(scope,mode,fn)=>store.transact(scope,mode,tx=>fn(Object.fromEntries(Object.entries(tx).map(([k,f])=>[k,(...args)=>{if(measuring)metrics[k]++;return f(...args)}]))))};
 const repo=createV3Repository(instrument,{workspaceId:w,deviceId:d,generation:'1'});
 try{
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:count+1},(_,i)=>task(i+1))]});
  for(let i=1;i<=count;i++)await repo.execute(op(i),i===1&&mixed?{type:'task.schedule',id:id(i),baseRevision:'1',start:day,deadline:null,durationMinutes:30}:{type:'task.edit',id:id(i),baseRevision:'1',patch:{title:'Offline '+i}},at);
  measuring=true;const start=performance.now();await repo.receiveCommit({workspaceId:w,from:'0',to:'1',changes:[{...task(count+1),revision:'2',title:'Independent remote'}]});const ms=performance.now()-start;measuring=false;
  assert.equal((await repo.syncState()).pendingCount,count);
  assert.equal((await repo.find(id(count+1))).title,'Independent remote');
  for(let i=1;i<=count;i++){const r=await repo.find(id(i));if(i===1&&mixed)assert.deepEqual(r.start,day);else assert.equal(r.title,'Offline '+i)}
  console.log(JSON.stringify({count,mixed,ms:+ms.toFixed(2),metrics}));
 }finally{store.destroy()}
}
