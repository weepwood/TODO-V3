import test from 'node:test';
import assert from 'node:assert/strict';
import {sqliteFixture} from './sqlite-fixture.mjs';
import {richSource} from './fixtures/rich-backup.mjs';
import {seedDecision,at,scope} from './fixtures/conflict-decision.ts';
import {createCapacityRecovery} from '../../src/services/v3/capacity-recovery.ts';
import {createIsolatedRecovery} from '../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../src/services/v3/isolated-overwrite.ts';
import {capacityPlan,checkBackupCapacity,BackupCapacityError} from '../../src/services/v3/backup-capacity.ts';
import {exportLocalBackup} from '../../src/services/v3/backup-export.ts';
import {createBackupValidationStage} from '../../src/services/v3/backup-validation.ts';

// Enforce actual aggregate record bytes (key, scope, JSON, per-record
// overhead), including temporary records. Roll back the entire transaction
// on quota failure, rather than merely throwing at a selected checkpoint.
function limited(store){
 const sizes=new Map();let used=0,peak=0,writes=0,limit=Infinity,reported=Infinity,unknown=false;
 const bytes=(s,k,v)=>Buffer.byteLength(s)+Buffer.byteLength(k)+Buffer.byteLength(v)+64;
 const adapter={async transact(s,m,fn){
  const changes=new Map();let delta=0;
  const result=await store.transact(s,m,t=>fn({...t,async put(k,v){
   writes++;const key=JSON.stringify([s,k]),old=await t.get(k),before=old===undefined?0:bytes(s,k,old),after=bytes(s,k,v);
   delta+=after-before;if(used+delta>limit)throw new DOMException('actual capacity exhausted','QuotaExceededError');
   changes.set(key,after);await t.put(k,v);
  },async remove(k){writes++;const old=await t.get(k);if(old!==undefined){delta-=bytes(s,k,old);changes.set(JSON.stringify([s,k]),0)}await t.remove(k)}}));
  used+=delta;peak=Math.max(peak,used);for(const [k,v] of changes){if(v)sizes.set(k,v);else sizes.delete(k)}return result;
 }};
 return {adapter,estimate:async()=>unknown?{}:{usage:used,quota:Number.isFinite(reported)?used+reported:Number.MAX_SAFE_INTEGER},get used(){return used},get writes(){return writes},get peak(){return peak},reset(){peak=used},set limit(v){limit=v},set reported(v){reported=v},set unknown(v){unknown=v}};
}
const fileOf=b=>new Blob([b]);
const operationLabel=(op,v)=>op+': '+JSON.stringify(v);
async function runCase(operation,allowed,realLimit){
 const store=sqliteFixture(),q=limited(store),s=q.adapter;
 try{
  const {file}=await richSource(s),seed=await seedDecision(s),recovery=createIsolatedRecovery(s),slots=createIsolatedOverwrite(s),slot=await slots.create(seed.key),before=await slots.open(slot);
  const sourceBefore=await s.transact(scope,'readonly',t=>t.scan(''));
  const rootBefore=await s.transact('backup-restore-generation:'+seed.key,'readonly',t=>t.scan(''));
  const base=q.used; q.reset();let output=0;
  const cap=createCapacityRecovery(s,q.estimate);
  const action=()=>operation==='restore'?cap.restore(fileOf(file)):operation==='overwrite'?cap.overwrite(slot,before.slot.version,fileOf(file),at):operation==='merge'?cap.merge(slot,before.slot.version,fileOf(file),at):cap.backup(seed.key,crypto.randomUUID(),at,async b=>{output+=b.length});
  const writes=q.writes;
  if(!allowed){
   q.reported=realLimit;q.limit=base+realLimit;
   let rejection;await assert.rejects(action(),e=>{rejection=e;return e instanceof BackupCapacityError});
   assert.equal(q.writes,writes);assert.equal(output,0);assert.equal(q.used,base);
   assert.deepEqual((await slots.open(slot)).slot,before.slot);
   return {estimate:rejection.plan.requiredBytes,available:rejection.availableBytes,zeroWrites:true};
  }
  q.limit=Number.isFinite(realLimit)?base+realLimit:Infinity;q.reported=realLimit;
  const result=await action();
  if(operation==='restore'){const w=await recovery.open(result.root.id);assert.ok(w);assert.deepEqual(await w.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await w.nextPush(),null)}
  if(operation==='merge'||operation==='overwrite'){assert.deepEqual(await result.workspace.indexMaintenanceStatus(),Array(12).fill(true));assert.equal(await result.workspace.nextPush(),null)}
  assert.deepEqual(await s.transact(scope,'readonly',t=>t.scan('')),sourceBefore);
  if(operation==='restore'||operation==='backup')assert.deepEqual(await s.transact('backup-restore-generation:'+seed.key,'readonly',t=>t.scan('')),rootBefore);
  return {estimate:result.capacity.plan.requiredBytes,peak:q.peak-base+output,output,fileBytes:file.length};
 }finally{store.destroy()}
}
test('R706 sized backup restore overwrite merge: admitted at estimated budget, rejected before writes below measured demand',async()=>{
 for(const op of ['backup','restore','overwrite','merge']){
  const measured=await runCase(op,true,Infinity);
  const accepted=await runCase(op,true,measured.estimate);
  assert.ok(accepted.estimate/accepted.peak>=1.5 && accepted.estimate/accepted.peak<=3,operationLabel(op,accepted));
  const rejected=await runCase(op,false,Math.floor(measured.peak/2));
  assert.ok(rejected.available<measured.peak);
  console.log('R706_CAPACITY',op,JSON.stringify({...accepted,rejected,overestimate:accepted.estimate-accepted.peak,ratio:accepted.estimate/accepted.peak}));
 }
});
test('R706 unavailable or misleading estimates retain actual quota failure and intact roots',async()=>{
 for(const op of ['backup','restore','overwrite','merge']){
  const store=sqliteFixture(),q=limited(store),s=q.adapter;
  try{
   const {file}=await richSource(s),seed=await seedDecision(s),r=createIsolatedRecovery(s),m=createIsolatedOverwrite(s),slot=await m.create(seed.key),old=await m.open(slot);
   const original=await s.transact(scope,'readonly',t=>t.scan(''));
   const originalRoot=await s.transact('backup-restore-generation:'+seed.key,'readonly',t=>t.scan(''));
   q.reported=100000000;q.unknown=op==='restore';q.limit=q.used+16000;
   const cap=createCapacityRecovery(s,q.estimate);
   await assert.rejects(op==='restore'?cap.restore(fileOf(file)):op==='overwrite'?cap.overwrite(slot,old.slot.version,fileOf(file),at):op==='merge'?cap.merge(slot,old.slot.version,fileOf(file),at):cap.backup(seed.key,crypto.randomUUID(),at,async()=>{}),e=>e.name==='QuotaExceededError');
   assert.equal((await m.open(slot)).slot.active,seed.key);
   q.limit=Infinity;await m.recoverInterrupted(slot);
   assert.deepEqual(await s.transact('backup-restore-generation:'+seed.key,'readonly',t=>t.scan('')),originalRoot);
   assert.deepEqual(await s.transact(scope,'readonly',t=>t.scan('')),original);
   assert.equal(await (await m.open(slot)).workspace.nextPush(),null);
   console.log('R706_QUOTA_FALLBACK',op,JSON.stringify({unknown:op==='restore',actualFailure:true,sourceUnchanged:true,activeUnchanged:true}));
  }finally{store.destroy()}
 }
});
test('R706 invalid estimate is unknown rather than fabricated capacity',async()=>{
 for(const estimate of [async()=>({}),async()=>({usage:NaN,quota:1}),async()=>{throw Error('unavailable')}])assert.equal((await checkBackupCapacity(capacityPlan('restore',100),estimate)).confidence,'unknown');
});

test('R706 large restore calibration retains margin over measured SQLite physical peak',()=>{
 const plan=capacityPlan('restore',13956467);
 const peak=88310464-57496;
 assert.ok(plan.requiredBytes/peak>=1.5&&plan.requiredBytes/peak<=3);
 console.log('R706_CAPACITY_SCALE_REFERENCE',JSON.stringify({estimate:plan.requiredBytes,physicalPeak:peak,ratio:plan.requiredBytes/peak}));
});
