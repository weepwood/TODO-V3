// Synthetic SQLite comparison of status-partitioned compact facts vs full scan.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from '../tests/v3/sqlite-fixture.mjs';
import {createV3Repository} from '../src/services/v3/repository.ts';
const w='10000000-0000-4000-8000-000000000001',d='20000000-0000-4000-8000-000000000001',id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const scope={workspaceId:w,deviceId:d,generation:'1'},list={kind:'list',id:id(0),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const count=100000,store=sqliteFixture(),metrics={get:0,taskGets:0,scan:0};
const instrument=legacy=>({transact:(s,mode,fn)=>store.transact(s,mode,t=>fn({...t,get(k){metrics.get++;if(k.startsWith('view:')&&k!=='view:'+list.id)metrics.taskGets++;return legacy&&k==='view-browse-ready'?Promise.resolve(undefined):t.get(k)},scan(...a){metrics.scan++;return t.scan(...a)}}))});
try{
 const repo=createV3Repository(instrument(false),scope),legacy=createV3Repository(instrument(true),scope);
 const rows=Array.from({length:count},(_,n)=>{const i=n+1,completed=i%10!==0;return {kind:'task',id:id(i),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:i%100===0?{kind:'date',date:'2026-12-05'}:i%20===0?{kind:'date',date:'2026-12-09'}:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'任务 '+i,notes:'每日工作记录',priority:i%100===0?3:0,status:completed?'completed':'pending',createdAt:at,updatedAt:at,completedAt:completed?at:null,deletedAt:null}});
 await repo.bootstrap({workspaceId:w,cursor:'0',rows:[list,...rows]});
 const index=await store.transact(JSON.stringify([w,d,'1']),'readonly',async t=>{let after,rows=0,logicalBytes=0;for(;;){const p=await t.scan('view-browse:',200,after);for(const [k,v] of p){rows++;logicalBytes+=Buffer.byteLength(k)+Buffer.byteLength(v)}if(p.length<200)break;after=p.at(-1)[0]}return {rows,logicalBytes}});
 assert.equal(index.rows,count);
 const base={kind:'browse',view:'all',day:'2026-12-06',timeZone:'Asia/Tokyo',text:'',priority:null,listId:null,tagId:null};
 const query=async(r,q)=>{for(const k of Object.keys(metrics))metrics[k]=0;const start=performance.now();let token=null,ids=[],pages=0,examined=0;do{const p=await r.taskPage(q,50,token);assert.equal(p.status,'ok');ids.push(...p.rows.map(r=>r.id));examined+=p.examined;pages++;token=p.next}while(token);return {ids,pages,examined,ms:+(performance.now()-start).toFixed(2),metrics:{...metrics}}};
 for(const q of [base,{...base,view:'today',priority:3},{...base,view:'completed'}]){
  const before=await query(legacy,q),after=await query(repo,q);assert.deepEqual(after.ids,before.ids);const compact=({ids,...rest})=>({...rest,matched:ids.length});
  console.log('V3_BROWSE_BENCH '+JSON.stringify({count,query:q.view,priority:q.priority,index,before:compact(before),after:compact(after)}));
 }
}finally{store.destroy()}
