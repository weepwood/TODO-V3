// Synthetic SQLite only. Compare the indexed path to the original scan in
// the same database, preserving the exact matcher and pagination semantics.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'},list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const task=i=>({kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:i%10000===0?'稀有蓝图 '+i:'普通任务 '+i,notes:i%10000===0?'特殊中文备注':'每日工作记录',priority:0,status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null});
for(const count of [10000,100000]){
 const store=sqliteFixture(),metrics={get:0,taskGets:0,scan:0,put:0,remove:0};
 const reset=()=>{for(const k of Object.keys(metrics))metrics[k]=0};
 const instrument=legacy=>({transact:(s,mode,fn)=>store.transact(s,mode,t=>fn({...t,get(k){metrics.get++;if(k.startsWith('view:')&&k!=='view:'+list.id)metrics.taskGets++;return legacy&&k==='view-search-ready'?Promise.resolve(undefined):t.get(k)},scan(...a){metrics.scan++;return t.scan(...a)},put(...a){metrics.put++;return t.put(...a)},remove(...a){metrics.remove++;return t.remove(...a)}}))});
 try{
  const repo=createV3Repository(instrument(false),scope),legacy=createV3Repository(instrument(true),scope);
  const started=performance.now();await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...Array.from({length:count},(_,i)=>task(i+1))]});
  const bootstrapMs=performance.now()-started;
  const index=await store.transact(JSON.stringify([w,d,'1']),'readonly',async t=>{let after,rows=0,logicalBytes=0;for(;;){const page=await t.scan('view-search:',200,after);for(const [k,v] of page){rows++;logicalBytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}if(page.length<200)break;after=page.at(-1)[0]}return {rows,logicalBytes}});
  assert.equal(index.rows,count);
  const query=async(r,text)=>{reset();const start=performance.now();let token=null,ids=[],pages=0,examined=0;do{const p=await r.taskPage({kind:'search',text},50,token);assert.equal(p.status,'ok');ids.push(...p.rows.map(r=>r.id));examined+=p.examined;pages++;token=p.next}while(token);return {ids,pages,examined,ms:+(performance.now()-start).toFixed(2),metrics:{...metrics}}};
  for(const text of ['不存在zzzz','稀有蓝图','普通任务']){
   const before=await query(legacy,text),after=await query(repo,text);assert.deepEqual(after.ids,before.ids);assert.equal(after.examined,before.examined);
   const compact=({ids,...other})=>({...other,matched:ids.length});
   console.log('V3_SEARCH_BENCH '+JSON.stringify({count,text,bootstrapMs:+bootstrapMs.toFixed(2),index,before:compact(before),after:compact(after)}));
  }
 }finally{store.destroy()}
}
