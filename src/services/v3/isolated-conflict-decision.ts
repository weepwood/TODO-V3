import {canonical,counter,exact,instant,nextCounter,uuid,validText,validateOperation,validateRow,validateCommand} from '../../core/v3/contracts.ts';
import type {Command,Cursor,DeviceId,EntityId,OperationId,TaskRow,WorkspaceId,EntityRow} from '../../core/v3/contracts.ts';
import {complexReview,validateComplexReviewAudit} from '../../core/v3/complex-conflict-review.ts';
import type {ComplexReviewAudit} from '../../core/v3/complex-conflict-review.ts';
import {decide} from '../../core/v3/task-domain.ts';
import {validateConflictAudit,validateConflictResolution,matchConflictAudit} from '../../core/v3/conflict-resolution.ts';
import type {ConflictAudit,ConflictResolution} from '../../core/v3/conflict-resolution.ts';
import {conflictEvidenceDigest} from './conflict-resolution.ts';
import {guardDerivedWrite} from './index-lifecycle.ts';
import {writeView,updateBusiness,wallet} from './view-projection.ts';
import {get,put} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';

// Only the isolated recovery coordinator supplies this physical transaction.
// No sync Operation is created: the audit ID identifies a local-only command.
type Identity={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
type Meta={format:5;cursor:Cursor;sequence:Cursor;viewVersion:Cursor;pendingCount:number};
type Evidence={operation:unknown;predicted:{id:EntityId;kind:string;revision:string}[]};
const fields=['title','notes','priority','lifecycle'] as const;
type Field=typeof fields[number];
type Side='local'|'remote';
type Choice={kind:'local'|'remote'|'ignore'}|{kind:'merge';fields:Record<Field,Side>};
type LocalStatus='adopted-local'|'adopted-remote'|'merged'|'ignored';
type ReviewChoice={kind:'retain-baseline'};
type Request={eventId:string;operationId:OperationId;expectedView:Cursor;choice:Choice|ReviewChoice;basis:string;at:string};
type TaskAudit={version:1;eventId:string;operationId:OperationId;actorDeviceId:DeviceId;workspaceId:WorkspaceId;at:string;basis:string;from:'unresolved';to:LocalStatus;viewVersion:Cursor;resultVersion:Cursor;evidenceSha256:string;choice:Choice;commands:Command[];before:TaskRow;after:TaskRow};
export type LocalAudit=TaskAudit|ComplexReviewAudit;
const stateKey=(id:string)=>'decision:state:'+id,auditKey=(id:string)=>'decision:audit:'+id;
const statusFor=(c:Choice):LocalStatus=>c.kind==='local'?'adopted-local':c.kind==='remote'?'adopted-remote':c.kind==='merge'?'merged':'ignored';
const sourceKey=(s:string,k:string)=>'source:'+s+':'+k;
const rt=(k:string)=>'runtime:'+k;
function runtime(t:RecordTransaction):RecordTransaction{
 return {get:k=>t.get(rt(k)),put:(k,v)=>t.put(rt(k),v),remove:k=>t.remove(rt(k)),async scan(p,n,a){return (await t.scan(rt(p),n,a===undefined?undefined:rt(a))).map(([k,v])=>[k.slice(8),v] as const)}};
}
function validateChoice(c:unknown):asserts c is Choice{
 if(exact(c,['kind'])&&['local','remote','ignore'].includes(String(c.kind)))return;
 if(!exact(c,['kind','fields'])||c.kind!=='merge'||!exact(c.fields,fields))throw Error('invalid conflict field selection');
 const selection=c.fields;if(fields.some(k=>selection[k]!=='local'&&selection[k]!=='remote'))throw Error('invalid conflict field selection');
}
export function calculateDecision(before:TaskRow,local:TaskRow,remote:TaskRow,choice:Choice,at:string,identity:Identity){
 validateChoice(choice);
   const choices:Record<Field,Side>=choice.kind==='merge'?choice.fields:Object.fromEntries(fields.map(f=>[f,choice.kind==='local'?'local':'remote'])) as Record<Field,Side>;
   const selected=(f:Field)=>choices[f]==='local'?local:remote;
   let current=before;const commands:Command[]=[];
   const apply=(c:Command)=>{
    const d=decide(c,identity.workspaceId,id=>id===current.id?current:undefined,at,identity.deviceId,()=>undefined,0);
    if(d.status!=='accepted'||d.rows.length>1||d.rows.some(row=>row.kind!=='task'||row.id!==current.id))throw Error(d.status==='accepted'?'unsupported decision effect':d.reason);
    commands.push(c);if(d.rows.length)current=d.rows[0] as TaskRow;
   };
   if(choice.kind!=='ignore'){
    const desired=selected('lifecycle').status;
    const patch={title:selected('title').title,notes:selected('notes').notes,priority:selected('priority').priority};
    // A soft-deleted task can be restored before editing. Hard tombstones
    // and non-task/multi-entity effects are intentionally unsupported.
    if(current.status==='deleted'&&(desired!=='deleted'||canonical(patch)!==canonical({title:current.title,notes:current.notes,priority:current.priority})))apply({type:'task.restore',id:current.id,baseRevision:current.revision});
    if(current.status!=='deleted')apply({type:'task.edit',id:current.id,baseRevision:current.revision,patch});
    if(desired==='deleted'&&current.status!=='deleted')apply({type:'task.delete',id:current.id,baseRevision:current.revision});
    // Completion transitions can have dependent/recurrence side effects.
    // Do not invent their results in this narrowly scoped prototype.
    if(current.status!==desired)throw Error('unsupported lifecycle transition; preserve evidence');
   }
 return {current,commands};
}
async function metadata(t:RecordTransaction){
 const m=await get<Meta>(t,rt('meta'));
 if(!m||m.format!==5||m.cursor!=='0'||m.sequence!=='0'||m.pendingCount!==0||(await t.scan(rt('outbox:'),1)).length)throw Error('isolated decision queue invariant');
 counter(m.viewVersion,'cursor');return m;
}
async function originalStatus(t:RecordTransaction,id:OperationId,source:Identity){
 const s=await get<ConflictResolution>(t,sourceKey('conflict-resolution','conflict-resolution:'+id));
 if(!s)return 'unresolved' as const;
 validateConflictResolution(s);
 const a=await get<ConflictAudit>(t,sourceKey('conflict-audit','conflict-audit:'+s.eventId));
 validateConflictAudit(a);matchConflictAudit(s,a,source.deviceId);
 if(s.operationId!==id)throw Error('source conflict state identity mismatch');
 return s.status;
}
async function state(t:RecordTransaction,id:OperationId,source:Identity,identity:Identity,digest:string){
 const original=await originalStatus(t,id,source),local=await get<{eventId:string;status:LocalStatus}>(t,stateKey(id));
 if(!local)return {status:original,audit:null,original};
 const audit=await get<LocalAudit>(t,auditKey(uuid(local.eventId,'decision')));
 if(original!=='unresolved'||!audit||audit.eventId!==local.eventId||audit.operationId!==id||audit.to!==local.status)throw Error('isolated decision audit mismatch');
 if(audit.evidenceSha256!==digest||audit.from!=='unresolved'||!instant(audit.at)||!validText(audit.basis,2000,true))throw Error('isolated decision evidence mismatch');
 if(audit.version===2){validateComplexReviewAudit(audit);return {status:local.status,audit,original}}
 if(audit.version!==1)throw Error('unsupported isolated decision audit');
 validateChoice(audit.choice);if(statusFor(audit.choice)!==audit.to||nextCounter(counter(audit.viewVersion,'cursor'),'cursor')!==audit.resultVersion)throw Error('isolated decision state mismatch');
 uuid(audit.actorDeviceId,'device');uuid(audit.workspaceId,'workspace');validateRow(audit.before,audit.workspaceId);validateRow(audit.after,audit.workspaceId);
 if(audit.before.kind!=='task'||audit.after.kind!=='task'||audit.before.id!==audit.after.id||!Array.isArray(audit.commands)||audit.commands.length>3)throw Error('isolated decision result mismatch');
 for(const command of audit.commands){validateCommand(command);if(command.id!==audit.before.id||!['task.edit','task.restore','task.delete'].includes(command.type))throw Error('isolated decision command mismatch')}
 return {status:local.status,audit,original};
}
async function evidence(t:RecordTransaction,id:OperationId,source:Identity,identity:Identity){
 const p=await get<Evidence>(t,sourceKey('conflict','conflict:'+id));
 if(!p)throw Error('source conflict evidence missing');validateOperation(p.operation);const op=p.operation;
 if(op.operationId!==id||op.workspaceId!==source.workspaceId||op.deviceId!==source.deviceId||op.generation!==source.generation)throw Error('source conflict scope mismatch');
 const rows=[];
 for(const ref of p.predicted){
  const r=await get<unknown>(t,sourceKey('prediction','prediction:'+id+':'+ref.id));validateRow(r,source.workspaceId);
  if(r.id!==ref.id||r.kind!==ref.kind||r.revision!==ref.revision)throw Error('source prediction mismatch');
  rows.push(r);
 }
 const digest=conflictEvidenceDigest(p,rows);
 const local=rows.length===1&&rows[0].kind==='task'?rows[0]:null;
 const remote=await get<unknown>(t,sourceKey('confirmed','confirmed:'+op.command.id));
 if(remote!==undefined)validateRow(remote,source.workspaceId);
 const current=await get<unknown>(t,rt('view:'+op.command.id));
 if(current!==undefined)validateRow(current,identity.workspaceId);
 const supported=!!local&&local.id===op.command.id&&remote?.kind==='task'&&current?.kind==='task'&&['task.edit','task.delete','task.restore'].includes(op.command.type);
 const lookup=async(section:'confirmed'|'current',target:EntityId)=>{
  const r=await get<EntityRow>(t,section==='confirmed'?sourceKey('confirmed','confirmed:'+target):rt('view:'+target));
  if(r!==undefined){validateRow(r,section==='confirmed'?source.workspaceId:identity.workspaceId);if(r.id!==target)throw Error('review identity mismatch')}
  if(section==='current'&&canonical(r??null)!==canonical(await get(t,rt('confirmed:'+target))??null))throw Error('isolated mirrors diverged');
  return r;
 };
 const review=supported?null:await complexReview(op.command,rows,id=>lookup('confirmed',id),id=>lookup('current',id),value=>conflictEvidenceDigest(value,[]));
 return {review,id,command:op.command.type,target:op.command.id,local,remote:remote?.kind==='task'?remote:null,current:current?.kind==='task'?current:null,supported,digest};
}

export function isolatedConflictPort(transact:<T>(mode:'readonly'|'readwrite',fn:(t:RecordTransaction)=>Promise<T>)=>Promise<T>,source:Identity,identity:Identity){
 async function detail(id:OperationId){uuid(id,'operation');return transact('readonly',async t=>{
  const data=await evidence(t,id,source,identity),s=await state(t,id,source,identity,data.digest),m=await metadata(t);
  return {...data,...s,viewVersion:m.viewVersion};
 })}
 async function list(after?:OperationId,limit=50){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid conflict page');
  if(after!==undefined)uuid(after,'operation');
  return transact('readonly',async t=>{
   const prefix=sourceKey('conflict','conflict:'),page=await t.scan(prefix,limit,after===undefined?undefined:prefix+after),items=[];
   for(const [k] of page){const id=uuid(k.slice(prefix.length),'operation'),e=await evidence(t,id,source,identity),s=await state(t,id,source,identity,e.digest);
    items.push({id,command:e.command,target:e.target,title:e.current?.title??e.local?.title??e.target,supported:e.supported,categories:e.review?.categories??[],reviewable:!!e.review?.categories.length,status:s.status})}
   return {items,next:page.length===limit?uuid(page.at(-1)![0].slice(prefix.length),'operation'):null};
  });
 }
 async function resolve(request:Request,imported?:LocalAudit){
  const r=structuredClone(request);if(!exact(r,['eventId','operationId','expectedView','choice','basis','at'])||!instant(r.at)||!validText(r.basis,2000,true))throw Error('invalid local decision');
  uuid(r.eventId,'decision');uuid(r.operationId,'operation');counter(r.expectedView,'cursor');if(!exact(r.choice,['kind'])||r.choice.kind!=='retain-baseline')validateChoice(r.choice);
  return transact('readwrite',async raw=>{
   const m=await metadata(raw);if(m.viewVersion!==r.expectedView)throw Error('view-changed');
   const e=await evidence(raw,r.operationId,source,identity),prior=await state(raw,r.operationId,source,identity,e.digest);
   if(prior.status!=='unresolved')throw Error('conflict already handled');
   if(r.eventId===r.operationId||await raw.get(auditKey(r.eventId))!==undefined||await raw.get(sourceKey('identity','identity:'+r.eventId))!==undefined||await raw.get(sourceKey('conflict-audit','conflict-audit:'+r.eventId))!==undefined||await raw.get('source:merge-event:'+r.eventId)!==undefined)throw Error('decision identity already used');
   if(r.choice.kind==='retain-baseline'){
    if(e.supported||!e.review?.categories.length)throw Error('complex review unavailable');
    const resultVersion=nextCounter(m.viewVersion,'cursor');
    const audit:ComplexReviewAudit={version:2,eventId:r.eventId,operationId:r.operationId,actorDeviceId:identity.deviceId,workspaceId:identity.workspaceId,at:r.at,basis:r.basis,from:'unresolved',to:'ignored',viewVersion:m.viewVersion,resultVersion,evidenceSha256:e.digest,choice:r.choice,categories:e.review.categories,comparisonSha256:e.review.comparisonSha256};
    validateComplexReviewAudit(audit);
    if(imported&&(imported.version!==2||canonical({...imported,workspaceId:identity.workspaceId,actorDeviceId:identity.deviceId})!==canonical(audit)))throw Error('restored complex review mismatch');
    await put(raw,auditKey(r.eventId),imported??audit);await put(raw,stateKey(r.operationId),{eventId:r.eventId,status:audit.to});
    const t=await guardDerivedWrite(runtime(raw));await put(t,'meta',{...m,viewVersion:resultVersion});
    return imported??audit;
   }
   if(!e.supported||!e.local||!e.remote||!e.current)throw Error('unsupported conflict shape; preserve evidence for manual handling');
   const t=await guardDerivedWrite(runtime(raw)),before=e.current;
   if(canonical(await get(t,'confirmed:'+before.id))!==canonical(before))throw Error('isolated mirrors diverged');
   const {current,commands}=calculateDecision(before,e.local,e.remote,r.choice,r.at,identity);
   if(canonical(current)!==canonical(before)){await updateBusiness(t,'confirmed-business:',before,current);await put(t,'confirmed:'+current.id,current);await writeView(t,current)}
   const resultVersion=nextCounter(m.viewVersion,'cursor'),to=statusFor(r.choice);
   const audit:TaskAudit={version:1,eventId:r.eventId,operationId:r.operationId,actorDeviceId:identity.deviceId,workspaceId:identity.workspaceId,at:r.at,basis:r.basis,from:'unresolved',to,viewVersion:m.viewVersion,resultVersion,evidenceSha256:e.digest,choice:r.choice,commands,before,after:current};
   if(imported){
    // Restore replay executes only new local domain calculations against the
    // candidate. Original audit bytes and actor provenance remain immutable.
    if(imported.version!==1)throw Error('restored decision version mismatch');
    const normalize=(a:TaskAudit)=>({...a,actorDeviceId:identity.deviceId,workspaceId:identity.workspaceId,before:{...a.before,workspaceId:identity.workspaceId},after:{...a.after,workspaceId:identity.workspaceId}});
    if(canonical(normalize(imported))!==canonical(audit))throw Error('restored decision replay mismatch');
   }
   await put(raw,auditKey(r.eventId),imported??audit);await put(raw,stateKey(r.operationId),{eventId:r.eventId,status:to});
   await put(t,'meta',{...m,viewVersion:resultVersion});
   return imported??audit;
  });
 }
 return {list,detail,resolve:(r:Request)=>resolve(r),restoreAudit:(audit:LocalAudit)=>resolve({eventId:audit.eventId,operationId:audit.operationId,expectedView:audit.viewVersion,choice:audit.choice,basis:audit.basis,at:audit.at},audit)};
}
