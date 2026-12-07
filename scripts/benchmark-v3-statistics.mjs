// Compact fact scan vs original full entity scan, disposable SQLite only.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'},list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const store=sqliteFixture(),metrics={get:0,entityGets:0,scan:0,logicalReadBytes:0};
const instrument=legacy=>({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,async get(k){metrics.get++;if(k.startsWith('view:'))metrics.entityGets++;const v=await t.get(k);if(v!==undefined)metrics.logicalReadBytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return legacy&&k==='view-stat-ready'?undefined:v},async scan(...a){metrics.scan++;const rows=await t.scan(...a);for(const [k,v] of rows)metrics.logicalReadBytes+=Buffer.byteLength(k)+Buffer.byteLength(v);return rows}}))});
try{
 const repo=createV3Repository(instrument(false),scope),legacy=createV3Repository(instrument(true),scope),count=30000,focusCount=10000;
 const rows=[list,...Array.from({length:count},(_,n)=>{const i=n+1,done=i%3===0;return {kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:done?10:0,occurrence:null,title:'Task '+i,notes:'工作记录 '.repeat(128),priority:0,status:done?'completed':'pending',createdAt:at,updatedAt:at,completedAt:done?at:null,deletedAt:null}}),
 ...Array.from({length:focusCount},(_,n)=>({kind:'focus',id:id(count+n+1),workspaceId:w,revision:'1',taskId:id(n+1),ownerDeviceId:d,startedAt:n%2?'2025-01-01T00:00:00.000Z':'2026-12-04T00:00:00.000Z',endedAt:n%2?'2025-01-01T00:30:00.000Z':'2026-12-04T00:30:00.000Z',status:n%5?'finished':'cancelled'}))];
 await repo.bootstrap({workspaceId:w,cursor:'0',rows});
 const index=await store.transact(JSON.stringify([w,d,'1']),'readonly',async t=>{let after,rows=0,logicalBytes=0;for(;;){const p=await t.scan('view-stat:',200,after);for(const [k,v] of p){rows++;logicalBytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}if(p.length<200)break;after=p.at(-1)[0]}return {rows,logicalBytes}});
 assert.equal(index.rows,count+8000);
 const v=await repo.catalogVersion(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const run=async r=>{for(const k of Object.keys(metrics))metrics[k]=0;const t=performance.now(),result=await r.statisticsWorkspace('2026-12-06',zone,v);return {result,ms:+(performance.now()-t).toFixed(2),metrics:{...metrics}}};
 const before=await run(legacy),after=await run(repo);assert.deepEqual(after.result,before.result);assert.equal(after.result.data.tasks.length,count);
 const compact=({result,...other})=>({...other,tasks:result.data.tasks.length,sessions:result.data.sessions.length,forecastSessions:result.data.forecastSessions.length});
 console.log('V3_STATISTICS_BENCH '+JSON.stringify({count,focusCount,index,before:compact(before),after:compact(after)}));
}finally{store.destroy()}
