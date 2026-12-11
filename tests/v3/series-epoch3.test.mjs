import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonical,validateCommand,validateOperation} from '../../src/core/v3/contracts.ts';
import {readSyncEpochRoute} from '../../src/core/v3/sync-epoch.ts';
import {isolatedSeriesEpoch3} from '../../src/services/v3/isolated-series-epoch3.ts';
import {createV3Repository} from '../../src/services/v3/repository.ts';
import {applySeriesRequest,migrateSeriesImage,validateSeriesImage,SERIES_LIMIT} from '../../src/core/v3/series-epoch3.ts';
import {effectiveRecurrenceDay} from '../../src/core/v3/recurrence.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {id,w,d,d2,scope,devices,seed,rule,bind,req,edit,at} from './fixtures/series-epoch3.ts';
const withStore=async fn=>{const store=sqliteFixture();try{const host=isolatedSeriesEpoch3(store,scope,'synthetic-isolated');await host.initialize(seed(),devices);await fn(host,store)}finally{store.destroy()}};
const row=(image,n)=>image.rows.find(r=>r.id===id(n));
const createRule=(n=15)=>{const {kind,workspaceId,revision,archived,...fields}=rule(n);return {type:'series.create',...fields}};
test('epoch3 original task binding preserves identity, organization, all related rows and old history; series revision snapshot is immutable',()=>withStore(async(host,store)=>{
 const before=await host.snapshot(),q=req(1,0,bind());
 assert.equal((await host.history(id(26))).status,'unknown');
 assert.deepEqual(await host.preview(q),{operationId:q.operationId,version:'1',changed:[id(21)]});assert.deepEqual(await host.snapshot(),before);
 const receipt=await host.apply(q),after=await host.snapshot(),task=row(after,21);
 assert.deepEqual(task,{...row(before,21),revision:'2',occurrence:{seriesId:id(10),day:'2026-12-11',ruleRevision:'1',mode:'fixed',previousId:null,completedOn:null}});
 assert.deepEqual(after.rows.filter(r=>r.id!==id(21)),before.rows.filter(r=>r.id!==id(21)));
 assert.deepEqual(await host.apply(q),receipt);assert.deepEqual(await host.snapshot(),after);
 await assert.rejects(host.apply({...q,command:{...q.command,day:'2026-12-12'}}),/operation identity already used/);
 await host.apply(req(2,1,edit(rule(),'new rule')));
 assert.deepEqual(await host.history(id(21)),{status:'known',rule:rule()});
 const edited=await host.snapshot();assert.equal(row(edited,10).title,'new rule');assert.equal(edited.snapshots.filter(r=>r.id===id(10)).length,2);
 await host.apply(req(3,2,{type:'series.materialize',id:id(40),seriesId:id(10),seriesRevision:'2',day:'2026-12-12'}));
 assert.equal((await host.history(id(40))).rule.title,'new rule');assert.deepEqual(await host.history(id(21)),{status:'known',rule:rule()});
 store.close();store.reopen();assert.deepEqual(await host.history(id(21)),{status:'known',rule:rule()});assert.equal((await host.history(id(26))).status,'unknown');
}));
test('epoch3 negative binding and creation cases are zero-write, including duplicate business key and generation fences',()=>withStore(async(host)=>{
 const before=await host.snapshot();
 for(const [c,error] of [[bind(22),/pending-task-required/],[bind(24),/series-list-mismatch/],[bind(21,10,'2026-12-09'),/invalid-occurrence-date/],[{...bind(),baseRevision:'2'},/revision-conflict/],[{...bind(),seriesRevision:'2'},/series-revision-conflict/],[bind(21,99),/series-not-active/],[{type:'series.createAndBind',id:id(24),baseRevision:'1',rule:createRule(),day:'2026-12-11'},/series-list-mismatch/]]){
  await assert.rejects(host.apply(req(1,0,c)),error);assert.deepEqual(await host.snapshot(),before);
 }
 await assert.rejects(host.apply({...req(1,0,bind()),generation:'2'}),/scope-or-generation-mismatch/);
 await host.apply(req(1,0,bind()));
 const after=await host.snapshot();
 await assert.rejects(host.apply(req(2,1,bind(23))),/occurrence-exists/);
 await assert.rejects(host.apply(req(2,1,{...bind(),baseRevision:'2'})),/already-bound/);
 await assert.rejects(host.apply(req(2,1,{type:'series.materialize',id:id(42),seriesId:id(10),seriesRevision:'1',day:'2026-12-11'})),/occurrence-exists/);
 assert.deepEqual(await host.snapshot(),after);
}));
test('epoch3 atomic create-and-bind, injected rollback, and two device stale proposal / duplicate-key rejection',()=>withStore(async(host,store)=>{
 const before=await host.snapshot(),c={type:'series.createAndBind',id:id(21),baseRevision:'1',rule:createRule(),day:'2026-12-11'};
 store.failNext();await assert.rejects(host.apply(req(1,0,c)),/injected local failure/);assert.deepEqual(await host.snapshot(),before);
 const p=req(1,0,c),q=req(2,0,{...c,id:id(23)},d2);
 await host.preview(p);await host.preview(q);
 const results=await Promise.allSettled([host.apply(p),host.apply(q)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.match(results.find(r=>r.status==='rejected').reason.message,/view-changed/);
 const after=await host.snapshot();assert.equal(after.version,'1');assert.equal(row(after,15).kind,'series');assert.equal(after.snapshots.filter(r=>r.id===id(15)).length,1);assert.equal(after.rows.filter(r=>r.kind==='task'&&r.occurrence?.seriesId===id(15)).length,1);
 const other=after.rows.find(r=>[id(21),id(23)].includes(r.id)&&!r.occurrence);
 await assert.rejects(host.apply(req(3,1,{...bind(),id:other.id,seriesId:id(15)},d2)),/occurrence-exists/);assert.deepEqual(await host.snapshot(),after);
}));
test('epoch3 completion binding only permits first instance and retains distinct generation rule versions across advance',()=>withStore(async(host)=>{
 await host.apply(req(1,0,bind(21,11,'2026-12-10')));
 await assert.rejects(host.apply(req(2,1,bind(23,11,'2026-12-10'))),/occurrence-exists/);
 await host.apply(req(2,1,edit({...rule(11),frequency:'completion'},'Next title')));
 await host.apply(req(3,2,{type:'series.advance',id:id(21),baseRevision:'2',seriesRevision:'2',completedOn:'2026-12-11',nextId:id(45)}));
 const after=await host.snapshot();assert.equal(row(after,21).status,'completed');assert.equal(row(after,45).occurrence.previousId,id(21));assert.equal(row(after,45).occurrence.day,'2026-12-12');
 assert.equal((await host.history(id(21))).rule.title,'Series');assert.equal((await host.history(id(45))).rule.title,'Next title');
 assert.equal(effectiveRecurrenceDay(new Date('2026-11-01T06:30:00Z'),{timeZone:'America/New_York',reset:'04:00'}),'2026-10-31');
}));
test('epoch3 archive exact roundtrip, malformed and rehashed missing snapshot rejection, old store/wire fail closed',()=>withStore(async(host,store)=>{
 const q=req(1,0,bind());await host.apply(q);
 await assert.rejects(createV3Repository(store,scope).openLocalFormat(),/unsupported V3 local format/);
 assert.throws(()=>validateOperation(q),/unsupported operation/);assert.throws(()=>validateCommand(q.command),/unsupported command/);assert.equal(readSyncEpochRoute('/epoch3-push'),null);
 const before=await host.snapshot();await assert.rejects(host.apply({...q,protocolVersion:1,syncEpoch:2}),/client-upgrade-required/);assert.deepEqual(await host.snapshot(),before);
 const text=await host.export(),target=sqliteFixture();try{
  const restore=isolatedSeriesEpoch3(target,scope,'synthetic-isolated');
  const a=JSON.parse(text);a.image.snapshots=a.image.snapshots.filter(r=>r.id!==id(10));await assert.rejects(restore.restore(canonical(a)),/hash mismatch/);
  const {sha256,...payload}=a;const hash=createHash('sha256').update(canonical(payload)).digest('hex');await assert.rejects(restore.restore(canonical({...payload,sha256:hash})),/snapshot missing|missing rule history/);
  await restore.restore(text);assert.deepEqual(await restore.snapshot(),before);assert.equal(await restore.export(),text);assert.deepEqual(await restore.apply(q),before.receipts[0].receipt);
  await assert.rejects(restore.restore(text),/not empty/);
 }finally{target.destroy()}
}));
test('epoch3 budgets and preexisting format refuse rather than truncate or migrate live stores',async()=>{
 const store=sqliteFixture();try{
  const old=createV3Repository(store,scope);const rows=seed();await old.bootstrap({workspaceId:w,cursor:'0',rows});
  const host=isolatedSeriesEpoch3(store,scope,'synthetic-isolated');
  await assert.rejects(host.initialize(rows,devices),/not empty/);await assert.rejects(host.snapshot(),/unsupported isolated series format/);assert.deepEqual(await old.find(id(21)),rows.find(r=>r.id===id(21)));
  assert.throws(()=>migrateSeriesImage(w,devices,Array.from({length:SERIES_LIMIT+1},()=>rows[0])),/count-budget/);
  const large=migrateSeriesImage(w,devices,rows);large.receipts=Array.from({length:SERIES_LIMIT},()=>({request:{...req(1,0,bind()),command:{...createRule(),notes:'x'.repeat(10000)}},receipt:{}}));assert.throws(()=>validateSeriesImage(large,w),/byte-budget/);
 }finally{store.destroy()}
});
