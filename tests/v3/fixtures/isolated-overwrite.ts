import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../../src/services/v3/isolated-overwrite.ts';
import {id,owner,scope,seedDecision,tasks,list,at} from './conflict-decision.ts';
import {canonical,uuid} from '../../../src/core/v3/contracts.ts';
import type {RecordStore} from '../../../src/services/v3/record-store.ts';
const result=document.querySelector('#result')!;
const withStore=async<T>(fn:(s:Awaited<ReturnType<typeof openV3IndexedDB>>)=>Promise<T>)=>{const s=await openV3IndexedDB(owner);try{return await fn(s)}finally{s.close()}};
async function seed(){
 return withStore(async store=>{
  const {key,ids}=await seedDecision(store),r=createIsolatedRecovery(store),token=crypto.randomUUID(),frames:Uint8Array[]=[];
  await r.pin(key,token);try{await r.exportIsolated(key,token,crypto.randomUUID(),at,async b=>{frames.push(b.slice())})}finally{await r.release(key,token)}
  const old=(await r.open(key))!,d=await old.decisions.detail(ids[0]);
  await old.decisions.resolve({eventId:id(100),operationId:d.id,expectedView:d.viewVersion,choice:{kind:'local'},basis:'browser synthetic',at});
  const slot=await createIsolatedOverwrite(store).create(key);
  const body=new Blob(frames.map(b=>b.slice())),bytes=new Uint8Array(await body.arrayBuffer());
  // Fixture only; production coordinator spools to a separate durable scope.
  await store.transact('r705-browser-fixture','readwrite',t=>t.put('input',canonical(Array.from(bytes))));
  return {slot,key};
 });
}
async function run(slot:string,mode:string){
 result.textContent='running';
 try{await withStore(async store=>{
  const m=createIsolatedOverwrite(store),s=await m.open(slot);
  if(mode==='rollback-after'){await m.rollback(slot,s.slot.version,s.slot.protections[0].generation,at,{checkpoint(p){if(p==='rollback-after')throw Error('simulated rollback crash')}});return}
  const raw=await store.transact('r705-browser-fixture','readonly',t=>t.get('input')),b=Uint8Array.from(JSON.parse(raw!));
  async function* incoming(){yield b.subarray(0,Math.floor(b.length/2));if(mode==='close-tab'){result.textContent='paused-candidate';await new Promise<void>(()=>{})}yield b.subarray(Math.floor(b.length/2))}
  await m.overwrite(slot,s.slot.version,incoming(),at,{checkpoint(p){if(p===mode)throw Error('simulated '+mode)}});
 });result.textContent='done'}catch(e){result.textContent='ERROR '+String(e)}
}
async function status(slot:string){
 return withStore(async store=>{
  const s=await createIsolatedOverwrite(store).open(slot),w=s.workspace,d=await w.decisions.detail(uuid(id(40),'operation'));
  const entities=[];for(const row of [list,...tasks]){const v=await w.find(row.id),c=await w.findConfirmed(row.id);if(canonical(v)!==canonical(c))throw Error('mirror mismatch');entities.push(v?.id)}
  return {active:s.slot.active,protections:s.slot.protections.length,pending:s.slot.pending,title:(await w.find(tasks[0].id) as {title:string}).title,status:d.status,audit:d.audit,entities:entities.length,indexes:await w.indexMaintenanceStatus(),queue:(await w.syncState()).pendingCount,nextPush:await w.nextPush(),source:await store.transact(scope,'readonly',t=>t.scan(''))};
 });
}
async function deleteSnapshot(slot:string,interrupt:boolean){
 result.textContent='running';
 try{await withStore(async store=>{
  const m=createIsolatedOverwrite(store),listing=await m.listProtections(slot),p=listing.protections[0];
  if(!p)throw Error('no protection');
  const stale=(await createIsolatedRecovery(store).open(p.generation))!;
  const wrapped:RecordStore={async transact(scope,mode,fn){
   let removed=false;
   const value=await store.transact(scope,mode,t=>fn({...t,async remove(k){await t.remove(k);if(scope==='backup-restore-generation:'+p.generation)removed=true}}));
   if(interrupt&&removed){result.textContent='paused-delete';await new Promise<void>(()=>{})}
   return value;
  }};
  await createIsolatedOverwrite(wrapped).deleteProtection(slot,listing.version,p.generation,p.sha256);
  let rejected=false;try{await stale.find(tasks[0].id)}catch{rejected=true}
  if(!rejected)throw Error('stale handle not fenced');
 });result.textContent='done'}catch(e){result.textContent='ERROR '+String(e)}
}
async function protectionState(slot:string,generation?:string){
 return withStore(async store=>{
  const m=createIsolatedOverwrite(store),listing=await m.listProtections(slot);
  return {listing,remaining:generation?await store.transact('backup-restore-generation:'+generation,'readonly',t=>t.scan('')):null};
 });
}
(window as unknown as {fixture:unknown}).fixture={seed,run,status,deleteSnapshot,protectionState,heal:(slot:string)=>withStore(async s=>(await createIsolatedOverwrite(s).openManaged(slot)).recovery)};
