import {validateComplexReviewAudit} from './complex-conflict-review.ts';
import {mergeSections} from './merge-mapping.ts';
import {validateConflictAudit,validateConflictResolution} from './conflict-resolution.ts';
import {counter,exact,instant,uuid,validateRow,validateOperation,canonical} from './contracts.ts';
import type {EntityRow,WorkspaceId} from './contracts.ts';
import {PROJECT_GOAL_HISTORY_KEY,validateProjectGoalHistory,validateProjectGoals} from './project-goals.ts';
import {validateBundles} from './bundle-template.ts';
import {validateWorkflowState,validateWorkflowJournal} from './workflow.ts';
import {validateBaseline} from './plan-baseline.ts';
import {validateProjectArchive} from './project-archive.ts';

// Exhaustive against the discriminated union (including catalog and tombstones).
export const backupEntityKinds={
 task:1,list:1,folder:1,tag:1,section:1,checklist:1,reminder:1,habit:1,checkin:1,focus:1,series:1,reward:1,redemption:1,
 'smart-list':1,calendar:1,template:1,field:1,'field-value':1,attachment:1,'task-tombstone':1,
 'checklist-tombstone':1,'reminder-tombstone':1,'field-value-tombstone':1,'attachment-tombstone':1,'section-tombstone':1,
} as const satisfies Record<EntityRow['kind'],1>;

