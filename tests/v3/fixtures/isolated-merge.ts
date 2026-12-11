import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {createIsolatedRecovery} from '../../../src/services/v3/backup-restore.ts';
import {createIsolatedOverwrite} from '../../../src/services/v3/isolated-overwrite.ts';
import {backupHeader,exportBackup} from '../../../src/services/v3/backup-codec.ts';
import {mergeEntityId} from '../../../src/services/v3/merge-mapping.ts';
import {canonical,uuid} from '../../../src/core/v3/contracts.ts';
import type {EntityRow,WorkspaceId} from '../../../src/core/v3/contracts.ts';
import {id,source,scope,owner,seedDecision,list,tasks,at} from './conflict-decision.ts';
const result=document.querySelector('#result')!;
const incoming=uuid(id(800),'workspace'),incomingDevice=id(801);
const rows:EntityRow[]=[{...list,workspaceId:incoming,name:'来源清单'}, {...tasks[0],workspaceId:incoming,title:'来源任务',notes:'合成备注'}].sort((a,b)=>a.id.localeCompare(b.id)) as EntityRow[];
const withStore=async<T>(fn:(s:Awaited<ReturnType<typeof openV3IndexedDB>>)=>Promise<T>)=>{const s=await openV3IndexedDB(owner);try{return await fn(s)}finally{s.close()}};
async function seed(){return withStore(async store=>{
 const seed=await seedDecision(store),r=createIsolatedRecovery(store),w=(await r.open(seed.key))!,d=await w.decisions.detail(seed.ids[0]);
 await w.decisions.resolve({eventId:id(100),operationId:d.id,expectedView:d.viewVersion,choice:{kind:'local'},basis:'浏览器合成数据',at});
 return {slot:await createIsolatedOverwrite(store).create(seed.key),key:seed.key};
})}
async function sourceFile(changed=false){
 const out:Uint8Array[]=[];
 await exportBackup(backupHeader({workspaceId:incoming,deviceId:incomingDevice,generation:'1'},crypto.randomUUID(),at,'full-local-v1'),async function*(s){
  if(s==='metadata')yield {key:'meta',kind:'metadata',payload:{format:5,cursor:'0',sequence:'0',viewVersion:'1',pendingCount:0}};
  if(s==='confirmed'||s==='visible')for(const row of rows)yield {key:(s==='confirmed'?'confirmed:':'view:')+row.id,kind:row.kind,payload:changed&&row.kind==='task'?{...row,title:'来源变更'}:row};
 },async b=>{out.push(b.slice())},async()=>{});
 return new Uint8Array(await new Blob(out.map(b=>b.slice())).arrayBuffer());
}
async function run(slot:string,mode:string){
 result.textContent='running';
 try{const r=await withStore(async store=>{
  const m=createIsolatedOverwrite(store),s=await m.open(slot);
  if(mode==='ignore'){
   let fingerprint='';for await(const report of s.workspace.mergeReports())if(report.status==='unresolved')fingerprint=report.fingerprint;
   await m.ignoreMergeConflict(slot,s.slot.version,fingerprint,id(900),'保留原数据',at);return {ignored:true};
  }
  const b=await sourceFile(mode==='conflict');
  async function* file(){yield b.subarray(0,Math.floor(b.length/2));if(mode==='close-tab'){result.textContent='paused-input';await new Promise<void>(()=>{})}yield b.subarray(Math.floor(b.length/2))}
  const next=await m.merge(slot,s.slot.version,file(),at,{checkpoint(p){if(p===mode)throw Error('simulated '+mode)}});
  return {duplicate:next.duplicate,report:next.report};
 });result.textContent=JSON.stringify(r)}catch(e){result.textContent='ERROR '+String(e)}
}
async function status(slot:string){
 return withStore(async store=>{
  const s=await createIsolatedOverwrite(store).open(slot),w=s.workspace;
  const original=[];for(const r of [list,...tasks]){const v=await w.find(r.id);if(canonical(v)!==canonical(await w.findConfirmed(r.id)))throw Error('mirror mismatch');original.push(v)}
  const imported=[];for(const r of rows){const k=mergeEntityId(source.workspaceId,incoming,r.id),v=await w.find(k);if(canonical(v??null)!==canonical(await w.findConfirmed(k)??null))throw Error('import mirror mismatch');if(v)imported.push(v)}
  const reports=[];for await(const r of w.mergeReports())reports.push(r);
  const audits=[];for await(const r of w.records('merge-resolution'))audits.push(r);
  return {active:s.slot.active,version:s.slot.version,pending:s.slot.pending,original,imported,reports,audits,source:await store.transact(scope,'readonly',t=>t.scan('')),indexes:await w.indexMaintenanceStatus(),queue:(await w.syncState()).pendingCount,nextPush:await w.nextPush()};
 });
}
(window as unknown as {fixture:unknown}).fixture={seed,run,status,heal:(slot:string)=>withStore(async s=>(await createIsolatedOverwrite(s).openManaged(slot)).recovery)};
