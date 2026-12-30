import {inspectBackup} from './backup-codec.ts';
import {mergeDigest,mergeFingerprint,remapMergeRow,remapMergeGoal} from './merge-mapping.ts';
import type {MergeManifest,MergeResolution,MergeReport} from '../../core/v3/merge-mapping.ts';
import {PROJECT_GOAL_HISTORY_KEY,PROJECT_GOAL_HISTORY_LIMIT,validateProjectGoalHistory,validateProjectGoals} from '../../core/v3/project-goals.ts';
import type {ProjectGoal,ProjectGoalVersion} from '../../core/v3/project-goals.ts';
import {complexReview,validateComplexReviewAudit} from '../../core/v3/complex-conflict-review.ts';
import {calculateDecision} from './isolated-conflict-decision.ts';
import type {LocalAudit} from './isolated-conflict-decision.ts';
import {conflictEvidenceDigest} from './conflict-resolution.ts';
import {validateConflictResolution,validateConflictAudit,matchConflictAudit} from '../../core/v3/conflict-resolution.ts';
import type {ConflictResolution,ConflictAudit} from '../../core/v3/conflict-resolution.ts';
import {sha256} from '@noble/hashes/sha2.js';
import {canonical,validateRow,uuid,validateOperation,counter,exact,instant,validText,nextCounter} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,AttachmentRow,Command,TaskRow} from '../../core/v3/contracts.ts';
import {directRelationshipError,entityReferences,commandTargets} from '../../core/v3/task-domain.ts';
import {businessKey} from '../../core/v3/life-domain.ts';
import type {BackupRecord,BackupSection,BackupSource} from '../../core/v3/backup-registry.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';
import {hasReferenceCycle} from '../../core/v3/reference-graph.ts';