// Explicit logical key families; derived/control families never become data.
export const backupRecordFamilies={
 'confirmed:':'confirmed','view:':'visible','meta':'metadata',
 'outbox:':'pending','identity:':'identity','finished:':'receipt','tail:':'tail-evidence','batch-lock:':'batch-evidence',
 'history:':'history','conflict:':'conflict','prediction:':'prediction',
 'conflict-resolution:':'conflict-resolution','conflict-audit:':'conflict-audit',
 'project-goals':'goals','bundle-templates':'bundles','workflow-config':'workflow','workflow-run:':'workflow-run',
 'plan-baseline:':'baseline','plan-baseline-count':'baseline-count','project-archive:':'project-archive','observed-task:':'observed',
 'notification-history':'notification-history','delivered:':'delivery','delivered-habit:':'habit-delivery','delivered-followup:':'followup-delivery',
} as const;
// Exact, disposable lifecycle markers from invalidateDerived. A suffix rule
// would silently discard unrelated future records during export.
const cleanupMarkers=[
 'view-stat-ready-cleanup','view-review-ready-cleanup',
 'view-task-focus-ready-cleanup','view-session-ready-cleanup',
] as const;
export const excludedRecordFamilies=[...cleanupMarkers,'confirmed-business:','view-list:','view-child:','view-kind:','view-checkin:','view-auto-series:','view-focus:','view-active:','view-trash:','view-business:','view-search:','view-search-ready','view-search-progress','view-browse:','view-browse-ready','view-browse-progress','view-plan:','view-plan-ready','view-plan-progress','view-stat:','view-stat-ready','view-stat-progress','view-review:task:','view-review-ready','view-review-progress','view-task-focus:','view-task-focus-ready','view-task-focus-progress','view-session-root:','view-session-phase:','view-session-ready','view-session-progress','view-derived-version','view-derived-stage-count','view-aggregate-state','view-aggregate:','view-list-aggregate-state','view-list-aggregate:','view-p2-aggregate-state','view-p2-aggregate:','view-p3-aggregate-state','view-p3-aggregate:','view-p4-aggregate-state','view-p4-aggregate:','wallet:balance','image-active','image-retired','image:','snapshot-stage:','fragment-stage:'] as const;
export const backupPreferenceKeys=['todo-panel-layout-v1','todo-detail-density-v1','todo-detail-order-v1','todo-v3-sidebar-v1','todo-v3-detail-save-mode','todo-v3-list-layout-v1','todo-v3-list-presets-v1','todo-v3-task-pins-v1','todo-review-goals-v1','todo-review-goal-history-v1','todo-period-goals-v1','todo-period-snapshots-v1','todo-review-snapshots-v1','todo-command-recent-v1','todo-weekly-hours-v1','todo-planner-preferences-v1','todo-work-hours-presets-v1','todo-board-preferences-v1','todo-matrix-preferences-v1','todo-calendar-display-v1','todo-calendar-layers-v1','todo-project-timeline-v1','todo-shortcuts-v1','todo-v3-task-defaults-v1','todo-v3-focus-cycle-v1','todo-v3-focus-queue-v1','todo-appearance-v1','theme'] as const;
export const isBackupPreference=(key:string)=>backupPreferenceKeys.some(k=>k===key)||/^todo-note-draft-v1:[0-9a-f-]{36}$/.test(key);
const matches=(family:string,key:string)=>family.endsWith(':')?key.startsWith(family):key===family;
export function classifyBackupRecord(key:string){
 // The project-goals scan covers both exact keys. Reject any other suffix.
 if(key===PROJECT_GOAL_HISTORY_KEY)return backupRecordFamilies['project-goals'];
 for(const [prefix,kind] of Object.entries(backupRecordFamilies))if(matches(prefix,key))return kind;
 if(excludedRecordFamilies.some(p=>matches(p,key)))return null;
 throw Error('unregistered backup record family: '+key);
}
export const backupSections=['confirmed','visible','metadata','pending','identity','receipt','tail-evidence','batch-evidence','history','conflict','prediction','goals','bundles','workflow','workflow-run','baseline','baseline-count','project-archive','observed','notification-history','delivery','habit-delivery','followup-delivery','preferences','attachment-metadata'] as const;
export const legacyFullBackupSections=[...backupSections,'attachment-binary'] as const;
export const fullBackupSections=[...legacyFullBackupSections,'conflict-resolution','conflict-audit'] as const;
export const isolatedFullBackupSections=[...fullBackupSections,'isolated-decision'] as const;
export const mergedFullBackupSections=[...isolatedFullBackupSections,...mergeSections] as const;
export type BackupSection=typeof mergedFullBackupSections[number];
export type BackupRecord={key:string;kind:string;payload:unknown};
export type BackupSource={workspaceId:WorkspaceId;deviceId:string;generation:string};
function object(v:unknown):asserts v is Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid backup object')}
export function validateBackupRecord(section:BackupSection,r:BackupRecord,source:BackupSource){
 if(!exact(r,['key','kind','payload'])||typeof r.key!=='string'||!/^[a-zA-Z0-9:_-]{1,512}$/.test(r.key)||typeof r.kind!=='string')throw Error('invalid backup record');
 const v=r.payload;
 const digest=(x:unknown)=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
 if(section==='merge-manifest'){
  if(r.kind!==section||!exact(v,['sequence','fingerprint','sourceWorkspace','sha256','frames','records'])||!Number.isSafeInteger(v.sequence)||Number(v.sequence)<1||Number(v.sequence)>100||!digest(v.fingerprint)||!digest(v.sha256)||!Number.isSafeInteger(v.frames)||Number(v.frames)<1||Number(v.frames)>2000000||!Number.isSafeInteger(v.records)||Number(v.records)<1||Number(v.records)>2000000||r.key!==String(v.sequence).padStart(8,'0')+':'+v.fingerprint)throw Error('invalid merge manifest');
  uuid(v.sourceWorkspace,'workspace');return;
 }
 if(section==='merge-frame'){
  if(r.kind!==section||!exact(v,['fingerprint','index','base64'])||!digest(v.fingerprint)||!Number.isSafeInteger(v.index)||Number(v.index)<0||Number(v.index)>=2000000||typeof v.base64!=='string'||!v.base64.length||v.base64.length>87384||!(/^[A-Za-z0-9+/]*={0,2}$/).test(v.base64)||r.key!==v.fingerprint+':'+String(v.index).padStart(12,'0'))throw Error('invalid merge frame');return;
 }
 if(section==='merge-resolution'){
  if(r.kind!==section||!exact(v,['eventId','fingerprint','status','actorDeviceId','at','basis','evidenceSha256'])||!digest(v.fingerprint)||!digest(v.evidenceSha256)||v.status!=='ignored'||!instant(v.at)||typeof v.basis!=='string'||!v.basis.trim()||v.basis.length>2000||r.key!==v.fingerprint)throw Error('invalid merge resolution');
  uuid(v.eventId,'decision');uuid(v.actorDeviceId,'device');return;
 }
 if(section==='isolated-decision'){
  if(v&&typeof v==='object'&&'version' in v&&v.version===2){validateComplexReviewAudit(v);if(r.kind!==section||r.key!==String(v.resultVersion).padStart(19,'0')+':'+v.eventId)throw Error('isolated decision key mismatch');return}
  if(r.kind!==section||!exact(v,['version','eventId','operationId','actorDeviceId','workspaceId','at','basis','from','to','viewVersion','resultVersion','evidenceSha256','choice','commands','before','after'])||v.version!==1||v.from!=='unresolved'||!instant(v.at)||!Array.isArray(v.commands)||v.commands.length>3||typeof v.evidenceSha256!=='string'||!(/^[0-9a-f]{64}$/).test(v.evidenceSha256))throw Error('invalid isolated decision');
  uuid(v.eventId,'decision');uuid(v.operationId,'operation');uuid(v.actorDeviceId,'device');const space=uuid(v.workspaceId,'workspace');counter(v.viewVersion,'cursor');counter(v.resultVersion,'cursor');
  if(r.key!==String(v.resultVersion).padStart(19,'0')+':'+v.eventId)throw Error('isolated decision key mismatch');
  validateRow(v.before,space);validateRow(v.after,space);if(v.before.kind!=='task'||v.after.kind!=='task'||v.before.id!==v.after.id)throw Error('invalid isolated decision rows');
  return;
 }
 if(section==='preferences'){
  if(r.kind!=='preference'||!isBackupPreference(r.key)||typeof v!=='string')throw Error('invalid backup preference');
  return;
 }
 if(section==='attachment-binary'){
  if(r.kind!=='attachment-chunk'||!exact(v,['attachmentId','index','length','base64','sha256'])||typeof v.index!=='number'||!Number.isSafeInteger(v.index)||v.index<0||v.index>=40||typeof v.length!=='number'||!Number.isInteger(v.length)||v.length<1||v.length>262144||typeof v.base64!=='string'||v.base64.length!==4*Math.ceil(v.length/3)||!(/^[A-Za-z0-9+/]*={0,2}$/).test(v.base64)||typeof v.sha256!=='string'||!(/^[0-9a-f]{64}$/).test(v.sha256))throw Error('invalid attachment chunk');
  uuid(v.attachmentId,'entity');if(r.key!==v.attachmentId+':'+String(v.index).padStart(8,'0'))throw Error('attachment chunk key mismatch');return;
 }
 if(section==='attachment-metadata'){
  validateRow(v,source.workspaceId);if(v.kind!=='attachment'||r.kind!==v.kind||r.key!==v.id)throw Error('invalid attachment metadata');return;
 }
 if(classifyBackupRecord(r.key)!==section)throw Error('backup record section mismatch');
 if(section==='confirmed'||section==='visible'||section==='prediction'){
  validateRow(v,source.workspaceId);
  if(!Object.hasOwn(backupEntityKinds,v.kind)||r.kind!==v.kind||!r.key.endsWith(':'+v.id))throw Error('backup entity identity mismatch');
  if(section!=='prediction'&&r.key!== (section==='confirmed'?'confirmed:':'view:')+v.id)throw Error('backup entity key mismatch');
  if(section==='prediction')uuid(r.key.split(':')[1],'operation');
  return;
 }
 if(r.kind!==section)throw Error('backup record kind mismatch');
 switch(section){
 case 'metadata':
  if(!exact(v,['format','cursor','sequence','viewVersion','pendingCount'])||v.format!==5||typeof v.pendingCount!=='number'||!Number.isSafeInteger(v.pendingCount)||v.pendingCount<0)throw Error('invalid backup metadata');
  counter(v.cursor,'cursor');counter(v.sequence,'cursor');counter(v.viewVersion,'cursor');if(BigInt(v.pendingCount)>BigInt(v.sequence as string))throw Error('invalid pending count');break;
 case 'conflict-resolution':validateConflictResolution(v);if(r.key!=='conflict-resolution:'+v.operationId)throw Error('resolution key mismatch');break;
 case 'conflict-audit':validateConflictAudit(v);if(r.key!=='conflict-audit:'+v.eventId||v.actorDeviceId!==source.deviceId)throw Error('audit key or actor mismatch');break;
 case 'goals':if(r.key===PROJECT_GOAL_HISTORY_KEY)validateProjectGoalHistory(v);else validateProjectGoals(v);break;
 case 'bundles':validateBundles(v);break;
 case 'workflow':validateWorkflowState(v);break;
 case 'workflow-run':validateWorkflowJournal(v,r.key);break;
 case 'baseline':validateBaseline(v);if(r.key!=='plan-baseline:'+v.date)throw Error('baseline identity mismatch');break;
 case 'project-archive':validateProjectArchive(v);if(r.key!=='project-archive:'+v.id)throw Error('archive identity mismatch');break;
 case 'baseline-count':if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw Error('invalid baseline count');break;
 case 'pending':case 'conflict':case 'history':{
  object(v);validateOperation(v.operation);const op=v.operation;
  if(op.workspaceId!==source.workspaceId||op.deviceId!==source.deviceId||op.generation!==source.generation||!instant(v.at))throw Error('backup operation scope mismatch');
  if(section==='conflict'&&r.key!=='conflict:'+op.operationId)throw Error('conflict identity mismatch');
  if(section!=='conflict'&&!/^[0-9]{19}$/.test(r.key.split(':')[1]))throw Error('operation sequence mismatch');
  if(section!=='history'&&!Array.isArray(v.predicted))throw Error('missing predictions');
  break;
 }
 default:canonical(v); // Evidence retained verbatim; semantic cross-record checks belong to restore staging.
 }
}
