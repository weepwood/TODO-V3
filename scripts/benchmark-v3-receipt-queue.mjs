// Run with: node --import=tsx scripts/benchmark-v3-receipt-queue.mjs
// Synthetic temporary SQLite only; measures one head receipt, not a full queue drain.
import assert from 'node:assert/strict';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001', id=(n)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=(n)=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task=(i)=>({kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});

async function sample(count, frameFirst, projection) {
 const store=sqliteFixture();
 const metrics={scans:0,rows:0,outboxScans:0,outboxRows:0};
 let measuring=false, scope;
 const instrument={transact:(s,mode,fn)=>{
  scope=s;
  return store.transact(s,mode,tx=>fn({...tx,async scan(...args){
   const result=await tx.scan(...args);
   if(measuring){
    metrics.scans++; metrics.rows+=result.length;
    if(args[0].endsWith('outbox:')){
     metrics.outboxScans++; metrics.outboxRows+=result.length;
    }
   }
   return result;
  }}));
 }};
 const repo=createV3Repository(instrument,{workspaceId:w,deviceId:d,generation:'1'},{projection});
 try {
  await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:count},(_,i)=>task(i+1))]});
  for(let i=1;i<=count;i++){
   await repo.execute(op(i),{type:'task.edit',id:id(i),baseRevision:'1',patch:{title:'Offline '+i}},at);
  }
  const frame={workspaceId:w,from:'0',to:'1',changes:[{...task(1),revision:'2',title:'Offline 1'}]};
  const receipt={workspaceId:w,deviceId:d,generation:'1',operationId:op(1),status:'accepted',cursor:'1',reason:null,entityRevision:'2'};
  if(frameFirst) await repo.receiveCommit(frame);
  measuring=true;
  const cpu=process.cpuUsage(),start=performance.now();
  await repo.receiveReceipt(receipt);
  const ms=performance.now()-start,used=process.cpuUsage(cpu);
  measuring=false;
  assert.equal((await repo.syncState()).pendingCount,frameFirst?count-1:count);
  const image=()=>store.transact(scope,'readonly',tx=>tx.scan(''));
  const intermediate=count===100?await image():null;
  if(!frameFirst) await repo.receiveCommit(frame);
  assert.equal((await repo.syncState()).pendingCount,count-1);
  assert.equal((await repo.findConfirmed(id(1))).title,'Offline 1');
  assert.equal((await repo.nextPush()).operationId,op(2));
  for(const i of [1,2,count]) assert.equal((await repo.find(id(i))).title,'Offline '+i);
  console.log(JSON.stringify({count,frameFirst,projection,ms:+ms.toFixed(2),cpuMs:(used.user+used.system)/1000,...metrics}));
  return [intermediate,count===100?await image():null];
 } finally { store.destroy(); }
}
for(const count of [100,1000,5000]) for(const frameFirst of [false,true]) {
 const actual=await sample(count,frameFirst,'incremental');
 if(count===100){
  assert.deepEqual(actual,await sample(count,frameFirst,'full'));
  console.log(JSON.stringify({count,frameFirst,oracle:'identical receipt and final SQLite images'}));
 }
}