export const ATTACHMENT_CHUNK_BYTES=256*1024;
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
function encode64(b:Uint8Array){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
type Chunk={attachmentId:string;index:number;length:number;base64:string;sha256:string};
const attachmentIdentity=(r:AttachmentRow)=>canonical([r.id,r.taskId,r.name,r.size,r.sha256]);
// Explicit command references, not an arbitrary UUID scan (plan segment IDs,
// device IDs and status keys are not entity references).
function commandReferences(c:Command):EntityId[]{
 if(c.type==='transaction.apply')return c.commands.flatMap(commandReferences);
 const refs=[...commandTargets(c)];
 for(const k of ['listId','taskId','habitId','fieldId','rewardId','sectionId','folderId','seriesId','templateId','parentId'] as const){
  const v=(c as unknown as Record<string,unknown>)[k];if(typeof v==='string')refs.push(uuid(v,'entity'));
 }
 if(c.type==='task.organize')refs.push(...c.tagIds,...c.dependsOn);
 if(c.type==='task.create'){if(c.parent)refs.push(c.parent.id);if(c.initial?.sectionId)refs.push(c.initial.sectionId);refs.push(...(c.initial?.tagIds??[]),...(c.initial?.dependsOn??[]))}
 if(c.type==='smart-list.create'||c.type==='smart-list.edit'){if(c.filter.listId)refs.push(c.filter.listId);if(c.filter.tagId)refs.push(c.filter.tagId)}
 if(c.type==='template.create'||c.type==='template.edit')refs.push(...(c.content?.tagIds??[]));
 if(c.type==='template.instantiate'&&c.instance)refs.push(c.instance.listId);
 if(c.type==='focus.start'){if(c.habitBinding)refs.push(c.habitBinding.habitId);if(c.queuePlan)refs.push(c.queuePlan.sessionId,...c.queuePlan.members.map(m=>m.taskId))}
 return [...new Set(refs)];
}

export function chunkBytes(v:Chunk){
 const b=Uint8Array.from(atob(v.base64),c=>c.charCodeAt(0));
 if(b.length!==v.length||encode64(b)!==v.base64||hex(sha256(b))!==v.sha256)throw Error('attachment chunk checksum mismatch: '+v.attachmentId+':'+v.index);
 return b;
}
export async function* attachmentChunks(row:AttachmentRow,blob:Blob|undefined):AsyncIterable<BackupRecord>{
 if(!blob)throw Error('missing attachment: '+row.id);
 if(blob.size!==row.size)throw Error('attachment size mismatch: '+row.id);
 const hash=sha256.create();let index=0;
 for(let offset=0;offset<blob.size;offset+=ATTACHMENT_CHUNK_BYTES){
  const b=new Uint8Array(await blob.slice(offset,offset+ATTACHMENT_CHUNK_BYTES).arrayBuffer());hash.update(b);
  const payload:Chunk={attachmentId:row.id,index,length:b.length,base64:encode64(b),sha256:hex(sha256(b))};
  yield {key:row.id+':'+String(index++).padStart(8,'0'),kind:'attachment-chunk',payload};
 }
 if(hex(hash.digest())!==row.sha256)throw Error('attachment content checksum mismatch: '+row.id);
}

// Dedicated disposable namespace; never use an active repository scope.
// No whole-body maps. Compact graph IDs are explicitly capped; oversized
// graphs are refused before publication, not silently truncated.
export function createBackupValidationStage(store:RecordStore,stageId:string){
 uuid(stageId,'stage');const scope='backup-validation:'+stageId;
 const get=async<T>(key:string)=>store.transact(scope,'readonly',async t=>{const raw=await t.get(key);return raw===undefined?undefined:JSON.parse(raw) as T});
 const put=async(key:string,value:unknown)=>store.transact(scope,'readwrite',t=>t.put(key,canonical(value)));
 async function* scan<T>(prefix:string):AsyncIterable<[string,T]>{
  let after:string|undefined;
  for(;;){const page=await store.transact(scope,'readonly',t=>t.scan(prefix,1,after));if(!page.length)return;const [k,raw]=page[0];yield [k,JSON.parse(raw) as T];after=k}
 }
 async function stageIn(t:RecordTransaction,section:BackupSection,r:BackupRecord){
  const key=section+':'+r.key;
   if(await t.get(key)!==undefined)throw Error('duplicate stage record: '+key);
   await t.put(key,canonical(r.payload));
   if(section==='prediction')await t.put('evidence-entity:'+(r.payload as EntityRow).id,'true');
   if((section==='confirmed'||section==='visible'||section==='prediction')&&r.kind==='attachment'){
    const row=r.payload as AttachmentRow,k='manifest:'+row.id,prior=await t.get(k);
    if(prior!==undefined&&attachmentIdentity(JSON.parse(prior))!==attachmentIdentity(row))throw Error('attachment identity mismatch: '+row.id);
    if(prior===undefined||section==='visible')await t.put(k,canonical(row));
   }
 }
 async function stageBatch(records:readonly {section:BackupSection;record:BackupRecord}[]){
  if(!records.length||records.length>32)throw Error('invalid validation batch');
  await store.transact(scope,'readwrite',async t=>{for(const {section,record} of records)await stageIn(t,section,record)});
 }
 const stage=(section:BackupSection,record:BackupRecord)=>stageBatch([{section,record}]);
 async function* records(section:BackupSection):AsyncIterable<BackupRecord>{
  for await(const [k,payload] of scan<unknown>(section+':')){
   const key=k.slice(section.length+1);
   const kind=section==='confirmed'||section==='visible'||section==='prediction'||section==='attachment-metadata'?(payload as EntityRow).kind:section==='preferences'?'preference':section==='attachment-binary'?'attachment-chunk':section;
   yield {key,kind,payload};
  }
 }
 async function* manifests(){for await(const [,r] of scan<AttachmentRow>('manifest:'))yield r}
 const entity=(s:'confirmed'|'visible',id:string)=>get<EntityRow>(s+':'+(s==='confirmed'?'confirmed:':'view:')+id);
 const fail=(section:string,key:string,reason:string)=>{throw Error('backup reference '+section+'/'+key+': '+reason)};
 async function verify(source:BackupSource){
  const meta=await get<{pendingCount:number;viewVersion:string}>('metadata:meta');if(!meta)throw Error('backup metadata missing');
  for(const section of ['confirmed','visible'] as const){
   const graph=new Map<EntityId,EntityId[]>(),occurrences=new Map<EntityId,EntityId[]>();let edges=0;
   for await(const [key,row] of scan<EntityRow>(section+':')){
    validateRow(row,source.workspaceId);
    const refs=new Map<EntityId,EntityRow>();
    for(const id of new Set([...entityReferences(row),...(row.kind==='focus'?(row.queuePlan?.members.map(m=>m.taskId)??[]):[])])){
     const target=id===row.id?row:await entity(section,id);
     if(!target)fail(section,key,'missing '+id);else refs.set(id,target);
    }
    const issue=directRelationshipError(row,id=>refs.get(id));if(issue)fail(section,key,issue);
    if(row.kind==='focus'&&row.queuePlan?.members.some(m=>refs.get(m.taskId)?.kind!=='task'))fail(section,key,'invalid focus queue member');
    if(row.kind==='task'){
     const links=[...(row.parentId?[row.parentId]:[]),...row.dependsOn];
     if(links.some(id=>refs.get(id)?.kind!=='task'))fail(section,key,'invalid task link');
     edges+=links.length;if(graph.size>=250000||edges>1000000)throw Error('backup graph budget exceeded');
     graph.set(row.id,links);if(row.occurrence?.mode==='completion')occurrences.set(row.id,row.occurrence.previousId?[row.occurrence.previousId]:[]);
    }
    const b=businessKey(row);
    if(b!==null){const index='business:'+section+':'+b,prior=await get<string>(index);if(prior&&prior!==row.id)fail(section,key,'duplicate business identity');await put(index,row.id)}
   }
   if(hasReferenceCycle(graph)||hasReferenceCycle(occurrences))fail(section,'graph','relationship cycle');
  }
  const live=async(id:string)=>await entity('visible',id)??await entity('confirmed',id);
  const evidenceEntity=async(id:string)=>!!await live(id)||!!await get('evidence-entity:'+id);
  const checkCommandRefs=async(section:string,key:string,c:Command)=>{
   for(const id of commandReferences(c))if(!await evidenceEntity(id))fail(section,key,'command reference unavailable '+id);
   if(c.type==='task.undoEdit'&&await get('identity:identity:'+c.originalOperationId)===undefined)fail(section,key,'original operation unavailable '+c.originalOperationId);
  };
  for await(const [key,raw] of scan<string>('preferences:')){
   const name=key.slice('preferences:'.length);
   if(name.startsWith('todo-note-draft-v1:')){const id=name.slice('todo-note-draft-v1:'.length);if((await live(id))?.kind!=='task')fail('preferences',key,'draft task unavailable '+id);continue}
   if(!['todo-v3-task-defaults-v1','todo-v3-task-pins-v1','todo-v3-focus-queue-v1','todo-v3-list-layout-v1'].includes(name))continue;
   const v=JSON.parse(raw);
   if(name==='todo-v3-task-pins-v1'){if(!Array.isArray(v))fail('preferences',key,'invalid pins');for(const id of v)if((await live(uuid(id,'entity')))?.kind!=='task')fail('preferences',key,'pinned task unavailable '+id)}
   if(name==='todo-v3-focus-queue-v1'){if(!v||!Array.isArray(v.items))fail('preferences',key,'invalid focus queue');for(const item of v.items)if((await live(uuid(item.id,'entity')))?.kind!=='task')fail('preferences',key,'queued task unavailable '+item.id)}
   if(name==='todo-v3-task-defaults-v1'){if(!v||typeof v!=='object'||Array.isArray(v))fail('preferences',key,'invalid defaults');for(const [id,settings] of Object.entries(v)){if((await live(uuid(id,'entity')))?.kind!=='list')fail('preferences',key,'default list unavailable '+id);const section=(settings as {sectionId?:string}|null)?.sectionId;if(section){const r=await live(uuid(section,'entity'));if(r?.kind!=='section'||r.listId!==id)fail('preferences',key,'default section unavailable '+section)}}}
   if(name==='todo-v3-list-layout-v1'){if(!v||typeof v!=='object'||Array.isArray(v))fail('preferences',key,'invalid layouts');for(const k of Object.keys(v)){const m=/^(list|tag|smart):(.+)$/.exec(k);if(m){const kind=m[1]==='smart'?'smart-list':m[1];if((await live(uuid(m[2],'entity')))?.kind!==kind)fail('preferences',key,'layout scope unavailable '+m[2])}}}
  }
  for await(const [key,goals] of scan<unknown>('goals:')){
   if(key==='goals:'+PROJECT_GOAL_HISTORY_KEY){validateProjectGoalHistory(goals);continue}
   validateProjectGoals(goals);
   for(const g of goals)for(const [ids,kind] of [[g.listIds,'list'],[g.taskIds,'task']] as const)for(const id of ids){const r=await live(id);if(r?.kind!==kind)fail('goals',key,'missing or retired '+g.id+' -> '+id)}
  }
  for await(const [key,bundles] of scan<{nodes:{tagIds:string[]}[]}[]>('bundles:'))for(const b of bundles)for(const n of b.nodes)for(const id of n.tagIds)if((await live(id))?.kind!=='tag')fail('bundles',key,'missing tag '+id);
  for await(const [key,w] of scan<{rules:{list:string;tag?:string}[]}>('workflow:'))for(const r of w.rules){if(r.list!=='all'&&(await live(r.list))?.kind!=='list')fail('workflow',key,'missing list '+r.list);if(r.tag&&(await live(r.tag))?.kind!=='tag')fail('workflow',key,'missing tag '+r.tag)}
  const checkScope=(op:unknown)=>{validateOperation(op);if(op.workspaceId!==source.workspaceId||op.deviceId!==source.deviceId||op.generation!==source.generation)throw Error('backup evidence scope mismatch');return op};
  const checkReceipt=(r:unknown,operationId:string)=>{
   if(!exact(r,['workspaceId','deviceId','generation','operationId','status','cursor','reason','entityRevision'])||r.workspaceId!==source.workspaceId||r.deviceId!==source.deviceId||r.generation!==source.generation||r.operationId!==operationId||!['accepted','rejected','conflict'].includes(String(r.status)))throw Error('backup receipt scope mismatch: '+operationId);
   counter(r.cursor,'cursor');if(r.status==='accepted'){counter(r.entityRevision,'revision');if(r.reason!==null)throw Error('invalid receipt reason')}else if(typeof r.reason!=='string'||!r.reason||r.entityRevision!==null)throw Error('invalid rejection evidence');
  };
  for await(const [key,r] of scan<unknown>('identity:')){
   const opId=uuid(key.slice('identity:identity:'.length),'operation');
   if(r!==true){if(!exact(r,['operation','sequence','source'])||r.source!=='capture'||checkScope(r.operation).operationId!==opId)fail('identity',key,'invalid operation identity');else counter(r.sequence,'cursor')}
  }
  for await(const [key,r] of scan<unknown>('receipt:')){
   const id=uuid(key.slice('receipt:finished:'.length),'operation');checkReceipt(r,id);
   if(await get('identity:identity:'+id)===undefined)fail('receipt',key,'missing operation identity '+id);
  }
  for await(const [key,h] of scan<{operation:unknown;receipt:unknown;outcome:string;reason:unknown}>('history:')){
   const op=checkScope(h.operation);if(await get('identity:identity:'+op.operationId)===undefined)fail('history',key,'missing identity '+op.operationId);
   if(h.receipt!==null){checkReceipt(h.receipt,op.operationId);if(canonical(await get('receipt:finished:'+op.operationId)??null)!==canonical(h.receipt))fail('history',key,'receipt missing or mismatched')}
   if(h.outcome!=='confirmed'&&h.outcome!=='conflict')fail('history',key,'invalid outcome');
   await checkCommandRefs('history',key,op.command);
  }
  for await(const [key,r] of scan<{operation:unknown;undo:{operation:unknown}|null}>('workflow-run:')){
   for(const v of [r.operation,...(r.undo?[r.undo.operation]:[])]){const op=checkScope(v);if(await get('identity:identity:'+op.operationId)===undefined)fail('workflow-run',key,'missing identity '+op.operationId);await checkCommandRefs('workflow-run',key,op.command)}
  }
  let pending=0;
  for(const s of ['pending','conflict'] as const)for await(const [key,p] of scan<{operation:unknown;receipt:unknown;blocked:unknown;predicted:{id:EntityId;kind:string;revision:string}[]}> (s+':')){
   validateOperation(p.operation);const op=p.operation,opId=op.operationId;
   if(s==='pending'){pending++;await put('active-operation:'+opId,op);for(const id of commandTargets(op.command))await put('pending-target:'+id,true)}
   if(p.receipt!==null)checkReceipt(p.receipt,opId);
   if(await get('identity:identity:'+opId)===undefined)fail(s,key,'missing operation identity '+opId);
   if(op.predecessor&&await get('identity:identity:'+op.predecessor.operationId)===undefined)fail(s,key,'missing predecessor '+op.predecessor.operationId);
   await checkCommandRefs(s,key,op.command);
   const targets=new Set(commandTargets(op.command)),seen=new Set<string>();
   for(const r of p.predicted){
    if(seen.has(r.id)||!targets.has(r.id))fail(s,key,'invalid prediction '+r.id);seen.add(r.id);
    const pred=await get<EntityRow>('prediction:prediction:'+opId+':'+r.id);
    if(!pred||pred.kind!==r.kind||pred.revision!==r.revision)fail(s,key,'missing or mismatched prediction '+r.id);
    if(pred)for(const id of entityReferences(pred))if(!await evidenceEntity(id))fail(s,key,'historical prediction reference unavailable '+id);
    await put('prediction-used:'+opId+':'+r.id,true);
   }
  }
  // Terminal state must bind exactly one preserved event and original
  // evidence (including predicted rows). Missing legacy state stays open.
  for await(const [key,state] of scan<ConflictResolution>('conflict-resolution:')){
   validateConflictResolution(state);
   if(key!=='conflict-resolution:conflict-resolution:'+state.operationId)fail('conflict-resolution',key,'identity mismatch');
   const audit=await get<ConflictAudit>('conflict-audit:conflict-audit:'+state.eventId);
   validateConflictAudit(audit);matchConflictAudit(state,audit,source.deviceId);
   if(BigInt(audit.viewVersion)>=BigInt(meta.viewVersion))fail('conflict-resolution',key,'decision version not committed');
   const evidence=await get<{operation:unknown;predicted:{id:EntityId}[]}>('conflict:conflict:'+state.operationId);
   if(!evidence)throw Error('resolution conflict evidence missing: '+state.operationId);
   const predictions=[];for(const r of evidence.predicted){
    const row=await get<EntityRow>('prediction:prediction:'+state.operationId+':'+r.id);
    if(!row)throw Error('resolution prediction missing: '+r.id);predictions.push(row);
   }
   if(conflictEvidenceDigest(evidence,predictions)!==audit.evidenceSha256)fail('conflict-resolution',key,'immutable evidence checksum mismatch');
   if(audit.confirmedOperationId){
    const proof=await get<{status:string}>('receipt:finished:'+audit.confirmedOperationId);
    if(proof?.status!=='accepted'||await get('identity:identity:'+audit.confirmedOperationId)===undefined)fail('conflict-resolution',key,'confirmed operation proof missing');
    checkReceipt(proof,audit.confirmedOperationId);
   }
  }
  for await(const [key,audit] of scan<ConflictAudit>('conflict-audit:')){
   validateConflictAudit(audit);
   const state=await get<ConflictResolution>('conflict-resolution:conflict-resolution:'+audit.operationId);
   if(!state||state.eventId!==audit.eventId||key!=='conflict-audit:conflict-audit:'+audit.eventId)fail('conflict-audit',key,'orphan audit event');
  }
  // Replay local-only audit calculations on a disposable, disk-backed
  // per-target overlay. Never create an outbox or rewrite the source records.
  let decisionVersion=counter('1','cursor');
  for await(const [key,a] of scan<LocalAudit>('isolated-decision:')){
   if(a.viewVersion!==decisionVersion||a.resultVersion!==nextCounter(decisionVersion,'cursor')||key!=='isolated-decision:'+String(a.resultVersion).padStart(19,'0')+':'+a.eventId||!instant(a.at)||!validText(a.basis,2000,true))throw Error('isolated decision sequence mismatch');
   if(a.workspaceId===source.workspaceId||a.actorDeviceId===source.deviceId||a.eventId===a.operationId||await get('decision-seen:'+a.operationId)||await get('decision-event:'+a.eventId)||await get('identity:identity:'+a.eventId)!==undefined||await get('conflict-audit:conflict-audit:'+a.eventId)!==undefined||await get('conflict-resolution:conflict-resolution:'+a.operationId))throw Error('isolated decision identity conflict');
   const p=await get<{operation:unknown;predicted:{id:EntityId;kind:string;revision:string}[]}>('conflict:conflict:'+a.operationId);
   if(!p)throw Error('isolated decision evidence missing');validateOperation(p.operation);
   const op=p.operation;
   if(a.version===2){
    validateComplexReviewAudit(a);
    const predictions:EntityRow[]=[];
    for(const ref of p.predicted){const row=await get<EntityRow>('prediction:prediction:'+a.operationId+':'+ref.id);if(!row)throw Error('complex review prediction missing');predictions.push(row)}
    const review=await complexReview(op.command,predictions,id=>entity('confirmed',id),async id=>await get<EntityRow>('decision-result:'+id)??await entity('visible',id),value=>conflictEvidenceDigest(value,[]));
    const supported=predictions.length===1&&predictions[0].kind==='task'&&predictions[0].id===op.command.id&&(await entity('confirmed',op.command.id))?.kind==='task'&&(await (async()=>await get<EntityRow>('decision-result:'+op.command.id)??await entity('visible',op.command.id))())?.kind==='task'&&['task.edit','task.delete','task.restore'].includes(op.command.type);
    if(supported||!review.categories.length||canonical(review.categories)!==canonical(a.categories)||review.comparisonSha256!==a.comparisonSha256||conflictEvidenceDigest(p,predictions)!==a.evidenceSha256)throw Error('complex review evidence mismatch');
    await put('decision-seen:'+a.operationId,true);await put('decision-event:'+a.eventId,true);decisionVersion=a.resultVersion;continue;
   }
   if(p.predicted.length!==1||op.command.id!==a.before.id||!['task.edit','task.delete','task.restore'].includes(op.command.type))throw Error('unsupported isolated decision evidence');
   const local=await get<TaskRow>('prediction:prediction:'+a.operationId+':'+op.command.id),remote=await entity('confirmed',op.command.id);
   const prior=await get<TaskRow>('decision-result:'+op.command.id)??await entity('visible',op.command.id);
   if(!local||local.kind!=='task'||remote?.kind!=='task'||prior?.kind!=='task'||conflictEvidenceDigest(p,[local])!==a.evidenceSha256)throw Error('isolated decision evidence mismatch');
   const before={...prior,workspaceId:a.workspaceId};
   if(canonical(before)!==canonical(a.before))throw Error('isolated decision before mismatch');
   const calculated=calculateDecision(before,local,remote,a.choice,a.at,{workspaceId:a.workspaceId,deviceId:a.actorDeviceId,generation:'1'});
   const status=a.choice.kind==='local'?'adopted-local':a.choice.kind==='remote'?'adopted-remote':a.choice.kind==='merge'?'merged':'ignored';
   if(status!==a.to||canonical(calculated.current)!==canonical(a.after)||canonical(calculated.commands)!==canonical(a.commands))throw Error('isolated decision result mismatch');
   await put('decision-result:'+op.command.id,a.after);await put('decision-seen:'+a.operationId,true);await put('decision-event:'+a.eventId,true);decisionVersion=a.resultVersion;
  }
  if(meta.pendingCount!==pending)throw Error('backup pending count mismatch');
  for await(const [key,r] of scan<{operationId:string;entityRevision:string}>('tail-evidence:')){
   const op=await get<ReturnType<typeof checkScope>>('active-operation:'+r.operationId);
   if(!op||op.command.id!==key.slice('tail-evidence:tail:'.length))fail('tail-evidence',key,'missing active operation');counter(r.entityRevision,'revision');
  }
  for await(const [key,id] of scan<string>('batch-evidence:')){
   const op=await get<ReturnType<typeof checkScope>>('active-operation:'+id);
   if(!op||!commandTargets(op.command).includes(key.slice('batch-evidence:batch-lock:'.length) as EntityId))fail('batch-evidence',key,'missing active operation');
  }
  for await(const [key,r] of scan<EntityRow>('confirmed:'))if(!await entity('visible',r.id))fail('confirmed',key,'visible entity missing');
  for await(const [key,r] of scan<EntityRow>('visible:')){
   const confirmed=await entity('confirmed',r.id);
   if(canonical(confirmed??null)!==canonical(r)&&!await get('pending-target:'+r.id))fail('visible',key,'unexplained difference from confirmed image');
  }
  for await(const [key] of scan<EntityRow>('prediction:'))if(!await get('prediction-used:'+key.slice('prediction:prediction:'.length)))fail('prediction',key,'orphan prediction');
  // Historical snapshots deliberately preserve source IDs; missing historical
  // links are not silently rewritten. Strict full profile refuses missing ones.
  for await(const [key,b] of scan<{tasks:{id:string}[]}>('baseline:'))for(const r of b.tasks)if(!await live(r.id))fail('baseline',key,'historical task unavailable '+r.id);
  for await(const [key,a] of scan<{listId:string;tasks:{id:string;listId:string;parentId:string|null;sectionId:string|null;dependsOn:string[]}[]}>('project-archive:')){
   if(!await live(a.listId))fail('project-archive',key,'historical list unavailable '+a.listId);
   for(const r of a.tasks)for(const id of [r.id,r.listId,r.parentId,r.sectionId,...r.dependsOn])if(id&&!await live(id))fail('project-archive',key,'historical reference unavailable '+id);
  }
  // Manifest derived from all three images must match declared metadata and
  // complete ordered binary chunks, including archived attachment records.
  for await(const row of manifests()){
   const actual=await get<AttachmentRow>('attachment-metadata:'+row.id);
   if(!actual||canonical(actual)!==canonical(row))throw Error('missing or mismatched attachment manifest: '+row.id);
   const hash=sha256.create();let size=0,index=0;
   for await(const [,v] of scan<Chunk>('attachment-binary:'+row.id+':')){
    if(v.index!==index++||v.attachmentId!==row.id||v.length!==Math.min(ATTACHMENT_CHUNK_BYTES,row.size-size))throw Error('attachment chunk order/size mismatch: '+row.id);
    const bytes=chunkBytes(v);hash.update(bytes);size+=bytes.length;
   }
   if(size!==row.size||hex(hash.digest())!==row.sha256)throw Error('missing or corrupt attachment content: '+row.id);
  }
  for await(const [,r] of scan<AttachmentRow>('attachment-metadata:'))if(!await get('manifest:'+r.id))throw Error('orphan attachment manifest: '+r.id);
  for await(const [,r] of scan<Chunk>('attachment-binary:'))if(!await get('manifest:'+r.attachmentId))throw Error('orphan attachment chunk: '+r.attachmentId);
  await verifyMerges(source);
 }
 async function verifyMerges(source:BackupSource){
  // Re-derive all imported rows from individually verified source files.
  // The nested store is temporary and shares the enclosing staging fence.
  let sequence=0;
  let goals=await get<ProjectGoal[]>('goals:project-goals')??[];
  let history=await get<ProjectGoalVersion[]>('goals:'+PROJECT_GOAL_HISTORY_KEY);
  const lineage=new Map<string,string>([[source.workspaceId,'base:'+source.workspaceId]]),fingerprints=new Set<string>();
  const events=new Set<string>();
  for await(const [,m] of scan<MergeManifest>('merge-manifest:')){
   if(m.sequence!==++sequence||fingerprints.has(m.fingerprint))throw Error('merge manifest sequence or duplicate fingerprint');
   fingerprints.add(m.fingerprint);
   const prefix='merge-scratch:'+m.fingerprint+':';
   const innerStore:RecordStore={transact(_scope,mode,fn){return store.transact(scope,mode,t=>fn({
    get:k=>t.get(prefix+k),put:(k,b)=>t.put(prefix+k,b),remove:k=>t.remove(prefix+k),
    async scan(p,n,a){return (await t.scan(prefix+p,n,a===undefined?undefined:prefix+a)).map(([k,b])=>[k.slice(prefix.length),b] as const)}
   }))}};
   const inner=createBackupValidationStage(innerStore,uuid(m.sourceWorkspace,'stage'));
   try{
    let frames=0;
    async function* chunks(){
     for await(const [key,f] of scan<{fingerprint:string;index:number;base64:string}>('merge-frame:'+m.fingerprint+':')){
      if(f.fingerprint!==m.fingerprint||f.index!==frames||key!=='merge-frame:'+m.fingerprint+':'+String(frames++).padStart(12,'0'))throw Error('merge source frame sequence mismatch');
      const bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));
      if(!bytes.length||bytes.length>65536||encode64(bytes)!==f.base64)throw Error('invalid merge source bytes');
      yield bytes;
     }
     if(frames!==m.frames)throw Error('merge source frame count mismatch');
    }
    let batch:{section:BackupSection;record:BackupRecord}[]=[],batchBytes=0;
    const flush=async()=>{if(!batch.length)return;await inner.stageBatch(batch);batch=[];batchBytes=0};
    const result=await inspectBackup(chunks(),async(section,r)=>{
     if(section.startsWith('merge-'))throw Error('nested merged source unsupported');
     const bytes=new TextEncoder().encode(canonical(r)).length;
     if(batch.length&&(batch.length>=32||batchBytes+bytes>512*1024))await flush();
     batch.push({section,record:r});batchBytes+=bytes;
     if(batchBytes>=512*1024)await flush();
    },undefined,async h=>{if(h.profile==='merged-local-v1'||h.profile==='logical-metadata-v1')throw Error('nested merged or partial source unsupported');await flush();await inner.verify(h.source)});
    if(result.header.profile==='logical-metadata-v1'||result.header.profile==='merged-local-v1'||result.header.source.workspaceId!==m.sourceWorkspace||result.sha256!==m.sha256||result.count!==m.records||mergeFingerprint(result.header.source,result.sections)!==m.fingerprint)throw Error('merge source identity or checksum mismatch');
    let reason:string|null=lineage.has(m.sourceWorkspace)?'source-lineage-already-present':null,against:string|null=lineage.get(m.sourceWorkspace)??null,entities=0;
    let importedGoals:ProjectGoal[]=[],importedHistory:ProjectGoalVersion[]=[];
    // The source is valid in isolation. Stable mapping is injective within
    // the candidate; check all collisions before copying any proposed row.
    let hasAttachments=false;
    if(!reason){
     for await(const row of inner.projectedRows()){
      if(row.kind==='attachment')hasAttachments=true;
      const r=remapMergeRow(row,source.workspaceId,m.sourceWorkspace),business=businessKey(r);
      if(r.id===row.id||await entity('visible',r.id)||await get('merge-row:'+r.id)||await get('merge-proposed:'+r.id)){reason='mapped-identity-collision';against='entity:'+r.id;break}
      if(business&&(await get('business:visible:'+business)||await get('merge-business:'+business)||await get('merge-proposed-business:'+business))){reason='business-identity-collision';against='business:'+business;break}
      await put('merge-proposed:'+r.id,r);
      if(business)await put('merge-proposed-business:'+business,r.id);
     }
     const remap=(goal:ProjectGoal)=>remapMergeGoal(goal,source.workspaceId,m.sourceWorkspace);
     for await(const {key,payload} of inner.records('goals')){
      if(key===PROJECT_GOAL_HISTORY_KEY)importedHistory=(payload as ProjectGoalVersion[]).map(v=>({...v,goal:remap(v.goal)}));
      else importedGoals=(payload as ProjectGoal[]).map(remap);
     }
     if(!reason)try{validateProjectGoals([...goals,...importedGoals])}catch{reason='goal-limit-or-identity-collision';against='project-goals'}
    }
    if(!reason){
     for await(const [,r] of scan<EntityRow>('merge-proposed:')){
      const refs=new Map<EntityId,EntityRow>();
      for(const id of new Set([...entityReferences(r),...(r.kind==='focus'?(r.queuePlan?.members.map(m=>m.taskId)??[]):[])])){
       const ref=await get<EntityRow>('merge-proposed:'+id);if(!ref)throw Error('merge mapped reference missing: '+id);refs.set(id,ref);
      }
      const issue=directRelationshipError(r,id=>refs.get(id));if(issue)throw Error('merge mapped relationship invalid: '+issue);
      await put('merge-row:'+r.id,r);const b=businessKey(r);if(b)await put('merge-business:'+b,r.id);entities++;
     }
     if(hasAttachments)for await(const r of inner.projectedRows())if(r.kind==='attachment'){
      const mapped=remapMergeRow(r,source.workspaceId,m.sourceWorkspace) as AttachmentRow;
      await put('merge-attachment-metadata:'+mapped.id,mapped);
      for await(const [key,v] of inner.attachmentRecords(r.id)){
       await put('merge-attachment-binary:'+mapped.id+':'+key.split(':').at(-1),{...v,attachmentId:mapped.id});
      }
     }
     // Append only applied sources in manifest order. Archived source bytes
     // retain every version even when the runtime FIFO reaches its limit.
     if(importedHistory.length)history=[...(history??[]),...importedHistory].slice(-PROJECT_GOAL_HISTORY_LIMIT);
     goals=[...goals,...importedGoals];lineage.set(m.sourceWorkspace,'source:'+m.fingerprint);
    }
    // The immutable manifest + source bytes are the conflict evidence.
    // Only a separate audit event can move unresolved -> ignored.
    const evidenceSha256=mergeDigest([m,reason,against]),resolution=await get<MergeResolution>('merge-resolution:'+m.fingerprint);
    if(resolution){
     if(!reason||resolution.evidenceSha256!==evidenceSha256||resolution.actorDeviceId===source.deviceId||events.has(resolution.eventId)||await get('identity:identity:'+resolution.eventId)!==undefined||await get('conflict-audit:conflict-audit:'+resolution.eventId)!==undefined||await get('decision-event:'+resolution.eventId))throw Error('merge resolution evidence mismatch');
     events.add(resolution.eventId);await put('merge-event:'+resolution.eventId,true);
    }
    const report:MergeReport={fingerprint:m.fingerprint,sourceWorkspace:m.sourceWorkspace,outcome:reason?'conflict':'applied',reason,against,entities,goals:reason?0:importedGoals.length,status:reason?(resolution?'ignored':'unresolved'):null,evidenceSha256};
    await put('merge-report:'+m.fingerprint,report);
   }finally{
    await inner.clear();
    for(const p of ['merge-proposed:','merge-proposed-business:'])for(;;){
     const n=await store.transact(scope,'readwrite',async t=>{const page=await t.scan(p,16);for(const [k] of page)await t.remove(k);return page.length});if(!n)break;
    }
   }
  }
  for await(const [,f] of scan<{fingerprint:string}>('merge-frame:'))if(!fingerprints.has(f.fingerprint))throw Error('orphan merge frame');
  for await(const [,r] of scan<MergeResolution>('merge-resolution:'))if(!fingerprints.has(r.fingerprint))throw Error('orphan merge resolution');
  if(sequence){
   await put('merge-goals',goals);
   if(history!==undefined)await put('merge-goal-history',history);
  }
 }
 async function* mergedRows(){for await(const [,r] of scan<EntityRow>('merge-row:'))yield r}
 async function* attachmentRecords(id:string){yield* scan<Chunk>('attachment-binary:'+id+':')}
 async function mergedGoals(){return get<ProjectGoal[]>('merge-goals')}
 async function mergedGoalRecords(){
  const goals=await mergedGoals();
  if(goals===undefined)return;
  const history=await get<unknown>('merge-goal-history');
  validateProjectGoals(goals);
  if(history===undefined)return {'project-goals':goals};
  validateProjectGoalHistory(history);
  return {'project-goals':goals,[PROJECT_GOAL_HISTORY_KEY]:history};
 }
 async function* mergeReports(){for await(const [,r] of scan<MergeReport>('merge-report:'))yield r}
 async function* projectedRows(){
  let after:string|undefined;
  for(;;){
   const page=await store.transact(scope,'readonly',async t=>{
    const rows=await t.scan('visible:',1,after);if(!rows.length)return null;
    const [key,raw]=rows[0],r=JSON.parse(raw) as EntityRow,decision=await t.get('decision-result:'+r.id);
    return {key,row:decision===undefined?r:JSON.parse(decision) as EntityRow};
   });
   if(!page)break;after=page.key;yield page.row;
  }
  yield* mergedRows();
 }
 // Bounded atomic batches: interruption rolls back the current batch;
 // an explicit retry resumes at the first remaining key, never a stale cursor.
 async function clear(){for(;;){const n=await store.transact(scope,'readwrite',async t=>{const rows=await t.scan('',16);for(const [k] of rows)await t.remove(k);return rows.length});if(!n)return}}
 return {stage,stageBatch,records,manifests,verify,projectedRows,mergedRows,mergedGoals,mergedGoalRecords,mergeReports,attachmentRecords,clear};
}
export type BackupValidationStage=ReturnType<typeof createBackupValidationStage>;
