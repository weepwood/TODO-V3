import test from 'node:test';
import assert from 'node:assert/strict';
import {seedComplex,scope,id,ids,at,data,lists} from './fixtures/complex-conflict.ts';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {canonical} from '../../src/core/v3/contracts.ts';
const request=(d,n,choice={kind:'retain-baseline'})=>({eventId:id(n),operationId:d.id,expectedView:d.viewVersion,choice,basis:'人工确认保留隔离基线；不重放历史意图',at});
const expected=[['multi-entity'],['hard-tombstone'],['cross-list-move'],['hard-tombstone','attachment-reference'],['hard-tombstone','attachment-reference']];
const withStore=async fn=>{const store=sqliteFixture();try{await fn(store,await seedComplex(store))}finally{store.destroy()}};
test('complex conflict classification, full evidence, explicit manual retain-baseline, no resurrection/move/rebind and restart',()=>withStore(async(store,{key,records})=>{
 const recovery=createIsolatedRecovery(store);let p=await recovery.open(key);const physical='backup-restore-generation:'+key;
 const original=await store.transact(scope,'readonly',t=>t.scan('')),evidence=await store.transact(physical,'readonly',t=>t.scan('source:')),runtime=async()=> (await store.transact(physical,'readonly',t=>t.scan('runtime:'))).filter(([k])=>k!=='runtime:meta').map(([k,v])=>{
  if(k==='runtime:view-derived-version')return [k,'version-fence'];
  if(['runtime:view-aggregate-state','runtime:view-list-aggregate-state','runtime:view-p2-aggregate-state','runtime:view-p3-aggregate-state','runtime:view-p4-aggregate-state'].includes(k)){const row=JSON.parse(v);delete row.version;return [k,canonical(row)]}
  return [k,v];
 });
 const before=await runtime();assert.equal((await p.decisions.list()).items.length,5);
 for(const [i,operation] of ids.entries()){
  const d=await p.decisions.detail(operation);
  assert.equal(d.status,'unresolved');assert.equal(d.supported,false);assert.deepEqual(d.review.categories,expected[i]);
  assert.equal(d.review.rows.length,i===0?2:1);
  if(i===1)assert.equal(d.review.rows[0].current.kind,'task-tombstone');
  if(i===2){assert.equal(d.review.rows[0].local.listId,lists[1].id);assert.equal(d.review.rows[0].current.listId,lists[2].id)}
  if(i===3){assert.equal(d.review.rows[0].local.taskId,id(25));assert.equal(d.review.rows[0].current,null);assert.equal(d.review.context.find(r=>r.id===id(25)).current.kind,'task-tombstone')}
  if(i===4)assert.equal(d.review.rows[0].current.kind,'attachment-tombstone');
  const merge={kind:'merge',fields:{title:'local',notes:'remote',priority:'remote',lifecycle:'remote'}};
  for(const choice of [{kind:'local'},{kind:'remote'},{kind:'ignore'},merge])await assert.rejects(p.decisions.resolve(request(d,100+i,choice)),/unsupported conflict shape/);
  await assert.rejects(p.decisions.resolve({...request(d,100+i),basis:''}),/invalid local decision/);
  const pre=await store.transact(physical,'readonly',t=>t.scan(''));store.failNext();await assert.rejects(p.decisions.resolve(request(d,100+i)),/injected local failure/);assert.deepEqual(await store.transact(physical,'readonly',t=>t.scan('')),pre);
  const a=await p.decisions.resolve(request(d,100+i));assert.equal(a.version,2);assert.equal(a.to,'ignored');assert.deepEqual(a.categories,expected[i]);assert.equal(a.comparisonSha256,d.review.comparisonSha256);assert.equal(a.evidenceSha256,d.digest);
  assert.deepEqual(await runtime(),before);assert.deepEqual(await p.indexMaintenanceStatus(),Array(12).fill(true));
  await assert.rejects(p.decisions.resolve(request(d,120+i)),/view-changed/);await assert.rejects(p.decisions.resolve(request(await p.decisions.detail(operation),120+i)),/already handled/);
 }
 assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),original);assert.deepEqual(await store.transact(physical,'readonly',t=>t.scan('source:')),evidence);assert.deepEqual(await p.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await p.nextPush(),null);
 assert.equal((await p.find(id(22))).kind,'task-tombstone');assert.equal((await p.find(id(23))).listId,lists[2].id);assert.equal(await p.find(id(31)),undefined);assert.equal((await p.find(id(30))).kind,'attachment-tombstone');
 for(const n of [30,31]){const chunks=[];for await(const b of p.attachment(id(n)))chunks.push(b);assert.deepEqual(Buffer.concat(chunks.map(x=>Buffer.from(x))),Buffer.from(data))}
 store.close();store.reopen();p=await recovery.open(key);for(const operation of ids){const d=await p.decisions.detail(operation);assert.equal(d.status,'ignored');assert.equal(d.audit.version,2)}
 console.log('COMPLEX_REVIEW',JSON.stringify({records,decisions:5,shapes:4,rollback:5,replay:0,indexes:12,evidenceUnchanged:true,sourceUnchanged:true}));
}));
test('complex review CAS and backup audit replay, rehashed comparison tampering rejected',()=>withStore(async(store,{key})=>{
 const r=createIsolatedRecovery(store),p=await r.open(key),other=await r.open(key),d=await p.decisions.detail(ids[0]);
 const results=await Promise.allSettled([p.decisions.resolve(request(d,100)),other.decisions.resolve(request(d,101))]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.match(results.find(x=>x.status==='rejected').reason.message,/view-changed/);
 for(const [i,op] of ids.slice(1).entries())await p.decisions.resolve(request(await p.decisions.detail(op),110+i));
 const token=id(200),out=[];await r.pin(key,token);
 try{await r.exportIsolated(key,token,id(201),at,async b=>out.push(b.slice()))}finally{await r.release(key,token)}
 const restored=await r.reserve();await r.restore(restored,(async function*(){yield* out})());
 const copy=await r.open(restored);for(const op of ids){assert.deepEqual((await copy.decisions.detail(op)).audit,(await p.decisions.detail(op)).audit)}
 assert.equal(await copy.nextPush(),null);assert.deepEqual(await copy.indexMaintenanceStatus(),Array(12).fill(true));
 // Re-encode a syntactically valid archive with fresh checksums but false
 // comparison evidence; semantic validation must reject it.
 const {exportBackup}=await import('../../src/services/v3/backup-codec.ts');
 const tampered=[];await exportBackup(copy.root.source,async function*(section){for await(const row of copy.records(section))yield section==='isolated-decision'?{...row,payload:{...row.payload,comparisonSha256:'0'.repeat(64)}}:row},async b=>tampered.push(b.slice()),async()=>{});
 const candidate=await r.reserve();await assert.rejects(r.restore(candidate,(async function*(){yield* tampered})()),/complex review evidence mismatch/);
 assert.equal(await r.open(candidate),null);await r.cleanup(candidate);assert.equal((await r.listPending()).attempts.length,0);
 console.log('COMPLEX_REVIEW_ROUNDTRIP',JSON.stringify({concurrentWinners:1,stale:1,decisions:5,tamperedRejected:true}));
}));
