import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {seedDecision,id,source,scope,tasks,list,at} from './fixtures/conflict-decision.ts';
import {sqliteFixture} from './sqlite-fixture.mjs';
const request=(detail,n,choice)=>({eventId:id(n),operationId:detail.id,expectedView:detail.viewVersion,choice,basis:'合成决策验证',at});
test('R7-04 isolated local decisions preserve source evidence and atomically commit mirrors, index, audit',async()=>{
 const store=sqliteFixture();try{
  const {key,ids,records}=await seedDecision(store),physical='backup-restore-generation:'+key;
  const old=await store.transact(scope,'readonly',t=>t.scan('')),sourceEvidence=await store.transact(physical,'readonly',t=>t.scan('source:'));
  let opened=await createIsolatedRecovery(store).open(key);assert.equal((await opened.decisions.list()).items.length,6);
  const cases=[
   [{kind:'local'},'adopted-local','本机标题 1','本机备注 1','pending',3],
   [{kind:'merge',fields:{title:'local',notes:'remote',priority:'remote',lifecycle:'remote'}},'merged','本机标题 2','远端备注 2','pending',2],
   [{kind:'local'},'adopted-local','本机标题 3','本机备注 3','pending',3],
   [{kind:'local'},'adopted-local','原始任务 4','原始备注','deleted',1],
   [{kind:'remote'},'adopted-remote','远端标题 5','远端备注 5','pending',2],
   [{kind:'ignore'},'ignored','远端标题 5','远端备注 5','pending',2],
  ];
  const first=await opened.decisions.detail(ids[0]),snapshot=await store.transact(physical,'readonly',t=>t.scan(''));
  await assert.rejects(opened.decisions.resolve(request(first,40,{kind:'local'})),/identity already used/);
  await assert.rejects(opened.decisions.resolve(request(first,100,{kind:'merge',fields:{title:'local'}})),/invalid conflict field selection/);
  store.failNext();await assert.rejects(opened.decisions.resolve(request(first,100,{kind:'local'})),/injected local failure/);
  assert.deepEqual(await store.transact(physical,'readonly',t=>t.scan('')),snapshot);
  for(const [i,[choice,status,title,notes,lifecycle,priority]] of cases.entries()){
   const d=await opened.decisions.detail(ids[i]);assert.equal(d.status,'unresolved');assert.equal(d.supported,true);
   const audit=await opened.decisions.resolve(request(d,100+i,choice));
   assert.equal(audit.to,status);assert.equal(audit.eventId,id(100+i));assert.notEqual(audit.eventId,d.id);assert.equal(audit.actorDeviceId,opened.root.identity.deviceId);
   const row=await opened.find(d.target);assert.equal(row.title,title);assert.equal(row.notes,notes);assert.equal(row.status,lifecycle);assert.equal(row.priority,priority);assert.deepEqual(row,await opened.findConfirmed(d.target));
   assert.deepEqual(row,audit.after);assert.deepEqual(audit.before,d.current);assert.equal(audit.evidenceSha256,d.digest);
   assert.deepEqual(await opened.indexMaintenanceStatus(),Array(12).fill(true));
   const active=await opened.listActiveTasks(list.id);
   const stats=await opened.statisticsOverview('2026-12-06',Intl.DateTimeFormat().resolvedOptions().timeZone,audit.resultVersion);
   const listStats=await opened.statisticsOverview('2026-12-06',Intl.DateTimeFormat().resolvedOptions().timeZone,audit.resultVersion,undefined,list.id);
   assert.equal(stats.active,active.length);assert.equal(stats.pending,active.length);
   assert.equal(listStats.active,active.length);assert.equal(listStats.pending,active.length);
   const found=await opened.searchCommands(title,'task',[],audit.resultVersion);
   assert.equal(found.hits.some(h=>h.entityId===d.target&&h.name===title),lifecycle!=='deleted');
   assert.equal((await opened.listActiveTasks(list.id)).some(r=>r.id===d.target),lifecycle!=='deleted');
   assert.equal((await opened.listTrash()).some(r=>r.id===d.target),lifecycle==='deleted');
   assert.equal(await opened.nextPush(),null);assert.equal((await opened.syncState()).pendingCount,0);
   await assert.rejects(opened.decisions.resolve(request(d,120+i,choice)),/view-changed/);
   await assert.rejects(opened.decisions.resolve(request(await opened.decisions.detail(d.id),120+i,choice)),/already handled/);
  }
  assert.deepEqual(await store.transact(physical,'readonly',t=>t.scan('source:')),sourceEvidence);
  assert.deepEqual(await store.transact(scope,'readonly',t=>t.scan('')),old);
  const decisionRows=await store.transact(physical,'readonly',t=>t.scan('decision:'));assert.equal(decisionRows.length,12);
  store.close();store.reopen();opened=await createIsolatedRecovery(store).open(key);
  for(const [i,c] of cases.entries()){const d=await opened.decisions.detail(ids[i]);assert.equal(d.status,c[1]);assert.equal(d.audit.eventId,id(100+i));assert.deepEqual(await opened.find(d.target),await opened.findConfirmed(d.target))}
  assert.equal((await opened.find(tasks[5].id)).title,'尚未发送的意图');assert.equal((await store.transact(physical,'readonly',t=>t.scan('source:pending:'))).length,1);
  assert.equal((await store.transact(physical,'readonly',t=>t.scan('source:conflict:'))).length,6);
  assert.equal((await store.transact(physical,'readonly',t=>t.scan('runtime:outbox:'))).length,0);
  await assert.rejects(opened.sync(),/no transport/);
  console.log('R704_DECISIONS',JSON.stringify({records,decisions:6,rollback:true,staleRejected:6,duplicateRejected:6,indexes:12,searchAndAggregate:6,evidenceUnchanged:true,pendingPreserved:1,archivedQueue:6,replay:0,reopen:true}));
 }finally{store.destroy()}
});
test('R7-04 concurrent decision CAS and legacy protocol rejection before database',async()=>{
 const store=sqliteFixture();try{
  const {key,ids}=await seedDecision(store),a=await createIsolatedRecovery(store).open(key),b=await createIsolatedRecovery(store).open(key);
  const detail=await a.decisions.detail(ids[0]);
  const results=await Promise.allSettled([a.decisions.resolve(request(detail,110,{kind:'local'})),b.decisions.resolve(request(detail,111,{kind:'remote'}))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.match(results.find(r=>r.status==='rejected').reason.message,/view-changed/);
  const {createSyncHandler}=await import('../../server/v3/handler.ts');
  const handler=createSyncHandler(new Proxy({}, {get(){throw Error('legacy reached database')}}),async()=>id(1));
  for(const action of ['push','pull','bootstrap-page','connect-account','attachment-upload','epoch3-push']){
   const r=await handler(new Request('https://fixture.invalid/v3/sync/'+action,{method:'POST',headers:{authorization:'Bearer fixture'},body:'{}'}));assert.equal(r.status,426);
  }
  assert.equal(await a.nextPush(),null);console.log('R704_DECISION_RACE',JSON.stringify({committed:1,rejected:1,legacyRejected:6,databaseCalls:0}));
 }finally{store.destroy()}
});
