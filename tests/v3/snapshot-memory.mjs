// Manual synthetic validation benchmark; no production database or browser.
// node --expose-gc --import=tsx tests/v3/snapshot-memory.mjs whole-map
// node --expose-gc --import=tsx tests/v3/snapshot-memory.mjs streamed
import {performance} from 'node:perf_hooks';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {relationshipError} from '../../src/core/v3/task-domain.ts';
import {validateStagedImage} from '../../src/services/v3/snapshot-validation.ts';
import {jsonBytes} from '../../src/core/v3/sync-budget.ts';
import {validateRow} from '../../src/core/v3/contracts.ts';
if(!global.gc)throw Error('requires --expose-gc');
const mode=process.argv[2];if(!['whole-map','streamed'].includes(mode))throw Error('choose whole-map or streamed');
const w='10000000-0000-4000-8000-000000000001',id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0'),at='2026-12-05T00:00:00.000Z';
const list={kind:'list',id:id(1),workspaceId:w,revision:'1',name:'Inbox',folderId:null};
const count=300;
const task=n=>({kind:'task',id:id(n),workspaceId:w,listId:list.id,revision:'1',sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'Fixture',notes:String(n).padStart(6,'0')+'汉'.repeat(99994),priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});
const store=sqliteFixture();let bytes=0;
try{
 await store.transact('benchmark','readwrite',async t=>{
  for(let i=1;i<=count+1;i++){
   const row=i===1?list:task(i);validateRow(row,w);bytes+=jsonBytes(row)+2;const raw=JSON.stringify(row);await t.put('confirmed:'+row.id,raw);await t.put('view:'+row.id,raw);
  }
  await t.put('wallet:balance','0');
 });
 const p={workspaceId:w,snapshotId:id(1000),cursor:'0',total:count+1,count:count+1,bytes,afterId:id(count+1),complete:true};
 const measure=async(mode)=>{
  global.gc();const baseline=process.memoryUsage().heapUsed;let peak=baseline,scans=0,gets=0,maxPage=0;
  const sample=()=>{global.gc();peak=Math.max(peak,process.memoryUsage().heapUsed)};
  const started=performance.now();
  await store.transact('benchmark','readonly',async t=>{
   const adapter={...t,async scan(...args){const rows=await t.scan(...args);scans++;maxPage=Math.max(maxPage,rows.length);sample();return rows},async get(k){gets++;return t.get(k)}};
   if(mode==='streamed')await validateStagedImage(adapter,p);
   else{
    const rows=new Map();let after;
    for(;;){const batch=await adapter.scan('confirmed:',100,after);for(const [,raw] of batch){const r=JSON.parse(raw);validateRow(r,w);rows.set(r.id,r)}sample();if(batch.length<100)break;after=batch.at(-1)[0]}
    const seen=new Set();for(const r of rows.values()){const e=relationshipError(r,k=>rows.get(k),seen);if(e)throw Error(e)}
    sample();
   }
  });
  return {mode,scans,gets,maxPage,baselineHeapMiB:+(baseline/1048576).toFixed(2),sampledRetainedHeapMiB:+((peak-baseline)/1048576).toFixed(2),elapsedMs:+(performance.now()-started).toFixed(2)};
 };
 console.log(JSON.stringify({entities:p.count,logicalJsonBytes:bytes,result:await measure(mode)}));
}finally{store.destroy()}
