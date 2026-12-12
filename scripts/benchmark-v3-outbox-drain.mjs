// Run with: node --import=tsx scripts/benchmark-v3-outbox-drain.mjs
// Synthetic temporary SQLite; time only receipt/frame handling. 5000 is a two-operation sample.
import assert from 'node:assert/strict';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001', id=(n)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),op=(n)=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task=(i)=>({kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});

async function drain(count,steps,shared=false){
 const store=sqliteFixture();let phase;
 const r={scans:0,rows:0,t:[]},f={scans:0,rows:0,t:[]};
 const instrument={transact:(s,mode,fn)=>store.transact(s,mode,tx=>fn({...tx,async scan(...args){const result=await tx.scan(...args); if(phase && args[0].endsWith('outbox:')){phase.scans++;phase.rows+=result.length} return result;}}))};
 const repo=createV3Repository(instrument,{workspaceId:w,deviceId:d,generation:'1'},{projection:'incremental'});
 try{await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:shared?1:count},(_,i)=>task(i+1))]});
 for(let i=1;i<=count;i++) await repo.execute(op(i),{type:'task.edit',id:id(shared?1:i),baseRevision:String(shared?i:1),patch:{title:'Offline '+i}},at);
 for(let i=1;i<=steps;i++){
 const revision=String(shared?i+1:2);
 const frame={workspaceId:w,from:String(i-1),to:String(i),changes:[{...task(shared?1:i),revision,title:'Offline '+i}]};
 const receipt={workspaceId:w,deviceId:d,generation:'1',operationId:op(i),status:'accepted',cursor:String(i),reason:null,entityRevision:revision};
 phase=r;let t=performance.now();await repo.receiveReceipt(receipt);r.t.push(performance.now()-t);
 phase=f;t=performance.now();await repo.receiveCommit(frame);f.t.push(performance.now()-t);phase=null;
 }
 assert.equal((await repo.syncState()).pendingCount,count-steps);assert.equal((await repo.findConfirmed(id(shared?1:steps))).title,'Offline '+steps);
 for(const x of [r,f]){x.ms=+x.t.reduce((a,b)=>a+b).toFixed(2);x.p95=+x.t.sort((a,b)=>a-b)[Math.ceil(steps*.95)-1].toFixed(2);delete x.t}
 console.log(JSON.stringify({count,steps,shared,r,f}));
 }finally{store.destroy()}
}
await drain(100,100);await drain(1000,1000);await drain(5000,2);await drain(100,100,true)
