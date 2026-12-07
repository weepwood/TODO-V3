// Compare bounded month-bucket union with the original full planning scan.
// Uses only disposable synthetic SQLite. No real accounts or native data.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z',date=date=>({kind:'date',date});
const scope={workspaceId:w,deviceId:d,generation:'1'},list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const count=100000,store=sqliteFixture(),metrics={get:0,entityGets:0,scan:0,scanRows:0};
const adapter=legacy=>({transact:(s,m,fn)=>store.transact(s,m,t=>fn({...t,get(k){metrics.get++;if(k.startsWith('view:')&&k!=='view:'+list.id)metrics.entityGets++;return legacy&&k==='view-plan-ready'?Promise.resolve(undefined):t.get(k)},async scan(...a){metrics.scan++;const rows=await t.scan(...a);metrics.scanRows+=rows.length;return rows}}))});
try{
 const repo=createV3Repository(adapter(false),scope),legacy=createV3Repository(adapter(true),scope);
 const rows=[list,...Array.from({length:count},(_,n)=>{const i=n+1;return {kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:i%1000===0?date('2026-12-06'):i%10===0?null:date('2024-01-01'),deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Task '+i,notes:'Synthetic task',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null}}),
 ...Array.from({length:10000},(_,n)=>({kind:'calendar',id:id(count+n+1),workspaceId:w,revision:'1',title:'Event '+n,start:date(n%1000===0?'2026-12-06':'2024-01-01'),end:date(n%1000===0?'2026-12-07':'2024-01-02'),archived:false}))];
 await repo.bootstrap({workspaceId:w,cursor:'0',rows});
 const index=await store.transact(JSON.stringify([w,d,'1']),'readonly',async t=>{let after,rows=0,logicalBytes=0;for(;;){const p=await t.scan('view-plan:',200,after);for(const [k,v] of p){rows++;logicalBytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}if(p.length<200)break;after=p.at(-1)[0]}return {rows,logicalBytes}});
 const run=async(r,q)=>{for(const k of Object.keys(metrics))metrics[k]=0;const start=performance.now();let token=null,tasks=[],events=[],pages=0,examined=0;do{const p=await r.planningPage(q,token);assert.equal(p.status,'ok');tasks.push(...p.tasks.map(x=>x.id));events.push(...p.events.map(x=>x.id));examined+=p.examinedTasks+p.examinedEvents;pages++;token=p.next}while(token);return {tasks,events,pages,examined,ms:+(performance.now()-start).toFixed(2),metrics:{...metrics}}};
 const compact=({tasks,events,...rest})=>({...rest,matchedTasks:tasks.length,matchedEvents:events.length});
 for(const mode of ['day','month']){
  const q={mode,day:'2026-12-06',timeZone:'Asia/Tokyo',listId:null},before=await run(legacy,q),after=await run(repo,q);
  assert.deepEqual(after.tasks,before.tasks);assert.deepEqual(after.events,before.events);assert.equal(after.tasks.length,100);assert.equal(after.events.length,10);
  console.log('V3_PLANNING_BENCH '+JSON.stringify({count,events:10000,mode,index,before:compact(before),after:compact(after)}));
 }
 const q={mode:'month',day:'2026-12-06',timeZone:'Asia/Tokyo',listId:null},version=await repo.catalogVersion();
 const old=await legacy.boardWindow(q,version),updated=await repo.boardWindow(q,version);assert.ok(old.next);assert.equal(updated.next,null);assert.equal(updated.tasks.length,100);assert.equal(updated.events.length,10);
 console.log('V3_PLANNING_COMPLETE_WINDOW_OK');
}finally{store.destroy()}
