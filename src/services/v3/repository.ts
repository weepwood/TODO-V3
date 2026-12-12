import {conflictResolutionKey,conflictAuditKey,conflictEvidenceDigest,readConflictResolution,hasUnresolvedConflicts} from './conflict-resolution.ts';
import {validateConflictAudit,validateConflictResolution} from '../../core/v3/conflict-resolution.ts';
import type {ConflictAudit,ConflictResolution,ResolvedConflictStatus} from '../../core/v3/conflict-resolution.ts';
import {reviewPartitionState,reviewPartitionPrefix,reviewPartitionsReady,maintainReviewPartitions,reviewSection,readReviewMetrics,readReviewHabits,readReviewConflicts,readReviewDetail,readReviewDeviation,readReviewLongTrend} from './review-partitions.ts';
import type {ReviewDetailKind,ReviewDetailCursor} from './review-partitions.ts';
import {evidenceState,evidencePrefix,evidenceReady,maintainStatisticsEvidence,readDrillPage,readDurationEvidence,EvidenceBudget,EvidenceBudgetExceeded} from './statistics-evidence.ts';
import type {DrillKind,DrillCursor} from './statistics-evidence.ts';
import {partitionState,partitionPrefix,maintainStatisticsPartitions,readTaskPartitions,readHabitPartitions,readHabitPartition} from './statistics-partitions.ts';
import {listAggregateState,listAggregatePrefix,listAggregateReady,maintainListAggregate,readListStatisticsOverview} from './list-statistics-aggregate.ts';
import {aggregateState,aggregatePrefix,newAggregateState,currentAggregateState,localZone,addAggregateBatch,readStatisticsOverview} from './statistics-aggregate.ts';
import {checkedIndexBatch} from './index-batch.ts';
import {derivedVersion,derivedStageCount,guardDerivedRead,guardDerivedWrite,invalidateDerived,cleanDerived} from './index-lifecycle.ts';
import {validText} from '../../core/v3/contracts.ts';
import {validateProjectArchive,validateProjectMarks,projectArchiveAccumulator,PROJECT_ARCHIVE_LIMIT} from '../../core/v3/project-archive.ts';
import type {ProjectArchive,ProjectBaseline,ProjectMark} from '../../core/v3/project-archive.ts';
import {projectForecastAccumulator,validateProjectForecast} from '../../core/v3/project-forecast.ts';
import type {ProjectForecastQuery} from '../../core/v3/project-forecast.ts';
import {durationSamples,frozenDurationSamples,durationForecast,durationDiagnostics} from '../../core/duration-forecast.js';
import {validateBundle,validateBundles,validateBundleInput,bundlePreview,bundleCommand,sameBundlePreview} from '../../core/v3/bundle-template.ts';
import type {BundleTemplate,BundleInput,BundlePreview} from '../../core/v3/bundle-template.ts';
import {validateProjectGoal,validateProjectGoals,validGoalPeriod,projectGoalAccumulator} from '../../core/v3/project-goals.ts';
import type {ProjectGoal} from '../../core/v3/project-goals.ts';
import {executionHeld} from '../../core/v3/next-action.ts';
import type {DeliveryRecord} from '../../core/v3/reminder-delivery.ts';
import {shiftDay as baselineShiftDay} from '../../core/v3/planning.ts';
import {calendarFacts,calendarFactLayer,calendarFactDate,calendarMarker,calendarForecastDays,extraCalendarLayers} from '../../core/v3/calendar-view.ts';
import type {CalendarFact,CalendarLayer,ExtraCalendarLayer} from '../../core/v3/calendar-view.ts';
import {key,get,put} from './record-json.ts';
import {listIndex,childIndex,lifecycleIndex,autoSeriesIndex,viewIndex,focusTimeIndex,taskFocusPrefix,taskFocusReady,taskFocusProgress,taskFocusIndex,sessionRootPrefix,sessionPhasePrefix,sessionReady,sessionProgress,sessionRootIndex,sessionPhaseIndex,sessionKeys,updateBusiness,wallet,writeView,removeView} from './view-projection.ts';
import {checkImmutable} from './entity-continuity.ts';
import {statisticsFocus} from '../../core/v3/statistics.ts';
import {statisticsPrefix,statisticsReady,statisticsProgress,statisticsRecord,readStatisticsTask,readStatisticsFocus,readStatisticsCheckin} from './statistics-index.ts';
import {planningPrefix,planningReady,planningProgress,planningKeys,planningBuckets,planningCandidates} from './planning-index.ts';
import {browsePrefix,browseReady,browseProgress,browseKey,browseDocument,browseStatus,browseCandidate,browseIdentity} from './browse-index.ts';
import {SearchAdaptive} from './search-adaptive.ts';
import {searchPrefix,searchReady,searchProgress,searchKey,searchDocument,readSearchDocument,querySignature,searchSignature,combineSignature,signatureIncludes} from './search-prefilter.ts';
import type {Signature} from './search-prefilter.ts';
import {inspectStaging} from './staging-diagnostics.ts';
import {focusSessionSummary,focusRecoveryFacts} from '../../core/v3/focus-session-history.ts';
import {habitCycleStats,HABIT_HISTORY_DAYS} from '../../core/v3/habit-statistics.ts';
import {focusActiveMs,nextFocusCycle,habitPlanned,habitStatus,habitCanRecord,validFocusHabitBinding,HABIT_JOURNAL_LIMIT} from '../../core/v3/contracts.ts';
import {checklistAppendRank,checklistWindowPlan} from '../../core/v3/checklist-order.ts';
import {ARCHIVE_LIMIT,ARCHIVE_ROWS,archiveRestoreCommand,validateRestoreSelection,archiveImportCommand,archiveImportMappings,validateImportSelection} from '../../core/v3/content-archive.ts';
import type {ContentImage,RestoreSelection} from '../../core/v3/content-archive.ts';
import {statisticsAccumulator} from '../../core/v3/statistics.ts';
import type {CatalogRow} from '../../core/v3/contracts.ts';
import {weeklyAccumulator,reflowCommand,smartCommand,validateSmartQuery} from '../../core/v3/weekly-planning.ts';
import type {WeeklyQuery,Move,SmartQuery,Placement} from '../../core/v3/weekly-planning.ts';
import {invalidStatusBinding} from '../../core/v3/task-status.ts';
import {validateStatusConfig} from '../../core/v3/contracts.ts';
import type {StatusConfig} from '../../core/v3/contracts.ts';
import {emptyWorkflow,validateWorkflowRules,validateWorkflowState,workflowAccumulator,workflowCommand,validateWorkflowJournal,workflowCanUndo,workflowLogChanges,WORKFLOW_RUN_LIMIT} from '../../core/v3/workflow.ts';
import type {WorkflowJournal,WorkflowWorkspace,WorkflowOutcome,WorkflowPreview} from '../../core/v3/workflow.ts';
import type {WorkflowRule,RuleState} from '../../core/workflow.types.ts';
import {dayProjector,shiftDay} from '../../core/v3/planning.ts';
import {validateSearchText,validateSearchScope,taskSearchHit,catalogSearchHit,searchRank,commandTokens,SEARCH_LIMIT} from '../../core/v3/command-search.ts';
import type {SearchScope,SearchHit,SearchResult} from '../../core/v3/command-search.ts';
import {BASELINE_LIMIT,validateBaseline,planBaselineAccumulator,baselineComparison,periodBaselineComparison} from '../../core/v3/plan-baseline.ts';
import type {PlanBaseline,FrozenEstimate} from '../../core/v3/plan-baseline.ts';
import {reviewAccumulator,validateReviewQuery} from '../../core/v3/review.ts';
import {reviewTaskFact} from '../../core/v3/review-fact.ts';
import {reviewPrefix,reviewReady,reviewProgress,reviewRecord,readReviewTask} from './review-index.ts';
import type {ReviewRange} from '../../core/v3/review.ts';
import {goalProgressAccumulator} from '../../core/v3/goal-progress.ts';
import {dueReminder,reminderIdentity,dueHabitReminder,dueFollowup} from '../../core/v3/reminder-delivery.ts';
import {planningMatcher,validatePlanningQuery} from '../../core/v3/planning.ts';
import type {PlanningQuery} from '../../core/v3/planning.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {validateTaskQuery,compileBrowsePlan,BROWSE_BUDGET} from '../../core/v3/task-query.ts';
import type {TaskPageQuery} from '../../core/v3/task-query.ts';
export type {TaskPageQuery} from '../../core/v3/task-query.ts';
import {canonical,counter,exact,nextCounter,uuid,validateCommand,validateCommit,validateOperation,validateRow,instant,retiredKind} from '../../core/v3/contracts.ts';
import type {Bootstrap,Command,Commit,Cursor,DeviceId,EntityId,EntityRow,Operation,OperationId,Receipt,WorkspaceId,TaskFields,TaskRow,ListRow,ChecklistRow,SeriesRow,ReminderRow,FocusRow,CheckinRow,HabitRow,FieldRow,FieldValueRow,AttachmentRow,CalendarRow} from '../../core/v3/contracts.ts';
import {businessKey,requestedBusinessKey,focusNextStage} from '../../core/v3/life-domain.ts';
import {decide,relationshipError,entityReferences,commandTargets,multiEntityCommand} from '../../core/v3/task-domain.ts';
import type {RecordStore,RecordTransaction} from './record-store.ts';
import {advanceSnapshot,checkSnapshotManifest,checkSnapshotProgress,snapshotRows,snapshotMeta} from './snapshot-stage.ts';
import type {SnapshotProgress} from './snapshot-stage.ts';
import {validateStagedImage} from './snapshot-validation.ts';
import type {SnapshotManifest,SnapshotPage} from './transport.ts';
import {jsonBytes} from '../../core/v3/sync-budget.ts';
import {advanceFragment,checkFragmentManifest,checkFragmentProgress,fragmentMeta,fragmentRows,fragmentIds,fragmentRowKey,matchFragmentManifest,newFragment} from './fragment-stage.ts';
import type {FragmentManifest,FragmentProgress} from './fragment-stage.ts';
import type {CommitFragment} from './transport.ts';
import {activeImage,activeImageKey,retiredImageKey,imagePrefix,imagePrefixes,imageTransaction} from './image-generation.ts';
type Meta={format:5;cursor:Cursor;sequence:Cursor;viewVersion:Cursor;pendingCount:number};
export type PlanningToken={viewVersion:Cursor;query:PlanningQuery;taskAfter:EntityId|null;eventAfter:EntityId|null;tasksDone:boolean;eventsDone:boolean};
export type TaskPageToken={viewVersion:Cursor;anchor:EntityId;query:TaskPageQuery};
type Prediction=Pick<EntityRow,'id'|'kind'|'revision'>;
type Pending={operation:Operation;at:string;receipt:Receipt|null;blocked:string|null;predicted:Prediction[];beforeEdit:Partial<TaskFields>|null};
type IdentityRecord={operation:Operation;sequence:Cursor;source:'capture'};
type History={operation:Operation;at:string;receipt:Receipt|null;outcome:'confirmed'|'conflict';reason:string|null;beforeEdit:Partial<TaskFields>|null};
type Tail={operationId:OperationId;entityRevision:EntityRow['revision']};
type Identity={workspaceId:WorkspaceId;deviceId:DeviceId;generation:string};
function validateMeta(m:unknown,format:3|4|5):asserts m is Omit<Meta,'format'>&{format:3|4|5}{
 if(!exact(m,['format','cursor','sequence','viewVersion','pendingCount'])||m.format!==format)throw Error('unsupported V3 local format; preserve existing records');
 counter(m.cursor,'cursor');counter(m.sequence,'cursor');counter(m.viewVersion,'cursor');
 if(typeof m.pendingCount!=='number'||!Number.isSafeInteger(m.pendingCount)||m.pendingCount<0||BigInt(m.pendingCount)>BigInt(m.sequence as string))throw Error('invalid outbox count');
}
const meta=async(t:RecordTransaction):Promise<Meta>=>{
 const m=await get<Meta>(t,'meta');if(!m)throw Error('bootstrap required');validateMeta(m,5);return m;
};
const entries=async<T>(t:RecordTransaction,prefix:string)=> (await t.scan(prefix)).map(([k,v])=>[k,JSON.parse(v) as T] as const);
function checkReceipt(r:unknown,op:Operation):asserts r is Receipt{
 if(!exact(r,['workspaceId','deviceId','generation','operationId','status','cursor','reason','entityRevision'])||r.workspaceId!==op.workspaceId||r.deviceId!==op.deviceId||r.generation!==op.generation||r.operationId!==op.operationId||typeof r.status!=='string'||!['accepted','conflict','rejected'].includes(r.status)||(r.status==='accepted'?r.reason!==null:typeof r.reason!=='string'||!r.reason))throw Error('invalid receipt');
 counter(r.cursor,'cursor');
 if(r.status==='accepted')counter(r.entityRevision,'revision');else if(r.entityRevision!==null)throw Error('invalid rejection revision');
}
const observedFields=['title','notes','priority','listId','sectionId','parentId','tagIds','dependsOn','sortKey','start','deadline','durationMinutes','points','manualProgress','taskPeriod','executionHold','plan','stage','customStage','status','occurrence','completedAt','deletedAt'] as const;
type ObservedField=typeof observedFields[number]|'created';
type ObservedActivity={cursor:Cursor;revision:EntityRow['revision'];at:string;fields:ObservedField[]};
const observedPrefix=(id:EntityId)=>'observed-task:'+id+':';
async function observeTaskChange(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow,cursor:Cursor){
 const prefix=observedPrefix(row.id);
 if(row.kind==='task-tombstone'){for(const [k] of await t.scan(prefix,31))await t.remove(k);return}
 if(row.kind!=='task')return;
 const fields:ObservedField[]=old?.kind==='task'?observedFields.filter(f=>canonical(old[f]??null)!==canonical(row[f]??null)):['created'];
 if(!fields.length)return;
 // Only metadata; no duplicate historical title/notes or guessed actor. The
 // confirmed task's updatedAt is the authority's last-modified timestamp.
 const value:ObservedActivity={cursor,revision:row.revision,at:row.updatedAt,fields};
 await put(t,prefix+cursor.padStart(19,'0'),value);
 const recent=await t.scan(prefix,31);
 for(const [k] of recent.slice(0,Math.max(0,recent.length-30)))await t.remove(k);
}
function readObserved(raw:string):ObservedActivity{
 const value=JSON.parse(raw);
 if(!exact(value,['cursor','revision','at','fields'])||!instant(value.at)||!Array.isArray(value.fields)||value.fields.length<1||value.fields.length>observedFields.length||new Set(value.fields).size!==value.fields.length||!value.fields.every(f=>f==='created'||observedFields.includes(f)))throw Error('invalid observed task activity');
 counter(value.cursor,'cursor');counter(value.revision,'revision');return value as ObservedActivity;
}
async function requireEmpty(t:RecordTransaction){
 for(const prefix of ['confirmed:','view:','view-list:','view-child:','view-kind:','view-checkin:','view-auto-series:','view-focus:','view-active:','view-trash:','view-business:','view-search:','view-search-ready','view-search-progress','view-browse:','view-browse-ready','view-browse-progress','view-plan:','view-plan-ready','view-plan-progress','view-stat:','view-stat-ready','view-stat-progress',reviewPrefix,reviewReady,reviewProgress,taskFocusPrefix,taskFocusReady,taskFocusProgress,sessionRootPrefix,sessionPhasePrefix,sessionReady,sessionProgress,derivedVersion,derivedStageCount,aggregateState,aggregatePrefix,listAggregateState,listAggregatePrefix,partitionState,partitionPrefix,evidenceState,evidencePrefix,reviewPartitionState,reviewPartitionPrefix,'confirmed-business:','wallet:','outbox:','identity:','tail:','finished:','conflict:','conflict-resolution:','conflict-audit:','batch-lock:','history:','prediction:','workflow-config','workflow-run:','observed-task:','plan-baseline:','plan-baseline-count','project-goals','bundle-templates','project-archive:']){
  if((await t.scan(prefix,1)).length)throw Error('incomplete local workspace');
 }
}
function validateBeforeEdit(operation:Operation,value:unknown):asserts value is Partial<TaskFields>|null{
 if(value===null)return;
 const c=operation.command;if(c.type!=='task.edit')throw Error('invalid edit history');
 validateCommand({type:'task.edit',id:c.id,baseRevision:c.baseRevision,patch:value});
 if(!exact(value,Object.keys(value as Record<string,unknown>))||Object.keys(value as Record<string,unknown>).some(k=>!Object.hasOwn(c.patch,k)||(value as Record<string,unknown>)[k]===c.patch[k as keyof TaskFields]))throw Error('invalid edit history');
}
function checkPending(k:string,p:Pending,identity:Identity){
  if(!/^outbox:[0-9]{19}$/.test(k)||!exact(p,['operation','at','receipt','blocked','predicted','beforeEdit'])||!instant(p.at)||!Array.isArray(p.predicted)||p.blocked!==null&&typeof p.blocked!=='string')throw Error('invalid outbox record');
  validateOperation(p.operation);validateBeforeEdit(p.operation,p.beforeEdit);
  if(p.operation.workspaceId!==identity.workspaceId||p.operation.deviceId!==identity.deviceId||p.operation.generation!==identity.generation)throw Error('outbox scope mismatch');
  if(p.receipt)checkReceipt(p.receipt,p.operation);
  const targets=new Set(commandTargets(p.operation.command)),seen=new Set<EntityId>();
  if(p.predicted.length>1000)throw Error('invalid prediction count');
  for(const row of p.predicted){
   if(!exact(row,['id','kind','revision'])||typeof row.kind!=='string')throw Error('invalid prediction identity');
   uuid(row.id,'entity');counter(row.revision,'revision');
   if(!targets.has(row.id)||seen.has(row.id))throw Error('invalid prediction target');seen.add(row.id);
  }
}
async function checkedPending(t:RecordTransaction,identity:Identity,m:Meta){
 const pending=await entries<Pending>(t,'outbox:');
 if(pending.length!==m.pendingCount)throw Error('outbox count mismatch');
 for(const [k,p] of pending)checkPending(k,p,identity);
 return pending;
}
async function firstPending(t:RecordTransaction,identity:Identity,m:Meta){
 const pair=(await t.scan('outbox:',1))[0];
 if(!pair){if(m.pendingCount!==0)throw Error('outbox count mismatch');return null}
 if(m.pendingCount===0)throw Error('outbox count mismatch');
 const [k,raw]=pair,p=JSON.parse(raw) as Pending;checkPending(k,p,identity);return p;
}
const predictionKey=(operationId:OperationId,id:EntityId)=>'prediction:'+operationId+':'+id;
async function readPrediction(t:RecordTransaction,p:Pending,r:Prediction):Promise<EntityRow>{
 const row=await get<EntityRow>(t,predictionKey(p.operation.operationId,r.id));
 validateRow(row,p.operation.workspaceId);
 if(row.id!==r.id||row.kind!==r.kind||row.revision!==r.revision)throw Error('prediction evidence mismatch');
 return row;
}
 async function affectedStatusTasks(t:RecordTransaction,space:WorkspaceId,listId:EntityId,config:StatusConfig){
  const prefix='view-list:'+listId+':',affected:TaskRow[]=[];let after:string|undefined,examined=0;
  for(;;){
   const keys=await t.scan(prefix,201,after);
   for(const [k,raw] of keys.slice(0,200)){
    if(++examined>10000)return null;
    const row=await get<EntityRow>(t,key('view:',uuid(JSON.parse(raw),'entity')));validateRow(row,space);
    if(row.kind!=='task'||listIndex(row)!==k)throw Error('invalid status list index');
    if(invalidStatusBinding(row,config)){affected.push(row);if(affected.length>100)return null}
   }
   if(keys.length<=200)return affected;after=keys[199][0];
  }
 }
async function checklistTail(t:RecordTransaction,id:EntityId,space:WorkspaceId):Promise<string|null|undefined>{
 const prefix='view-child:'+id+':checklist:';let after:string|undefined,examined=0,last:readonly [string,string]|undefined;
 for(;;){
  const page=await t.scan(prefix,201,after);
  for(const pair of page.slice(0,200)){if(++examined>10000)return undefined;last=pair}
  if(page.length<=200)break;after=page[199][0];
 }
 if(!last)return null;
 const row=await get<EntityRow>(t,key('view:',uuid(JSON.parse(last[1]),'entity')));validateRow(row,space);
 if(row.kind!=='checklist'||row.taskId!==id||childIndex(row)!==last[0])throw Error('invalid checklist tail');
 return row.sortKey;
}
// Includes completed and deleted rows; never infer membership from a page.
async function sectionMembers(t:RecordTransaction,space:WorkspaceId,listId:EntityId,sectionId:EntityId,limit:number){
 const prefix='view-list:'+listId+':',members:TaskRow[]=[];
 let after:string|undefined,examined=0;
 for(;;){
  const page=await t.scan(prefix,201,after);
  for(const [k,raw] of page.slice(0,200)){
   if(++examined>10000)return undefined;
   const id=uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
   if(r.kind!=='task'||listIndex(r)!==k)throw Error('invalid list index');
   if(r.sectionId===sectionId){members.push(r);if(members.length>=limit)return members}
  }
  if(page.length<=200)return members;
  after=page[199][0];
 }
}
async function commandContext(t:RecordTransaction,c:Command,space:WorkspaceId){
 const found=new Map<EntityId,EntityRow>();
 const load=async(id:EntityId)=>{if(found.has(id))return found.get(id);const r=await get<EntityRow>(t,key('view:',id));if(r){validateRow(r,space);found.set(id,r)}return r};
 for(const id of commandTargets(c))await load(id);
 if(c.type==='template.create'||c.type==='template.edit'||c.type==='field.create')await load(c.listId);
 if(c.type==='template.create'||c.type==='template.edit'){const row=found.get(c.id),content=c.content===undefined&&row?.kind==='template'?row.content:c.content;for(const id of content?.tagIds??[])await load(id)}
 if(c.type==='template.instantiate'){const r=await load(c.templateId);if(r?.kind==='template'){await load(c.instance?.listId??r.listId);for(const id of r.content?.tagIds??[])await load(id)}}
 if(c.type==='field-value.create'){await load(c.fieldId);await load(c.taskId)}
 if(c.type==='field-value.edit'){const r=found.get(c.id);if(r?.kind==='field-value'){await load(r.fieldId);await load(r.taskId)}}
 if(c.type==='smart-list.create'||c.type==='smart-list.edit'){if(c.filter.listId)await load(c.filter.listId);if(c.filter.tagId)await load(c.filter.tagId)}
 if(c.type==='attachment.create')await load(c.taskId);
 if(c.type==='attachment.archive'){const r=found.get(c.id);if(r?.kind==='attachment')await load(r.taskId)}
 if(c.type==='task.create'||c.type==='section.create'||c.type==='series.create'||c.type==='series.edit')await load(c.listId);
 if(c.type==='task.create'&&c.parent)await load(c.parent.id);
 if(c.type==='task.create'&&c.initial?.sectionId)await load(c.initial.sectionId);
 if(c.type==='task.create')for(const id of [...(c.initial?.tagIds??[]),...(c.initial?.dependsOn??[])])await load(id);
 if(c.type==='habit.checkin')await load(c.habitId);
 if(c.type==='habit.correct'||c.type==='habit.increment'||c.type==='habit.logAdjust'){const r=found.get(c.id);if(r?.kind==='checkin')await load(r.habitId)}
 const loadFocusTask=async(id:EntityId)=>{const row=await load(id);if(row?.kind==='task')for(const dep of row.dependsOn)await load(dep)};
 if(c.type==='focus.start'){if(c.habitBinding)await load(c.habitBinding.habitId);if(c.taskId)await loadFocusTask(c.taskId);for(const m of c.queuePlan?.members??[])await loadFocusTask(m.taskId)}
 if(c.type==='focus.advance'){const row=found.get(c.id);if(row?.kind==='focus'&&row.taskId)await loadFocusTask(row.taskId);if(row?.kind==='focus'&&row.queuePlan&&row.cycle&&row.cycle.round<row.cycle.rounds)await loadFocusTask(row.queuePlan.members[row.cycle.round].taskId)}

 if(c.type==='series.materialize'){const r=await load(c.seriesId);if(r?.kind==='series')await load(r.listId)}
 if(c.type==='series.advance'){const task=found.get(c.id);if(task?.kind==='task'&&task.occurrence){const r=await load(task.occurrence.seriesId);if(r?.kind==='series')await load(r.listId);for(const id of task.dependsOn)await load(id)}}
 if(c.type==='reward.redeem')await load(c.rewardId);
 if(c.type==='list.organize'&&c.folderId)await load(c.folderId);
 if(c.type==='checklist.append'||c.type==='checklist.delete'||c.type==='checklist.create'||c.type==='reminder.create')await load(c.taskId);
 if(c.type==='checklist.edit'||c.type==='reminder.edit'){const r=found.get(c.id);if(r?.kind==='checklist'||r?.kind==='reminder')await load(r.taskId)}
 if(c.type==='task.complete'||c.type==='task.completeBatch')for(const id of commandTargets(c)){
  const r=found.get(id);if(r?.kind==='task')for(const d of r.dependsOn)await load(d);
 }
 if(c.type==='task.stage'){const r=found.get(c.id);if(r?.kind==='task')await load(r.listId)}
 if(c.type==='task.organize'){
  for(const id of [c.listId,...(c.sectionId?[c.sectionId]:[]),...c.tagIds])await load(id);
  const queue=[...(c.parentId?[c.parentId]:[]),...c.dependsOn],seen=new Set<EntityId>([c.id]);
  for(let i=0;i<queue.length;i++){const id=queue[i];if(seen.has(id))continue;seen.add(id);const r=await load(id);if(r?.kind==='task')queue.push(...(r.parentId?[r.parentId]:[]),...r.dependsOn)}
 }
 const business=new Map<string,EntityRow>(),k=c.type==='focus.advance'&&c.credit?'checkin:'+c.credit.habitId+':'+c.credit.day:c.type==='focus.finishHabit'?'checkin:'+c.habitId+':'+c.day:requestedBusinessKey(c,id=>found.get(id));
 if(k){const id=await get<EntityId>(t,'view-business:'+k);if(id){const r=await load(id);if(!r||businessKey(r)!==k)throw Error('invalid business index');business.set(k,r)}}
 let listMembers:EntityId[]|undefined;
 if(c.type==='section.delete'||c.type==='section.migrateDelete'){
  const section=found.get(c.id);
  if(section?.kind==='section')listMembers=(await sectionMembers(t,space,section.listId,section.id,c.type==='section.delete'?1:101))?.map(r=>r.id);
 }
 if(c.type==='list.statusConfig'){listMembers=(await affectedStatusTasks(t,space,c.id,c.config))?.map(r=>r.id)}
 if(c.type==='checklist.reorderWindow'){
  const prefix='view-child:'+c.id+':checklist:',left=c.left?found.get(c.left.id):null;
  const after=left?childIndex(left):undefined;
  if(!c.left||after?.startsWith(prefix)){
   const scanned=await t.scan(prefix,51,after??undefined);
   const right=c.right?found.get(c.right.id):null;
   const rightKey=right?childIndex(right):null;
   const boundary=scanned.findIndex(([k])=>k===rightKey);
   if(c.right?boundary>=0:scanned.length<=50){
    listMembers=[];
    for(const [k,raw] of c.right?scanned.slice(0,boundary):scanned){
     const id=uuid(JSON.parse(raw),'entity'),r=await load(id);if(!r||childIndex(r)!==k)throw Error('invalid checklist window index');listMembers.push(id);
    }
   }
  }
 }
 if(c.type==='list.reorder'){
  const prefix='view-active:'+c.id+':';
  listMembers=[];
  for(const [k,raw] of await t.scan(prefix,101)){
   const id=uuid(JSON.parse(raw),'entity'),r=await load(id);
   if(!r||lifecycleIndex(r)!==k)throw Error('invalid active index');listMembers.push(id);
  }
 }
 return {found,business,listMembers,tailRank:c.type==='checklist.append'?await checklistTail(t,c.taskId,space):undefined,balance:c.type==='reward.redeem'?await wallet(t):0};
}
// Plan against a transaction-local overlay. Nothing is written to the
// durable projection until every member has succeeded, including on replay.
async function planCommand(t:RecordTransaction,c:Command,space:WorkspaceId,at:string,device:DeviceId){
 const leaf=async(tx:RecordTransaction,command:Command)=>{
  const {found,business,balance,listMembers,tailRank}=await commandContext(tx,command,space);
  return {decision:decide(command,space,id=>found.get(id),at,device,k=>business.get(k),balance,listMembers,tailRank),original:found.get(command.id)};
 };
 if(c.type!=='transaction.apply')return leaf(t,c);
 const writes=new Map<string,string|undefined>(),rows:EntityRow[]=[];
 const overlay:RecordTransaction={
  async get(k){return writes.has(k)?writes.get(k):t.get(k)},
  async put(k,v){writes.set(k,v)},
  async remove(k){writes.set(k,undefined)},
  async scan(){throw Error('unbounded transaction member')}
 };
 const original=await get<EntityRow>(t,key('view:',c.id));
 for(const member of c.commands){
  const {decision}=await leaf(overlay,member);
  if(decision.status!=='accepted')return {decision,original};
  for(const row of decision.rows){
   if(row.id!==member.id)throw Error('unexpected transaction target');
   await writeView(overlay,row);rows.push(row);
  }
 }
 return {decision:{status:'accepted' as const,rows},original};
}
async function rebuild(t:RecordTransaction,identity:Identity,m:Meta,changed:EntityId[]=[],incremental=false){
 return replayChecked(t,identity,m,await checkedPending(t,identity,m),changed,incremental);
}
async function hasFocusRepairRisk(t:RecordTransaction,ids:Set<EntityId>){
 // Empty marker families cost one bounded probe, not one read per edit.
 for(const prefix of [listAggregatePrefix+'seen:',evidencePrefix+'seen:',evidencePrefix+'sample-owner:']){
  if(ids.size>1&&!(await t.scan(prefix,1)).length)continue;
  for(const id of ids)if(await t.get(prefix+id)!==undefined)return true;
 }
 return false;
}
// Only reuse a validated queue inside the transaction that read it.
async function replayChecked(t:RecordTransaction,identity:Identity,m:Meta,all:Awaited<ReturnType<typeof checkedPending>>,changed:EntityId[],incremental:boolean,receiptTarget?:EntityId){
 // Deliberately narrow proof: task.edit only reads its own row, modifies
 // title/notes/priority, and does not mutate any shared business invariant.
 // If even one other command is present, use the full replay oracle.
 // Include settled receipts even if their target was absent from this frame.
 const affectedIds=new Set(changed);
 if(receiptTarget!==undefined)affectedIds.add(receiptTarget);
 let isolated=incremental&&all.every(([,p])=>p.operation.command.type==='task.edit');
 if(isolated)for(const [,p] of all)if(p.receipt?.status==='accepted'&&BigInt(p.receipt.cursor)<=BigInt(m.cursor))affectedIds.add(p.operation.command.id);
 // Full replay briefly removes predicted owners. P1/P3 can queue repairs
 // even during fill, before the task itself reaches the fill cursor.
 if(isolated){
  const omitted=new Set<EntityId>();
  for(const [,p] of all)if(!affectedIds.has(p.operation.command.id))for(const row of p.predicted)omitted.add(row.id);
  if(omitted.size)isolated=!await hasFocusRepairRisk(t,omitted);
 }
 const pending=isolated?all.filter(([,p])=>affectedIds.has(p.operation.command.id)):all;

 // Only the affected entities are reconstructed, not the entire workspace.
 const affected=new Set<EntityId>(changed);
 for(const [,p] of pending)for(const row of p.predicted)affected.add(row.id);
 for(const id of affected)await removeView(t,id);
 for(const id of affected){const confirmed=await get<EntityRow>(t,key('confirmed:',id));if(confirmed)await writeView(t,confirmed)}
 const blocked=new Set<EntityId>(),unavailable=new Set<EntityId>();
 for(const [k,p] of pending){
  const o=p.operation,c=o.command;
  if(p.receipt?.status==='accepted'&&BigInt(p.receipt.cursor)<=BigInt(m.cursor)){
   const row=await get<EntityRow>(t,key('confirmed:',c.id));
   if(!row||p.receipt.entityRevision===null||BigInt(row.revision)<BigInt(p.receipt.entityRevision))throw Error('receipt not represented in confirmed state');
   if(multiEntityCommand(c)){
    for(const r of p.predicted){const actual=await get<EntityRow>(t,key('confirmed:',r.id));if(!actual||(actual.kind!==r.kind&&retiredKind(actual.kind)!==r.kind)||BigInt(actual.revision)<BigInt(r.revision))throw Error('incomplete batch confirmation')}
    for(const id of commandTargets(c))await t.remove(key('batch-lock:',id));
   }
   for(const r of p.predicted){await readPrediction(t,p,r);await t.remove(predictionKey(o.operationId,r.id))}
   const tail=await get<Tail>(t,key('tail:',c.id));if(tail?.operationId===o.operationId)await t.remove(key('tail:',c.id));
   await t.remove(k);m.pendingCount--;await put(t,key('finished:',o.operationId),p.receipt);await put(t,'history:'+k.slice(7),{operation:o,at:p.at,receipt:p.receipt,outcome:'confirmed',reason:null,beforeEdit:p.beforeEdit} satisfies History);continue;
  }
  if(p.receipt&&p.receipt.status!=='accepted'||p.blocked!==null||commandTargets(c).some(id=>blocked.has(id))||c.type==='task.create'&&blocked.has(c.listId)){
   p.blocked=p.blocked??p.receipt?.reason??'predecessor-conflict';for(const id of commandTargets(c))blocked.add(id);await put(t,k,p);continue;
  }
  if(commandTargets(c).some(id=>unavailable.has(id))||c.type==='task.create'&&unavailable.has(c.listId)){for(const id of commandTargets(c))unavailable.add(id);continue}
  // Already committed but not yet confirmed: keep the original optimistic intent.
  const {decision:d}=await planCommand(t,c,identity.workspaceId,p.at,identity.deviceId);
  // Do not block a sent request merely because its corresponding frame arrived
  // before its receipt. Keep immutable operation available for idempotent retry.
  if(d.status!=='accepted'){for(const id of commandTargets(c))unavailable.add(id);continue}
  for(const r of d.rows)await writeView(t,r);
 }
}
export function createV3Repository(store:RecordStore,identity:Identity,policy:{projection?:'full'|'incremental'}={}){
 const incremental=policy.projection!=='full';
 const {workspaceId:space,deviceId:device,generation}=identity;
 uuid(space,'workspace');uuid(device,'device');counter(generation,'revision');
 const scope=canonical([space,device,generation]);
 // Small, disposable query hints. Keyed by view version and exact query.
 const searchHints=new Map<string,SearchAdaptive>();
 function searchHint(version:Cursor,text:string){
  const k=canonical([version,text]);let h=searchHints.get(k);
  if(h){searchHints.delete(k);searchHints.set(k,h);return h}
  h=new SearchAdaptive();if(searchHints.size>=16)searchHints.delete(searchHints.keys().next().value!);searchHints.set(k,h);return h;
 }

 const readRaw=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>store.transact(scope,'readonly',fn);
 const writeRaw=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>store.transact(scope,'readwrite',fn);
 const read=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>readRaw(async t=>fn(guardDerivedRead(imageTransaction(t,await activeImage(t)))));
 const write=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>writeRaw(async t=>fn(await guardDerivedWrite(imageTransaction(t,await activeImage(t)))));
 // At most one retired image. Reclaim it in bounded transactions, never
 // delete the current image or a candidate in use. Failure is resumable.
 async function collectRetired(maxBatches=Infinity){
  for(let batch=0;batch<maxBatches;batch++){
   const more=await writeRaw(async t=>{
    const raw=await t.get(retiredImageKey);if(raw===undefined)return false;
    const id:unknown=JSON.parse(raw),active=await activeImage(t);
    if(id===null?active===null:uuid(id,'retired image')===active)throw Error('cannot reclaim active image');
    const p=await readSnapshot(t);if(id!==null&&p?.snapshotId===id)throw Error('cannot reclaim staged image');
    for(const prefix of id===null?imagePrefixes:[imagePrefix(id as string)]){
     const rows=await t.scan(prefix,100);
     if(rows.length){for(const [k] of rows)await t.remove(k);return true}
    }
    await t.remove(retiredImageKey);return false;
   });
   if(!more)return;
  }
 }
 const bestEffortCollect=async(maxBatches=Infinity)=>{try{await collectRetired(maxBatches)}catch{/* durable marker retained; next snapshot must reclaim */}};
 // One small opportunistic pass on session open or sync, even offline.
 const maintainLocalImages=async()=>{
  try{if(await readRaw(t=>t.get(retiredImageKey))!==undefined)await bestEffortCollect(4)}catch{/* maintenance must not prevent opening live state */}
 };

 async function bootstrap(b:Bootstrap){
  await collectRetired();
  await writeRaw(async raw=>{
   const t=imageTransaction(raw,await activeImage(raw));
   if(!exact(b,['workspaceId','cursor','rows'])||b.workspaceId!==space||!Array.isArray(b.rows))throw Error('invalid bootstrap');
   const rows=new Map<EntityId,EntityRow>();
   for(const r of b.rows){validateRow(r,space);if(rows.has(r.id))throw Error('duplicate bootstrap row');rows.set(r.id,r)}
   await applyBootstrap(t,counter(b.cursor,'cursor'),rows);await clearFragment(t);
   const p=await readSnapshot(raw);if(p){await retireCandidate(raw,p);await clearLegacySnapshot(raw)}
  });
  await bestEffortCollect();
 }
 async function validateBootstrap(t:RecordTransaction,cursor:Cursor,rows:Map<EntityId,EntityRow>){
   const chainDone=new Set<EntityId>();
   for(const r of rows.values()){
    if(r.kind!=='task'||r.occurrence?.mode!=='completion')continue;
    const path=new Set<EntityId>();let current:EntityRow|undefined=r;
    while(current?.kind==='task'&&current.occurrence?.mode==='completion'&&!chainDone.has(current.id)){
     if(path.has(current.id))throw Error('occurrence chain cycle');
     path.add(current.id);current=current.occurrence.previousId?rows.get(current.occurrence.previousId):undefined;
    }
    for(const id of path)chainDone.add(id);
   }
   const unique=new Set<string>();for(const r of rows.values()){const k=businessKey(r);if(k){if(unique.has(k))throw Error('duplicate business identity');unique.add(k)}}
   const visited=new Set<EntityId>();for(const r of rows.values()){const issue=relationshipError(r,id=>rows.get(id),visited);if(issue)throw Error(issue)}
   return validatePriorImage(t,cursor,rows.size,async id=>rows.get(id));
 }
 async function validatePriorImage(t:RecordTransaction,cursor:Cursor,size:number,lookup:(id:EntityId)=>Promise<EntityRow|undefined>){
   const raw=await t.get('meta'),old=raw===undefined?null:await meta(t);
   if(!old)await requireEmpty(t);
   if(old&&BigInt(cursor)<BigInt(old.cursor))throw Error('stale bootstrap');
   let after:string|undefined,count=0;const retired:EntityRow[]=[];
   for(;;){
    const page=await t.scan('confirmed:',100,after);
    for(const [,raw] of page){
     const r:unknown=JSON.parse(raw);validateRow(r,space);count++;
     const n=await lookup(r.id);
     if(old&&cursor===old.cursor&&canonical(n??null)!==canonical(r))throw Error('divergent bootstrap');
     if(!n||(n.kind!==r.kind&&retiredKind(n.kind)!==r.kind)||BigInt(n.revision)<BigInt(r.revision)||n.revision===r.revision&&canonical(n)!==canonical(r))throw Error('bootstrap loses confirmed data');
     checkImmutable(r,n,true);
     if(retiredKind(n.kind)===r.kind&&(r.kind==='reminder'||r.kind==='field-value')&&(await lookup(r.taskId))?.kind!=='task-tombstone')throw Error('child retirement requires parent retirement');
     if(n.kind==='task-tombstone'&&r.kind==='task')retired.push(n);
    }
    if(page.length<100)break;after=page.at(-1)![0];
   }
   if(old&&cursor===old.cursor&&count!==size)throw Error('divergent bootstrap');
   return {old,retired};
 }
 async function finishBootstrap(t:RecordTransaction,cursor:Cursor,old:Meta|null,retired:EntityRow[]){
   for(const r of retired)await observeTaskChange(t,undefined,r,cursor);
   const m:Meta={format:5,cursor,sequence:old?.sequence??counter('0','cursor'),viewVersion:nextCounter(old?.viewVersion??counter('0','cursor'),'cursor'),pendingCount:old?.pendingCount??0};await rebuild(t,identity,m);await put(t,'meta',m);
 }
 async function applyBootstrap(t:RecordTransaction,cursor:Cursor,rows:Map<EntityId,EntityRow>){
   const {old,retired}=await validateBootstrap(t,cursor,rows);
   for(const [k] of await t.scan('confirmed:'))await t.remove(k);
   for(const [k] of await t.scan('view:'))await t.remove(k);
   for(const prefix of ['view-list:','view-child:','view-kind:','view-checkin:','view-auto-series:','view-focus:','view-active:','view-trash:','view-business:','view-search:','view-search-ready','view-search-progress','view-browse:','view-browse-ready','view-browse-progress','view-plan:','view-plan-ready','view-plan-progress','view-stat:','view-stat-ready','view-stat-progress',reviewPrefix,reviewReady,reviewProgress,taskFocusPrefix,taskFocusReady,taskFocusProgress,sessionRootPrefix,sessionPhasePrefix,sessionReady,sessionProgress,derivedVersion,derivedStageCount,aggregateState,aggregatePrefix,listAggregateState,listAggregatePrefix,partitionState,partitionPrefix,evidenceState,evidencePrefix,reviewPartitionState,reviewPartitionPrefix,'confirmed-business:'])for(const [k] of await t.scan(prefix))await t.remove(k);
   await put(t,'wallet:balance',0);
   await put(t,aggregateState,newAggregateState(nextCounter(old?.viewVersion??counter('0','cursor'),'cursor'),'ready'));
   for(const r of rows.values()){await put(t,key('confirmed:',r.id),r);await updateBusiness(t,'confirmed-business:',undefined,r);await writeView(t,r)}
   await finishBootstrap(t,cursor,old,retired);await put(t,derivedVersion,(await meta(t)).viewVersion);await put(t,searchReady,1);await put(t,browseReady,1);await put(t,planningReady,1);await put(t,statisticsReady,1);await put(t,reviewReady,1);await put(t,taskFocusReady,1);await put(t,sessionReady,1);
 }
 async function readSnapshot(t:RecordTransaction):Promise<SnapshotProgress|null>{
  const p=await get<unknown>(t,snapshotMeta);
  if(p===undefined){if((await t.scan(snapshotRows,1)).length)throw Error('orphan snapshot stage');return null}
  checkSnapshotProgress(p,space);return p;
 }
 async function clearLegacySnapshot(t:RecordTransaction){
  let after:string|undefined;
  for(;;){const batch=await t.scan(snapshotRows,100,after);for(const [k] of batch)await t.remove(k);if(batch.length<100)break;after=batch.at(-1)![0]}
 }
 async function matchSnapshot(t:RecordTransaction,expected:SnapshotProgress){
  const current=await readSnapshot(t);if(!current||canonical(current)!==canonical(expected))throw Error('snapshot stage changed');return current;
 }
 async function retireCandidate(t:RecordTransaction,p:SnapshotProgress){
  if(await t.get(retiredImageKey)!==undefined||await activeImage(t)===p.snapshotId)throw Error('invalid retired image state');
  await put(t,retiredImageKey,p.snapshotId);await t.remove(snapshotMeta);
 }
 const snapshotProgress=async()=>{
  await collectRetired();
  // Older pre-release staging stored only flat rows. Restart that download,
  // without touching any live state or accepted operation.
  return writeRaw(async t=>{
   const p=await readSnapshot(t);if(p&&await imageTransaction(t,p.snapshotId).get('wallet:balance')===undefined){
    if((await t.scan(imagePrefix(p.snapshotId),1)).length||p.count>0&&!(await t.scan(snapshotRows,1)).length)throw Error('invalid snapshot image');
    await clearLegacySnapshot(t);await t.remove(snapshotMeta);return null
   }
   return p;
  });
 };
 const beginSnapshot=async(m:SnapshotManifest)=>{
  await collectRetired();
  return writeRaw(async t=>{
   checkSnapshotManifest(m,space,counter('0','cursor'));
   if(await readSnapshot(t)||await activeImage(t)===m.snapshotId||await t.get(retiredImageKey)!==undefined||(await t.scan(imagePrefix(m.snapshotId),1)).length)throw Error('snapshot stage already exists');
   const raw=await t.get('meta');if(raw!==undefined&&BigInt(m.cursor)<BigInt((await meta(t)).cursor))throw Error('stale snapshot');
   const p:SnapshotProgress={...m,count:0,bytes:0,afterId:null,complete:false};
   await put(imageTransaction(t,m.snapshotId),'wallet:balance',0);await put(imageTransaction(t,m.snapshotId),searchReady,1);await put(imageTransaction(t,m.snapshotId),browseReady,1);await put(imageTransaction(t,m.snapshotId),planningReady,1);await put(imageTransaction(t,m.snapshotId),statisticsReady,1);await put(imageTransaction(t,m.snapshotId),reviewReady,1);await put(imageTransaction(t,m.snapshotId),taskFocusReady,1);await put(imageTransaction(t,m.snapshotId),sessionReady,1);await put(imageTransaction(t,m.snapshotId),derivedStageCount,0);await put(t,snapshotMeta,p);return p;
  });
 };
 const appendSnapshot=(expected:SnapshotProgress,page:SnapshotPage)=>writeRaw(async t=>{
  const current=await matchSnapshot(t,expected),next=advanceSnapshot(current,page),candidate=imageTransaction(t,current.snapshotId);
  if(page.status!=='ok'||current.complete&&page.rows.length)throw Error('invalid snapshot append');
  for(const row of page.rows){
   const k=key('confirmed:',row.id);if(await candidate.get(k)!==undefined)throw Error('duplicate staged row');
   await put(candidate,k,row);await updateBusiness(candidate,'confirmed-business:',undefined,row);await writeView(candidate,row);
  }
  if(await candidate.get(derivedStageCount)===JSON.stringify(current.count))await put(candidate,derivedStageCount,next.count);else await candidate.remove(derivedStageCount);
  await put(t,snapshotMeta,next);return next;
 });
 const discardSnapshot=async(expected:SnapshotProgress)=>{
  await collectRetired();await writeRaw(async t=>{await matchSnapshot(t,expected);await retireCandidate(t,expected);await clearLegacySnapshot(t)});await bestEffortCollect();
 };
 const publishSnapshot=async(expected:SnapshotProgress)=>{
  await writeRaw(async t=>{
   const p=await matchSnapshot(t,expected);if(!p.complete)throw Error('incomplete snapshot stage');
   const prior=await activeImage(t);if(prior===p.snapshotId||await t.get(retiredImageKey)!==undefined)throw Error('invalid image publication');
   const candidate=imageTransaction(t,p.snapshotId);
   await validateStagedImage(candidate,p);
   const lookup=async(id:EntityId)=>{
    const r=await get<EntityRow>(candidate,key('confirmed:',id));if(r){validateRow(r,space);if(r.id!==id)throw Error('invalid staged entity')}return r;
   };
   const {old,retired}=await validatePriorImage(imageTransaction(t,prior),p.cursor,p.count,lookup);
   // Shared history, outbox and identities are not copied. Rebase them in
   // the same transaction as the pointer and synchronization cursor.
   await finishBootstrap(candidate,p.cursor,old,retired);
   if(await candidate.get(derivedStageCount)!==JSON.stringify(p.count))await invalidateDerived(candidate);
   await candidate.remove(derivedStageCount);await put(candidate,derivedVersion,(await meta(candidate)).viewVersion);await clearFragment(t);
   await put(t,activeImageKey,p.snapshotId);await put(t,retiredImageKey,prior);await t.remove(snapshotMeta);
  });
  await bestEffortCollect();
 };
 async function execute(operationId:OperationId,command:Command,at:string,source:'application'|'capture'='application',expectedView?:Cursor){
  const snapshot=structuredClone(command);
  return write(t=>stage(t,operationId,snapshot,at,source,expectedView));
 }
 async function stage(t:RecordTransaction,operationId:OperationId,command:Command,at:string,source:'application'|'capture'='application',expectedView?:Cursor){
   const m=await meta(t);uuid(operationId,'operation');validateCommand(command);
   if(expectedView!==undefined&&source!=='capture'&&counter(expectedView,'cursor')!==m.viewVersion)throw Error('view-changed');
   if(source!=='application'&&source!=='capture')throw Error('invalid operation source');
   const existing=await get<IdentityRecord|true>(t,key('identity:',operationId));
   if(existing!==undefined){
    if(source!=='capture')throw Error('operation identity already used');
    if(existing===true||!exact(existing,['operation','sequence','source'])||existing.source!==source)throw Error('operation identity already used');
    validateOperation(existing.operation);counter(existing.sequence,'cursor');
    if(existing.operation.workspaceId!==space||existing.operation.deviceId!==device||existing.operation.generation!==generation||existing.operation.operationId!==operationId||canonical(existing.operation.command)!==canonical(command))throw Error('operation identity already used');
    const p=await get<Pending>(t,key('outbox:',existing.sequence.padStart(19,'0'))),conflict=await get<Pending>(t,key('conflict:',operationId)),finished=await get<Receipt>(t,key('finished:',operationId));
    if(p&&canonical(p.operation)!==canonical(existing.operation)||conflict&&canonical(conflict.operation)!==canonical(existing.operation)||!p&&!conflict&&!finished)throw Error('operation evidence missing or mismatched');
    if(finished)checkReceipt(finished,existing.operation);
    return existing.operation;
   }
   if(expectedView!==undefined&&source==='capture'&&counter(expectedView,'cursor')!==m.viewVersion)throw Error('view-changed');
   for(const id of commandTargets(command)){
    if(await t.get(key('batch-lock:',id))!==undefined)throw Error('batch participant locked');
    if((multiEntityCommand(command)||command.type==='task.undoEdit')&&await t.get(key('tail:',id))!==undefined)throw Error('batch requires confirmed inputs');
   }
   const predecessor=await get<Tail>(t,key('tail:',command.id))??null;
   // A stale local edit is a domain conflict, not a malformed transport envelope.
   if(predecessor&&'baseRevision' in command&&command.baseRevision!==predecessor.entityRevision)throw Error('revision-conflict');
   const operation:Operation={protocolVersion:1,...identity,operationId,predecessor,command:structuredClone(command)};
   validateOperation(operation);
   const {decision:d,original}=await planCommand(t,command,space,at,device);
   if(d.status!=='accepted')throw Error(d.reason);
   m.sequence=nextCounter(m.sequence,'cursor');m.pendingCount++;if(!Number.isSafeInteger(m.pendingCount))throw Error('outbox count exhausted');
   let beforeEdit:Partial<TaskFields>|null=null;
   if(command.type==='task.edit'&&original?.kind==='task'){
    const changed=Object.keys(command.patch).filter(k=>original[k as keyof TaskFields]!==command.patch[k as keyof TaskFields]);
    if(changed.length)beforeEdit=Object.fromEntries(changed.map(k=>[k,original[k as keyof TaskFields]]));
   }
   const p:Pending={operation,at,receipt:null,blocked:null,predicted:d.rows.map(({id,kind,revision})=>({id,kind,revision})),beforeEdit};
   for(const row of d.rows)await put(t,predictionKey(operationId,row.id),row);
   await put(t,key('outbox:',m.sequence.padStart(19,'0')),p);
   const projected=d.rows.find(r=>r.id===command.id)??original;
   if(!projected)throw Error('missing projected entity');
   await put(t,key('tail:',command.id),{operationId,entityRevision:projected.revision});
   if(multiEntityCommand(command))for(const id of commandTargets(command))await put(t,key('batch-lock:',id),operationId);
   await put(t,key('identity:',operationId),source==='capture'?({operation,sequence:m.sequence,source} satisfies IdentityRecord):true);
   for(const r of d.rows)await writeView(t,r);
   m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
   return operation;
 }
 async function nextPush(){
  return read(async t=>{
   const m=await meta(t),first=await firstPending(t,identity,m);
   // Preserve causal order. A conflict blocks its dependants and subsequent
   // operations until explicitly resolved, rather than silently skipping it.
   return first&&!first.receipt&&!first.blocked?first.operation:null;
  });
 }
 async function receiveReceipt(receipt:Receipt){
  return write(async t=>{
   const m=await meta(t),pending=await checkedPending(t,identity,m);
   const pair=pending.find(([,p])=>p.operation.operationId===receipt.operationId);
   if(!pair){const old=await get<Receipt>(t,key('finished:',receipt.operationId));if(old&&canonical(old)===canonical(receipt))return;throw Error('unknown receipt')}
   const [k,p]=pair;
   if(k!==pending[0][0])throw Error('out-of-order receipt');
   checkReceipt(receipt,p.operation);
   if(p.receipt&&canonical(p.receipt)!==canonical(receipt))throw Error('receipt changed');
   p.receipt=receipt;
   if(receipt.status!=='accepted')p.blocked=receipt.reason;
   await put(t,k,p);
   // Only this key changed. Re-read its serialized value to detach the caller's
   // receipt and revalidate the write without fetching the unchanged tail.
   const head=await get<Pending>(t,k);
   if(!head)throw Error('outbox count mismatch');
   checkPending(k,head,identity);
   pending[0]=[k,head];
   // Select the receipt chain without inventing a changed row for a no-op.
   await replayChecked(t,identity,m,pending,[],incremental,head.operation.command.id);
   m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
  });
 }
 async function readFragment(t:RecordTransaction):Promise<FragmentProgress|null>{
  const p=await get<unknown>(t,fragmentMeta);if(p===undefined)return null;
  checkFragmentProgress(p,space);return p;
 }
 async function clearFragment(t:RecordTransaction){
  const p=await readFragment(t);if(!p)return;
  // Exactly one bounded frame per workspace/device; delete only its staging
  // keys, within the same transaction that applies the authoritative image.
  for(let offset=0;offset<p.offset;offset++)await t.remove(fragmentRowKey(offset));
  for(const [k] of await t.scan(fragmentIds,1001))await t.remove(k);
  await t.remove(fragmentMeta);
 }
 async function matchProgress(t:RecordTransaction,expected:FragmentProgress){
  const p=await readFragment(t);if(!p||canonical(p)!==canonical(expected)||p.from!==(await meta(t)).cursor)throw Error('fragment stage changed');return p;
 }
 const beginFragment=(manifest:FragmentManifest)=>write(async t=>{
  const m=await meta(t);checkFragmentManifest(manifest,m.cursor);
  const current=await readFragment(t);
  if(current){
   matchFragmentManifest(current,manifest);
   if(current.head===manifest.head)return current;
   const next={...current,head:manifest.head};await put(t,fragmentMeta,next);return next;
  }
  if((await t.scan(fragmentRows,1)).length||(await t.scan(fragmentIds,1)).length)throw Error('orphan fragment stage');
  const p=newFragment(space,manifest);await put(t,fragmentMeta,p);return p;
 });
 const appendFragment=(expected:FragmentProgress,page:CommitFragment)=>write(async t=>{
  const current=await matchProgress(t,expected),next=advanceFragment(current,page);
  if(page.status!=='ok')throw Error('invalid commit fragment');
  for(let i=0;i<page.changes.length;i++){
   const row=page.changes[i],offset=current.offset+i,k=fragmentRowKey(offset),idKey=fragmentIds+row.id;
   if(await t.get(k)!==undefined||await t.get(idKey)!==undefined)throw Error('duplicate change');
   await put(t,k,row);await put(t,idKey,offset);
  }
  await put(t,fragmentMeta,next);return next;
 });
 const stagedCommit=(expected:FragmentProgress)=>read(async t=>{
  const p=await matchProgress(t,expected);if(p.offset!==p.total)throw Error('incomplete fragment stage');
  const changes:EntityRow[]=[];let bytes=newFragment(space,{...p,status:'fragment-required'}).bytes;
  // Read the exact offsets in order, not an unbounded scan of raw records.
  for(let offset=0;offset<p.total;offset++){
   const row=await get<unknown>(t,fragmentRowKey(offset));validateRow(row,space);
   if(await get<number>(t,fragmentIds+row.id)!==offset)throw Error('invalid staged change identity');
   changes.push(row);bytes+=jsonBytes(row)+(offset?1:0);
   if(bytes>p.bytes)throw Error('fragment stage exceeds manifest');
  }
  if(bytes!==p.bytes)throw Error('fragment stage mismatch');
  const frame={workspaceId:space,from:p.from,to:p.to,changes};validateCommit(frame,space,p.from);return frame;
 });
 async function receiveCommit(commit:Commit){
  return write(async t=>{
   const m=await meta(t);validateCommit(commit,space,m.cursor);
   const rows=new Map(commit.changes.map(r=>[r.id,r]));
   for(const row of commit.changes){
    const old=await get<EntityRow>(t,key('confirmed:',row.id));
    if(row.kind==='task-tombstone'){
     if(old?.kind!=='task'||old.status!=='deleted'||old.occurrence!==null||row.revision!==nextCounter(old.revision,'revision'))throw Error('invalid task retirement');
    }else if(retiredKind(row.kind)){
     if(!old||retiredKind(row.kind)!==old.kind||row.revision!==nextCounter(old.revision,'revision'))throw Error('invalid child retirement');
     if(old.kind==='attachment'&&!old.archived)throw Error('attachment retirement requires archive');
     if(old.kind==='checklist'||old.kind==='reminder'||old.kind==='field-value'){
      const parent=await get<EntityRow>(t,key('confirmed:',old.taskId));
      if(!(old.kind==='checklist'&&parent?.kind==='task'&&parent.status!=='deleted')&&(parent?.kind!=='task'||parent.status!=='deleted'||rows.get(old.taskId)?.kind!=='task-tombstone'))throw Error('child retirement requires parent retirement');
     }
    }else if(old&&(old.kind!==row.kind||row.revision!==nextCounter(old.revision,'revision'))||!old&&row.revision!=='1')throw Error('invalid entity revision');
    if(old)checkImmutable(old,row);
    if(!old&&row.kind==='focus'&&row.cycle&&(row.cycle.round!==1||row.cycle.phase!=='focus')){
     const previous=commit.changes.find(r=>r.kind==='focus'&&r.status==='finished'&&r.cycle&&r.habitBinding);
     if(row.habitBinding||previous){
      if(previous?.kind!=='focus'||!previous.cycle||canonical(nextFocusCycle(previous.cycle))!==canonical(row.cycle)||canonical(previous.habitBinding??null)!==canonical(row.habitBinding??null)||row.startedAt<previous.endedAt!||previous.cycle.phase==='focus'&&!previous.habitCredit||!row.queuePlan&&row.taskId!==previous.taskId)throw Error('invalid atomic bound focus stage');
     }
    }
    if(!old&&row.kind==='focus'&&row.queuePlan&&row.id!==row.queuePlan.sessionId){
     const previous=commit.changes.find(r=>r.kind==='focus'&&r.status==='finished'&&r.queuePlan?.sessionId===row.queuePlan!.sessionId);
     if(previous?.kind!=='focus'||!previous.cycle||canonical(previous.queuePlan)!==canonical(row.queuePlan)||canonical(nextFocusCycle(previous.cycle))!==canonical(row.cycle)||row.startedAt<previous.endedAt!)throw Error('invalid atomic focus queue stage');
    }
    if(row.kind==='checkin'&&row.journal){
     const latest=row.journal.entries.at(-1)!;
     if(latest.kind==='focus'){
      const source=rows.get(latest.source as EntityId);
      if(source?.kind!=='focus'||source.habitCredit?.checkinId!==row.id)throw Error('invalid atomic habit journal source');
     }
    }
    if(row.kind==='focus'&&row.habitCredit){
     const credit=row.habitCredit,record=rows.get(credit.checkinId),prior=await get<EntityRow>(t,key('confirmed:',credit.checkinId));
     if(old?.kind!=='focus'||old.status!=='running'||record?.kind!=='checkin'||record.amount!==(prior?.kind==='checkin'?prior.amount:0)+credit.minutes||record.journal&&(record.journal.entries.at(-1)?.kind!=='focus'||record.journal.entries.at(-1)?.source!==row.id))throw Error('invalid atomic focus credit');
    }
    const context=new Map<EntityId,EntityRow>(rows);

    const queue=entityReferences(row),seen=new Set<EntityId>([row.id]);
    for(let i=0;i<queue.length;i++){
     const id=queue[i];if(seen.has(id))continue;seen.add(id);
     const target=context.get(id)??await get<EntityRow>(t,key('confirmed:',id));
     if(target){validateRow(target,space);context.set(id,target);queue.push(...entityReferences(target))}
    }
    const issue=relationshipError(row,id=>context.get(id));if(issue)throw Error(issue);
   }
   const changedConfigs=new Map<EntityId,ListRow>();
   for(const row of commit.changes)if(row.kind==='list'){
    const old=await get<EntityRow>(t,key('confirmed:',row.id));
    if(old?.kind==='list'&&canonical(old.statusConfig??null)!==canonical(row.statusConfig??null))changedConfigs.set(row.id,row);
   }
   if(changedConfigs.size){
    let after:string|undefined;
    for(;;){
     const page=await t.scan('confirmed:',201,after);
     for(const [k,raw] of page.slice(0,200)){
      const prior:EntityRow=JSON.parse(raw),row=rows.get(prior.id)??prior;
      if(row.kind==='task'&&changedConfigs.has(row.listId)&&invalidStatusBinding(row,changedConfigs.get(row.listId)!.statusConfig))throw Error('status migration leaves invalid task binding');
     }
     if(page.length<=200)break;after=page[199][0];
    }
   }
   const retired=new Set(commit.changes.filter(r=>r.kind==='task-tombstone'||r.kind==='section-tombstone').map(r=>r.id));
   if(retired.size){
    for(const [,prior] of await entries<EntityRow>(t,'confirmed:')){
     const r=rows.get(prior.id)??prior;
     const references=r.kind==='task'?[r.sectionId,r.parentId,...r.dependsOn,r.occurrence?.previousId]:r.kind==='checklist'||r.kind==='reminder'||r.kind==='field-value'||r.kind==='attachment'||r.kind==='focus'?[r.taskId]:[];
     if(references.some(id=>id!=null&&retired.has(id)))throw Error('retirement leaves live reference');
    }
   }
   for(const row of commit.changes){const old=await get<EntityRow>(t,key('confirmed:',row.id));await observeTaskChange(t,old,row,commit.to);await updateBusiness(t,'confirmed-business:',old,row);await put(t,key('confirmed:',row.id),row)}
   // A focus frame can create the first owner marker during reconstruction.
   const isolateEdits=incremental&&!commit.changes.some(r=>r.kind==='focus');
   m.cursor=commit.to;await rebuild(t,identity,m,commit.changes.map(r=>r.id),isolateEdits);m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);await clearFragment(t);
  });
 }
 const focusClockState=()=>read(async t=>{
  const id=await get<EntityId>(t,'view-business:focus:running');
  if(!id)return null;
  const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
  if(row.kind!=='focus'||row.status!=='running')throw Error('invalid focus index');
  if(!row.cycle||!row.targetMinutes||row.ownerDeviceId!==device||row.clock?.pausedAt)return null;
  const due=Date.parse(row.startedAt)+(row.clock?.pausedMs??0)+row.targetMinutes*60000;
  if(due<Date.parse(row.clock?.changedAt??row.startedAt))return null;
  return {id:row.id,revision:row.revision,due};
 });
 const focusCycleCandidate=(now:number,nextId:EntityId)=>read(async t=>{
  if(!Number.isSafeInteger(now)||!Number.isFinite(new Date(now).getTime()))throw Error('invalid focus clock');
  uuid(nextId,'entity');const m=await meta(t),id=await get<EntityId>(t,'view-business:focus:running');
  if(!id)return null;
  const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
  if(row.kind!=='focus'||row.status!=='running')throw Error('invalid focus index');
  if(!row.cycle||!row.targetMinutes||row.ownerDeviceId!==device||row.clock?.pausedAt)return null;
  const confirmed=await get<EntityRow>(t,key('confirmed:',id));
  if(!confirmed||canonical(confirmed)!==canonical(row)||await t.get(key('tail:',id))!==undefined||await t.get(key('batch-lock:',id))!==undefined)return null;
  const elapsed=focusActiveMs(row,now),target=row.targetMinutes*60000;
  if(elapsed<target||elapsed>target+60000)return null;
  const related=new Map<EntityId,EntityRow>();
  const ids=[...(row.taskId?[row.taskId]:[]),...(row.queuePlan&&row.cycle.round<row.cycle.rounds?[row.queuePlan.members[row.cycle.round].taskId]:[])];
  for(const id of new Set(ids)){
   if(await t.get(key('tail:',id))!==undefined||await t.get(key('batch-lock:',id))!==undefined)return null;
   const task=await get<EntityRow>(t,key('view:',id));if(task)related.set(id,task);
   if(row.queuePlan&&task?.kind==='task')for(const dep of task.dependsOn){
    if(await t.get(key('tail:',dep))!==undefined||await t.get(key('batch-lock:',dep))!==undefined)return null;
    const d=await get<EntityRow>(t,key('view:',dep));if(d)related.set(dep,d);
   }
  }
  const next=focusNextStage(row,id=>related.get(id));

  const stamp=new Date(now).toISOString();
  if(next&&row.habitBinding&&!validFocusHabitBinding(row.habitBinding,stamp))return null;
  let credit:Extract<Command,{type:'focus.advance'}>['credit'];
  if(row.habitBinding&&row.cycle.phase==='focus'){
   const {habitId,day}=row.habitBinding;
   const h=await get<EntityRow>(t,key('view:',habitId));
   if(h?.kind!=='habit'||h.mode!=='quantity'||h.unit!=='分钟'||!habitCanRecord(h,day)||await t.get(key('tail:',habitId))!==undefined||await t.get(key('batch-lock:',habitId))!==undefined)return null;
   const ci=await get<EntityId>(t,'view-business:checkin:'+habitId+':'+day);
   const r=ci?await get<EntityRow>(t,key('view:',ci)):undefined;
   if(ci&&(r?.kind!=='checkin'||r.habitId!==habitId||r.day!==day||r.amount>1000000000-row.targetMinutes||(r.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT||await t.get(key('tail:',ci))!==undefined||await t.get(key('batch-lock:',ci))!==undefined))return null;
   credit={habitId,day,habitRevision:h.revision,checkinId:ci??uuid(crypto.randomUUID(),'entity'),checkinRevision:r?.kind==='checkin'?r.revision:null};
  }
  const command:Command={type:'focus.advance',id,baseRevision:row.revision,at:stamp,nextId:next?nextId:null,...(credit?{credit}:{})};
  return {viewVersion:m.viewVersion,command};
 });
 const hasAutomaticSeries=()=>read(async t=>{
  const [entry]=await t.scan('view-auto-series:',1);if(!entry)return false;
  const [k,raw]=entry,id=uuid(JSON.parse(raw),'entity'),row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
  if(autoSeriesIndex(row)!==k)throw Error('invalid automatic series index');return true;
 });
 // The account/session lease is held by the host. Upgrade metadata and the
 // additive focus time index without rewriting entities, operation envelopes
 // or receipts. Unknown future formats fail closed.
 const openLocalFormat=()=>write(async t=>{
  const raw=await t.get('meta');if(raw===undefined){await requireEmpty(t);return false}
  const old:unknown=JSON.parse(raw);
  if(exact(old,['format','cursor','sequence','viewVersion','pendingCount'])&&(old.format===3||old.format===4)){
   validateMeta(old,old.format);const upgraded:Meta={...old,format:5};
   await wallet(t);await checkedPending(t,identity,upgraded);
   if((await t.scan('view-focus:',1)).length)throw Error('unexpected prior focus index');
   let after:string|undefined;
   for(;;){const page=await t.scan('view-kind:focus:',201,after);
    for(const [k,raw] of page.slice(0,200)){const id=uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='focus'||viewIndex(r)!==k)throw Error('invalid focus index');await put(t,focusTimeIndex(r)!,id)}
    if(page.length<=200)break;after=page[199][0];
   }
   await put(t,'meta',upgraded);return true;
  }
  const m=await meta(t);await wallet(t);await firstPending(t,identity,m);return true;
 });
 // Existing images backfill only focus entities, in bounded transactions.
 // Writes and rollbacks update the index even before the ready marker exists.
 const maintainFocusReferences=async(ready:string,progress:string,keys:(r:EntityRow)=>string[],batch=200)=>{
  checkedIndexBatch(batch);
  if(await read(t=>t.get(ready))==='1')return true;
  return write(async t=>{
   await meta(t);if(await t.get(ready)==='1')return true;
   if(!await cleanDerived(t,ready,batch))return false;
   const raw=await t.get(progress),after=raw===undefined?undefined:JSON.parse(raw);
   if(after!==undefined&&(typeof after!=='string'||!after.startsWith('view-kind:focus:')))throw Error('invalid focus backfill checkpoint');
   const page=await t.scan('view-kind:focus:',batch+1,after);
   for(const [k,body] of page.slice(0,batch)){
    const id=uuid(JSON.parse(body),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    if(r.kind!=='focus'||viewIndex(r)!==k)throw Error('invalid focus backfill row');
    for(const index of keys(r))await put(t,index,id);
   }
   if(page.length<=batch){await put(t,ready,1);await t.remove(progress);return true}
   await put(t,progress,page[batch-1][0]);return false;
  });
 };
 const maintainTaskFocusIndex=(batch=200)=>maintainFocusReferences(taskFocusReady,taskFocusProgress,r=>{const k=taskFocusIndex(r);return k?[k]:[]},batch);
 const maintainSessionIndex=(batch=200)=>maintainFocusReferences(sessionReady,sessionProgress,sessionKeys,batch);
 const maintainStatisticsIndex=async(batch=100)=>{
  checkedIndexBatch(batch);
  if(await read(t=>t.get(statisticsReady))==='1')return true;
  return write(async t=>{
   await meta(t);if(await t.get(statisticsReady)==='1')return true;
   if(!await cleanDerived(t,statisticsReady,batch))return false;
   const raw=await t.get(statisticsProgress),after=raw===undefined?undefined:JSON.parse(raw);
   if(after!==undefined&&(typeof after!=='string'||!after.startsWith('view:')))throw Error('invalid statistics backfill checkpoint');
   const page=await t.scan('view:',batch+1,after);
   for(const [k,body] of page.slice(0,batch)){
    const r:unknown=JSON.parse(body);validateRow(r,space);
    if(k!==key('view:',r.id))throw Error('invalid statistics backfill row');
    const fact=statisticsRecord(r);if(fact)await put(t,fact.key,fact.value);
   }
   if(page.length<=batch){await put(t,statisticsReady,1);await t.remove(statisticsProgress);return true}
   await put(t,statisticsProgress,page[batch-1][0]);return false;
  });
 };
 const maintainStatisticsAggregate=async(batch=100)=>{
  checkedIndexBatch(batch);
  if(await read(async t=>(await currentAggregateState(t,(await meta(t)).viewVersion))?.phase==='ready'&&await t.get(derivedVersion)===JSON.stringify((await meta(t)).viewVersion)))return true;
  return write(async t=>{
   const version=(await meta(t)).viewVersion;
   let state=await currentAggregateState(t,version);
   if(state?.phase==='ready')return true;
   if(!state){state=newAggregateState(version);await put(t,aggregateState,state)}
   if(state.phase==='clean'){
    const page=await t.scan(aggregatePrefix,batch+1);
    for(const [k] of page.slice(0,batch))await t.remove(k);
    if(page.length<=batch)await put(t,aggregateState,{...state,phase:'fill'});
    return false;
   }
   const page=await t.scan('view:',batch+1,state.after??undefined),rows:EntityRow[]=[];
   for(const [k,body] of page.slice(0,batch)){
    const r:unknown=JSON.parse(body);validateRow(r,space);
    if(k!==key('view:',r.id))throw Error('invalid aggregate backfill row');rows.push(r);
   }
   await addAggregateBatch(t,rows,state.zone);
   const done=page.length<=batch;
   await put(t,aggregateState,{...state,phase:done?'ready':'fill',after:done?null:page[batch-1][0]});
   return done;
  });
 };
 const maintainReviewReport=async(batch=100)=>{
  checkedIndexBatch(batch);
  return write(async t=>maintainReviewPartitions(t,(await meta(t)).viewVersion,batch,validateEvidenceRow));
 };
 async function reviewReportSummary(period:ReviewRange,previous:ReviewRange,today:string,zone:string,version:Cursor,signal?:AbortSignal){
  validateReviewQuery(period,previous,today,zone);counter(version,'cursor');signal?.throwIfAborted();
  return read(async t=>{
   const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');
   const ready=await t.get(derivedVersion)===JSON.stringify(version);
   const p4=ready&&await reviewPartitionsReady(t,version,zone),p0=ready&&(await currentAggregateState(t,version,zone))?.phase==='ready',p2=ready&&(await currentAggregateState(t,version,zone,partitionState))?.phase==='ready',p3=ready&&await evidenceReady(t,version,zone);
   const unavailable={status:'not-ready' as const},legacy={status:'full-path-required' as const};
   const metrics=p0&&p2&&p4?await reviewSection(t,async tx=>({current:await readReviewMetrics(tx,period,signal),previous:await readReviewMetrics(tx,previous,signal)})):unavailable;
   const habits=p2?await reviewSection(t,tx=>readReviewHabits(tx,period,previous,validateEvidenceRow,signal)):unavailable;
   const conflicts=p4?await reviewSection(t,tx=>readReviewConflicts(tx,period,previous,signal)):unavailable;
   const deviation=p3?await reviewSection(t,tx=>readReviewDeviation(tx,version,zone,period,validateEvidenceRow,signal)):unavailable;
   const longTrend=p0&&p2?await reviewSection(t,tx=>readReviewLongTrend(tx,period.until,signal)):unavailable;
   signal?.throwIfAborted();
   return {viewVersion:version,today,zone,period,previous,pendingCount:m.pendingCount,metrics,habits,conflicts,deviation,baseline:legacy,habitAssociation:legacy,listTime:legacy,longTrend};
  });
 }
 async function reviewReportPage(period:ReviewRange,today:string,zone:string,version:Cursor,kind:ReviewDetailKind,limit=50,cursor:ReviewDetailCursor|null=null,signal?:AbortSignal){
  const prior=shiftDay(period.since,-1);validateReviewQuery(period,{since:prior,until:prior},today,zone);counter(version,'cursor');
  if(!['completed','focus','planned','outstanding','overdue','action'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid review page query');
  if(cursor&&(cursor.version!==version||cursor.zone!==zone||cursor.today!==today||canonical(cursor.period)!==canonical(period)||cursor.kind!==kind))throw Error('invalid or stale review cursor');
  signal?.throwIfAborted();
  return read(async t=>{
   if((await meta(t)).viewVersion!==version)throw Error('view-changed');
   const ready=await t.get(derivedVersion)===JSON.stringify(version)&&(kind==='completed'||kind==='focus'?await evidenceReady(t,version,zone):await reviewPartitionsReady(t,version,zone));
   const base={viewVersion:version,zone,today,period,kind};if(!ready)return {...base,status:'not-ready' as const};
   const result=await reviewSection(t,tx=>readReviewDetail(tx,version,zone,today,period,kind,limit,cursor,validateEvidenceRow,signal));
   signal?.throwIfAborted();return {...base,...result};
  });
 }
 const maintainEvidence=async(batch=100)=>{
  checkedIndexBatch(batch);
  return write(async t=>maintainStatisticsEvidence(t,(await meta(t)).viewVersion,batch,validateEvidenceRow));
 };
 const validateEvidenceRow=(r:unknown,k:string)=>{validateRow(r,space);if(k!==key('view:',r.id))throw Error('invalid P3 row');return r};
 async function activityDrillPage(today:string,date:string,timeZone:string,expectedVersion:Cursor,kind:DrillKind,limit=50,cursor:DrillCursor|null=null,signal?:AbortSignal,listId:EntityId|null=null){
  counter(expectedVersion,'cursor');if(listId!==null)uuid(listId,'entity');
  if(!civilDay(today)||!civilDay(date)||!civilDay(shiftDay(today,-363))||date<shiftDay(today,-363)||date>today||timeZone!==localZone()||!['task','focus'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>100)throw Error('invalid drill query');
  if(cursor&&(cursor.version!==expectedVersion||cursor.zone!==timeZone||cursor.date!==date||cursor.listId!==listId||cursor.kind!==kind))throw Error('invalid or stale drill cursor');
  signal?.throwIfAborted();
  return read(async t=>{
   const version=(await meta(t)).viewVersion;if(version!==expectedVersion)throw Error('view-changed');
   if(listId!==null){const r=await get<EntityRow>(t,key('view:',listId));validateRow(r,space);if(r.kind!=='list')throw Error('invalid statistics list')}
   if(await t.get(derivedVersion)!==JSON.stringify(version)||!await evidenceReady(t,version,timeZone))return null;
   // Day totals are independent exact P0/P1 buckets, not page counts.
   const overviewReady=listId===null?(await currentAggregateState(t,version,timeZone))?.phase==='ready':await listAggregateReady(t,version);
   if(!overviewReady)return null;
   const overview=listId===null?await readStatisticsOverview(t,version,today,timeZone,0):await readListStatisticsOverview(t,version,today,timeZone,0,listId);
   const day=overview.days.find(d=>d.date===date)!;
   const page=await readDrillPage(t,version,timeZone,date,listId,kind,limit,cursor,validateEvidenceRow,signal);
   return {...page,total:kind==='task'?day.completed:day.focusCount,focusMinutes:Math.round(day.focusMs/60000)};
  });
 }
 async function durationEvidence(today:string,timeZone:string,expectedVersion:Cursor,estimate=30,signal?:AbortSignal,listId:EntityId|null=null){
  counter(expectedVersion,'cursor');if(listId!==null)uuid(listId,'entity');
  if(!civilDay(today)||!civilDay(shiftDay(today,-179))||timeZone!==localZone()||!Number.isFinite(estimate)||estimate<=0||estimate>10080)throw Error('invalid duration evidence query');
  signal?.throwIfAborted();
  return read(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   if(listId!==null){const r=await get<EntityRow>(t,key('view:',listId));validateRow(r,space);if(r.kind!=='list')throw Error('invalid statistics list')}
   if(await t.get(derivedVersion)!==JSON.stringify(expectedVersion)||!await evidenceReady(t,expectedVersion,timeZone))return null;
   const budget=new EvidenceBudget();
   try{
    const samples=await readDurationEvidence(t,today,timeZone,listId,budget,signal),frozenEstimates:FrozenEstimate[]=[];
    // No need to read baseline days that have no eligible samples.
    for(const date of new Set(samples.map(s=>s.date))){
     signal?.throwIfAborted();const k='plan-baseline:'+date,raw=await t.get(k);budget.take(k,raw);if(raw===undefined)continue;
     const b:unknown=JSON.parse(raw);validateBaseline(b);if(b.date!==date)throw Error('计划基线身份不一致');if(b.zone!==timeZone)continue;
     for(const task of b.tasks)frozenEstimates.push({id:task.id,date,capturedAt:b.capturedAt,estimate:task.durationMinutes});
    }
    const frozen=frozenDurationSamples({frozenEstimates},samples);
    signal?.throwIfAborted();return {viewVersion:expectedVersion,today,zone:timeZone,scopeListId:listId,pendingCount:m.pendingCount,estimate,accuracy:'exact' as const,diagnostics:durationDiagnostics(samples),forecast:durationForecast(samples,estimate),frozenDiagnostics:durationDiagnostics(frozen),frozenForecast:durationForecast(frozen,estimate)};
   }catch(e){if(e instanceof EvidenceBudgetExceeded)return {viewVersion:expectedVersion,today,zone:timeZone,scopeListId:listId,unavailable:'budget' as const};throw e}
  });
 }
 const maintainPartitions=async(batch=100)=>{
  checkedIndexBatch(batch);
  return write(async t=>maintainStatisticsPartitions(t,(await meta(t)).viewVersion,batch,(r,k)=>{validateRow(r,space);if(k!==key('view:',r.id))throw Error('invalid P2 backfill row');return r}));
 };
 async function statisticsPartitions(today:string,timeZone:string,range:number,expectedVersion:Cursor,signal?:AbortSignal,listId:EntityId|null=null){
  counter(expectedVersion,'cursor');if(listId!==null)uuid(listId,'entity');
  if(!civilDay(today)||!civilDay(shiftDay(today,-179))||timeZone!==localZone()||!Number.isInteger(range)||range<1||range>90)throw Error('invalid P2 statistics query');
  signal?.throwIfAborted();return read(async t=>{
   const version=(await meta(t)).viewVersion;if(version!==expectedVersion)throw Error('view-changed');
   if(listId!==null){const r=await get<EntityRow>(t,key('view:',listId));validateRow(r,space);if(r.kind!=='list')throw Error('invalid statistics list')}
   if(await t.get(derivedVersion)!==JSON.stringify(version)||(await currentAggregateState(t,version,timeZone,partitionState))?.phase!=='ready')return null;
   const tasks=await readTaskPartitions(t,today,range,listId,signal);
   const habits=await readHabitPartitions(t,today,range,(r,k)=>{validateRow(r,space);if(k!==key('view:',r.id))throw Error('invalid P2 habit row');return r},signal);
   signal?.throwIfAborted();return {viewVersion:version,today,zone:timeZone,range,scopeListId:listId,balance:await wallet(t),...tasks,habits};
  });
 }
 async function habitPartition(id:EntityId,today:string,days:number,expectedVersion:Cursor,signal?:AbortSignal){
  uuid(id,'entity');counter(expectedVersion,'cursor');if(!civilDay(today)||!Number.isInteger(days)||days<1||days>180||!civilDay(shiftDay(today,1-days)))throw Error('invalid habit partition query');
  signal?.throwIfAborted();return read(async t=>{
   const version=(await meta(t)).viewVersion;if(version!==expectedVersion)throw Error('view-changed');
   if(await t.get(derivedVersion)!==JSON.stringify(version)||(await currentAggregateState(t,version,localZone(),partitionState))?.phase!=='ready')return null;
   const habit=await get<EntityRow>(t,key('view:',id));validateRow(habit,space);if(habit.kind!=='habit')throw Error('invalid habit');
   const records=await readHabitPartition(t,habit,today,days,signal);signal?.throwIfAborted();return {viewVersion:version,habit,records};
  });
 }
 const maintainListStatisticsAggregate=async(batch=100)=>{
  checkedIndexBatch(batch);
  return write(async t=>maintainListAggregate(t,(await meta(t)).viewVersion,batch,(r,k)=>{validateRow(r,space);if(k!==key('view:',r.id))throw Error('invalid list aggregate backfill row');return r}));
 };
 async function statisticsOverview(today:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal,listId:EntityId|null=null){
  counter(expectedVersion,'cursor');if(listId!==null)uuid(listId,'entity');
  if(!civilDay(today)||timeZone!==localZone()||!civilDay(shiftDay(today,-363)))throw Error('invalid statistics overview query');
  signal?.throwIfAborted();
  return read(async t=>{
   const version=(await meta(t)).viewVersion;
   if(version!==expectedVersion)throw Error('view-changed');
   if(listId!==null){const row=await get<EntityRow>(t,key('view:',listId));validateRow(row,space);if(row.kind!=='list')throw Error('invalid statistics list')}
   if(await t.get(derivedVersion)!==JSON.stringify(version))return null;
   if(listId!==null){if(!await listAggregateReady(t,version))return null}
   else if((await currentAggregateState(t,version,timeZone))?.phase!=='ready')return null;
   const balance=await wallet(t),result=listId===null?await readStatisticsOverview(t,version,today,timeZone,balance):await readListStatisticsOverview(t,version,today,timeZone,balance,listId);
   signal?.throwIfAborted();return result;
  });
 }
 // Independent readiness permits existing images to continue using the full
 // task path while bounded active-task backfill progresses.
 const maintainReviewIndex=async(batch=100)=>{
  checkedIndexBatch(batch);
  if(await read(t=>t.get(reviewReady))==='1')return true;
  return write(async t=>{
   await meta(t);if(await t.get(reviewReady)==='1')return true;
   if(!await cleanDerived(t,reviewReady,batch))return false;
   const raw=await t.get(reviewProgress),after=raw===undefined?undefined:JSON.parse(raw);
   if(after!==undefined&&(typeof after!=='string'||!after.startsWith('view-active:')))throw Error('invalid review backfill checkpoint');
   const page=await t.scan('view-active:',batch+1,after);
   for(const [k,body] of page.slice(0,batch)){
    const id=uuid(JSON.parse(body),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    const fact=reviewRecord(r);if(!fact||lifecycleIndex(r)!==k||r.id!==id)throw Error('invalid review backfill row');
    await put(t,fact.key,fact.value);
   }
   if(page.length<=batch){await put(t,reviewReady,1);await t.remove(reviewProgress);return true}
   await put(t,reviewProgress,page[batch-1][0]);return false;
  });
 };
 const maintainPlanningIndex=async(batch=100)=>{
  checkedIndexBatch(batch);
  if(await read(t=>t.get(planningReady))==='1')return true;
  return write(async t=>{
   await meta(t);if(await t.get(planningReady)==='1')return true;
   const raw=await t.get(planningProgress),after=raw===undefined?undefined:JSON.parse(raw);
   if(after!==undefined&&(typeof after!=='string'||!after.startsWith('view:')))throw Error('invalid planning backfill checkpoint');
   const page=await t.scan('view:',batch+1,after);
   for(const [k,body] of page.slice(0,batch)){
    const r:unknown=JSON.parse(body);validateRow(r,space);
    if(k!==key('view:',r.id))throw Error('invalid planning backfill row');
    for(const p of planningKeys(r))await put(t,p,r.id);
   }
   if(page.length<=batch){await put(t,planningReady,1);await t.remove(planningProgress);return true}
   await put(t,planningProgress,page[batch-1][0]);return false;
  });
 };
 const maintainBrowseIndex=async(batch=200)=>{
  checkedIndexBatch(batch);
  if(await read(t=>t.get(browseReady))==='1')return true;
  return write(async t=>{
   await meta(t);if(await t.get(browseReady)==='1')return true;
   const raw=await t.get(browseProgress),after=raw===undefined?undefined:JSON.parse(raw);
   if(after!==undefined&&(typeof after!=='string'||!after.startsWith('view-active:')))throw Error('invalid browse backfill checkpoint');
   const page=await t.scan('view-active:',batch+1,after);
   for(const [k,body] of page.slice(0,batch)){
    const id=uuid(JSON.parse(body),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    if(r.kind!=='task'||lifecycleIndex(r)!==k)throw Error('invalid browse backfill index');
    await put(t,browseKey(r)!,browseDocument(r));
   }
   if(page.length<=batch){await put(t,browseReady,1);await t.remove(browseProgress);return true}
   await put(t,browseProgress,page[batch-1][0]);return false;
  });
 };
 const maintainSearchIndex=async(batch=200)=>{
  checkedIndexBatch(batch);
  if(await read(t=>t.get(searchReady))==='1')return true;
  return write(async t=>{
   await meta(t);if(await t.get(searchReady)==='1')return true;
   const raw=await t.get(searchProgress),after=raw===undefined?undefined:JSON.parse(raw);
   if(after!==undefined&&(typeof after!=='string'||!after.startsWith('view-active:')))throw Error('invalid search backfill checkpoint');
   const page=await t.scan('view-active:',batch+1,after);
   for(const [k,body] of page.slice(0,batch)){
    const id=uuid(JSON.parse(body),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    if(r.kind!=='task'||lifecycleIndex(r)!==k)throw Error('invalid search backfill index');
    await put(t,searchKey(r)!,searchDocument(r));
   }
   if(page.length<=batch){await put(t,searchReady,1);await t.remove(searchProgress);return true}
   await put(t,searchProgress,page[batch-1][0]);return false;
  });
 };
 const isInitialized=()=>read(async t=>{const raw=await t.get('meta');if(raw!==undefined){const m=await meta(t);await wallet(t);await firstPending(t,identity,m);return true}await requireEmpty(t);return false});
 const find=(id:EntityId)=>read(async t=>{uuid(id,'entity');const r=await get<EntityRow>(t,key('view:',id));if(r)validateRow(r,space);return r});
 const findConfirmed=(id:EntityId)=>read(async t=>{uuid(id,'entity');const r=await get<EntityRow>(t,key('confirmed:',id));if(r)validateRow(r,space);return r});
 const list=()=>read(async t=>(await entries<EntityRow>(t,'view:')).map(([,r])=>{validateRow(r,space);return r}));
 const listTasks=(listId:EntityId,limit=100,afterId?:EntityId)=>read(async t=>{
  uuid(listId,'entity');if(afterId!==undefined)uuid(afterId,'entity');
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid query limit');
  const prefix='view-list:'+listId+':';
  let after:string|undefined;
  if(afterId!==undefined){const r=await get<EntityRow>(t,key('view:',afterId));if(r?.kind!=='task'||r.listId!==listId)throw Error('invalid page anchor');after=listIndex(r)!}
  const keys=await t.scan(prefix,limit,after);
  const rows=[];
  for(const [k,raw] of keys){
   const id=uuid(JSON.parse(raw),'entity');
   const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
   if(r.kind!=='task'||r.listId!==listId||k!==listIndex(r))throw Error('invalid list index');rows.push(r);
  }
  return rows;
 });
 const queryIndex=async(t:RecordTransaction,prefix:string,limit:number,afterId?:EntityId)=>{
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid query limit');
  let after:string|undefined;
  if(afterId!==undefined){uuid(afterId,'entity');const row=await get<EntityRow>(t,key('view:',afterId));if(!row||!(after=viewIndex(row)??undefined)||!after.startsWith(prefix))throw Error('invalid page anchor')}
  const result:EntityRow[]=[];
  for(const [k,raw] of await t.scan(prefix,limit,after)){
   const id=uuid(JSON.parse(raw),'entity'),row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
   if(viewIndex(row)!==k)throw Error('invalid view index');result.push(row);
  }
  return result;
 };
 const catalogVersion=()=>read(async t=>(await meta(t)).viewVersion);
 // A single read-only image snapshot: reuse its validated version and fence
 // for all guarded families rather than repeatedly reading metadata.
 const indexMaintenanceStatus=()=>readRaw(async raw=>{
  const t=imageTransaction(raw,await activeImage(raw)),version=(await meta(t)).viewVersion,valid=await t.get(derivedVersion)===JSON.stringify(version),zone=localZone(),flags:boolean[]=[];
  for(const k of [searchReady,browseReady,planningReady])flags.push(await t.get(k)==='1');
  for(const k of [statisticsReady,reviewReady,taskFocusReady,sessionReady])flags.push(valid&&await t.get(k)==='1');
  flags.push(valid&&await listAggregateReady(t,version));
  flags.push(valid&&(await currentAggregateState(t,version,zone))?.phase==='ready');
  flags.push(valid&&(await currentAggregateState(t,version,zone,partitionState))?.phase==='ready');
  flags.push(valid&&await evidenceReady(t,version,zone));
  flags.push(valid&&await reviewPartitionsReady(t,version,zone));
  return flags;
 });
 const listCatalog=(kind:'list'|'folder'|'tag'|'section'|'habit'|'focus'|'series'|'reward'|'redemption'|'calendar'|'template'|'field'|'smart-list',limit=100,afterId?:EntityId)=>read(t=>{
  if(!['list','folder','tag','section','habit','focus','series','reward','redemption','calendar','template','field','smart-list'].includes(kind))throw Error('invalid catalog kind');
  return queryIndex(t,'view-kind:'+kind+':',limit,afterId);
 });
 const listChildren=(taskId:EntityId,kind:'checklist'|'reminder'|'field-value'|'attachment',limit=100,afterId?:EntityId)=>read(t=>{
  uuid(taskId,'entity');if(!['checklist','reminder','field-value','attachment'].includes(kind))throw Error('invalid child kind');
  return queryIndex(t,'view-child:'+taskId+':'+kind+':',limit,afterId);
 });
 const listCheckins=(habitId:EntityId,limit=100,afterId?:EntityId)=>read(t=>{uuid(habitId,'entity');return queryIndex(t,'view-checkin:'+habitId+':',limit,afterId)});
 const pointsBalance=()=>read(t=>wallet(t));
 const readLifecyclePage=async(t:RecordTransaction,prefix:string,limit:number,afterId?:EntityId)=>{
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid query limit');
  let after:string|undefined;
  if(afterId!==undefined){uuid(afterId,'entity');const r=await get<EntityRow>(t,key('view:',afterId));after=r?lifecycleIndex(r)??undefined:undefined;if(!after||!after.startsWith(prefix))throw Error('invalid page anchor')}
  const rows:TaskRow[]=[];
  for(const [k,raw] of await t.scan(prefix,limit,after)){const id=uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='task'||lifecycleIndex(r)!==k)throw Error('invalid lifecycle index');rows.push(r)}
  return rows;
 };
 const lifecyclePage=(prefix:string,limit:number,afterId?:EntityId)=>read(t=>readLifecyclePage(t,prefix,limit,afterId));
 const listActiveTasks=(listId:EntityId,limit=100,afterId?:EntityId)=>{uuid(listId,'entity');return lifecyclePage('view-active:'+listId+':',limit,afterId)};
 const listTrash=(limit=100,afterId?:EntityId)=>lifecyclePage('view-trash:',limit,afterId);
 // Resolve labels from the same read transaction. Cache only within a
 // bounded page; never retain notes or build a second workspace snapshot.
 function searchLabels(t:RecordTransaction){
  const cache=new Map<string,string>();
  return async(id:EntityId,kind:'list'|'tag')=>{
   const labelKey=kind+':'+id;if(cache.has(labelKey))return cache.get(labelKey)!;
   const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
   if(row.kind!==kind)throw Error('invalid search label');
   if(cache.size<4096)cache.set(labelKey,row.name);
   return row.name;
  };
 }
 async function searchTask(t:RecordTransaction,row:TaskRow,tokens:readonly string[],labels=searchLabels(t)){
  return taskSearchHit(row,await labels(row.listId,'list'),tokens.length?await Promise.all(row.tagIds.map(id=>labels(id,'tag'))):[],tokens);
 }
 // Preserve lifecycle ordering and the last-examined anchor. The signature
 // only skips impossible candidates; the original scorer remains authority.
 async function searchCandidates(t:RecordTransaction,after:string|undefined,limit:number,signature:Signature,bypass=false){
  const indexed=!bypass&&signature.some(Boolean)&&await t.get(searchReady)==='1';
  const prefix=indexed?searchPrefix:'view-active:';
  const physicalAfter=after===undefined?undefined:indexed?searchPrefix+after.slice('view-active:'.length):after;
  return {indexed,keys:await t.scan(prefix,limit,physicalAfter)};
 }
 function candidateFilter(labels:ReturnType<typeof searchLabels>,signature:Signature){
  const cache=new Map<string,Signature>();
  async function bits(id:EntityId,kind:'list'|'tag'){
   const k=kind+':'+id,hit=cache.get(k);if(hit)return hit;
   const value=searchSignature(await labels(id,kind));if(cache.size<4096)cache.set(k,value);return value;
  }
  return async(k:string,raw:string,indexed:boolean)=>{
   if(!indexed)return {id:uuid(JSON.parse(raw),'entity'),lifecycle:k,possible:true};
   const suffix=k.slice(searchPrefix.length),parts=suffix.split(':');
   if(parts.length!==3||!(/^[0-9a-f]{16}$/).test(parts[1]))throw Error('invalid search key');
   const listId=uuid(parts[0],'entity'),id=uuid(parts[2],'entity'),doc=readSearchDocument(raw);
   let b=doc.bits;
   if(!signatureIncludes(b,signature)){
    b=combineSignature(b,await bits(listId,'list'));
    for(const tag of doc.tagIds){if(signatureIncludes(b,signature))break;b=combineSignature(b,await bits(tag,'tag'))}
   }
   return {id,lifecycle:'view-active:'+suffix,possible:signatureIncludes(b,signature)};
  };
 }
 // A page belongs to a particular local view, not merely the server cursor.
 // Any intervening optimistic edit, pull, discard or bootstrap invalidates it.
 const readTaskPage=async(t:RecordTransaction,query:TaskPageQuery,limit:number,token:TaskPageToken|null)=>{
  const m=await meta(t);
  validateTaskQuery(query);
  if(!Number.isSafeInteger(limit)||limit<1||limit>499)throw Error('invalid task page size');
  if(token!==null){if(!exact(token,['viewVersion','anchor','query'])||canonical(token.query)!==canonical(query))throw Error('invalid page token');counter(token.viewVersion,'cursor');uuid(token.anchor,'entity');if(token.viewVersion!==m.viewVersion)return {status:'restart' as const,viewVersion:m.viewVersion}}
  if(query.kind==='search'){
   const prefix='view-active:',tokens=commandTokens(query.text),labels=searchLabels(t);
   let after:string|undefined;
   if(token){const row=await get<EntityRow>(t,key('view:',token.anchor));after=row?lifecycleIndex(row)??undefined:undefined;if(!after?.startsWith(prefix))throw Error('invalid search anchor')}
   const hint=searchHint(m.viewVersion,query.text),signature=querySignature(tokens),{indexed,keys:candidates}=await searchCandidates(t,after,BROWSE_BUDGET+1,signature,hint.bypass),filter=candidateFilter(labels,signature),rows:TaskRow[]=[];
   let examined=0,anchor:EntityId|null=null;
   for(const [k,raw] of candidates.slice(0,BROWSE_BUDGET)){
    const {id,lifecycle,possible}=await filter(k,raw,indexed);examined++;anchor=id;
    if(!possible)continue;
    const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
    if(row.kind!=='task'||lifecycleIndex(row)!==lifecycle)throw Error('invalid search index');
    if(await searchTask(t,row,tokens,labels))rows.push(row);
    if(rows.length>=limit)break;
   }
   hint.observe(indexed,examined,rows.length);
   return {status:'ok' as const,viewVersion:m.viewVersion,cursor:m.cursor,rows,examined,next:examined<candidates.length&&anchor?{viewVersion:m.viewVersion,anchor,query}:null};
  }
  if(query.kind==='browse'||query.kind==='smart'){
   let resolved:import('../../core/v3/task-query.ts').BrowseQuery;
   if(query.kind==='smart'){
    const row=await get<EntityRow>(t,key('view:',query.id));validateRow(row,space);
    if(row.kind!=='smart-list'||row.archived)return {status:'ok' as const,viewVersion:m.viewVersion,cursor:m.cursor,rows:[] as TaskRow[],examined:0,next:null};
    resolved={kind:'browse',day:query.day,timeZone:query.timeZone,...row.filter};
   }else resolved=query;
   const prefix='view-active:'+(resolved.listId===null?'':resolved.listId+':'),plan=compileBrowsePlan(resolved);
   // Continuation is the last EXAMINED task, not the last match. A sparse
   // search may return an empty page with a continuation; never claim that
   // the whole result is empty until the bounded scan has reached its end.
   let after:string|undefined;
   if(token){const r=await get<EntityRow>(t,key('view:',token.anchor));after=r?lifecycleIndex(r)??undefined:undefined;if(!after||!after.startsWith(prefix))throw Error('invalid page anchor')}
   const indexed=await t.get(browseReady)==='1',status=browseStatus(resolved),statusPrefix=browsePrefix+status+':',physicalPrefix=indexed?statusPrefix+(resolved.listId===null?'':resolved.listId+':'):prefix;
   const physicalAfter=indexed&&after!==undefined?statusPrefix+after.slice('view-active:'.length):after;
   const useFacts=indexed&&(resolved.priority!==null||resolved.tagId!==null||!['all','completed'].includes(resolved.view)),candidates=await t.scan(physicalPrefix,BROWSE_BUDGET+1,physicalAfter),rows:TaskRow[]=[];
   let examined=0,anchor:EntityId|null=null;
   for(const [k,raw] of candidates.slice(0,BROWSE_BUDGET)){
    const candidate=useFacts?browseCandidate(k,raw,status):null,id=candidate?.id??(indexed?browseIdentity(k,status).id:uuid(JSON.parse(raw),'entity'));
    examined++;anchor=id;
    if(candidate&&!plan.structural(candidate.facts))continue;
    const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    if(r.kind!=='task'||(indexed?browseKey(r):lifecycleIndex(r))!==k||candidate&&canonical(browseDocument(r))!==raw)throw Error('invalid browse index');
    // Only after the authoritative key and compact facts agree may we reuse
    // the structural result. The unindexed path still checks the whole row.
    if(candidate?plan.textMatches(r):plan.matches(r))rows.push(r);
    if(rows.length>=limit)break;
   }
   return {status:'ok' as const,viewVersion:m.viewVersion,cursor:m.cursor,rows,examined,next:examined<candidates.length&&anchor?{viewVersion:m.viewVersion,anchor,query}:null};
  }
  const prefix=query.kind==='list'?'view-active:'+query.listId+':':'view-trash:';
  const rows=await readLifecyclePage(t,prefix,limit+1,token?.anchor);
  const page=rows.slice(0,limit),last=page.at(-1);
  return {status:'ok' as const,viewVersion:m.viewVersion,cursor:m.cursor,rows:page,examined:page.length,next:rows.length>limit&&last?{viewVersion:m.viewVersion,anchor:last.id,query}:null};
 };
 // Each read page is independently bounded, with the same view fence.
 // A mid-query write invalidates all accumulated results.
 async function* reportRows(prefix:string,expectedVersion:Cursor,signal?:AbortSignal){
  let after:string|undefined;
  for(;;){
   signal?.throwIfAborted();
   const page=await read(async t=>{
    const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
    const keys=await t.scan(prefix,201,after),rows:EntityRow[]=[];
    for(const [k,raw] of keys.slice(0,200)){
     signal?.throwIfAborted();
     const id=prefix===browsePrefix+'pending:'?browseIdentity(k,'pending').id:uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
     const expected=prefix.startsWith('view-active:')?lifecycleIndex(r):prefix.startsWith(taskFocusPrefix)?taskFocusIndex(r):prefix.startsWith(sessionPhasePrefix)?sessionPhaseIndex(r):prefix===browsePrefix+'pending:'&&r.kind==='task'?browseKey(r):viewIndex(r);
     if(!expected||!expected.startsWith(prefix)||expected!==k)throw Error('invalid report index');
     rows.push(r);
    }
    return {rows,next:keys.length>200?keys[199][0]:undefined};
   });
   signal?.throwIfAborted();yield* page.rows;
   if(!page.next)break;after=page.next;
  }
 }
 async function checkReportVersion(version:Cursor){await read(async t=>{if((await meta(t)).viewVersion!==version)throw Error('view-changed')})}
 const projectArchiveKey=(id:EntityId)=>'project-archive:'+id;
 const readProjectArchives=async(t:RecordTransaction)=>{
  // Read small pages and retain only directory metadata; the requested
  // baseline is loaded by ID separately instead of retaining all bodies.
  const entries:({id:EntityId;kind:ProjectArchive['kind'];listId:EntityId;name:string;zone:string;capturedAt:string;taskCount:number})[]=[];
  let after:string|undefined;const baselines=new Set<EntityId>();
  for(;;){const records=await t.scan('project-archive:',4,after);
   for(const [k,raw] of records){const r:unknown=JSON.parse(raw);validateProjectArchive(r);if(k!==projectArchiveKey(r.id))throw Error('项目归档身份不一致');if(r.kind==='baseline'){if(baselines.has(r.listId))throw Error('项目基线重复');baselines.add(r.listId)}
    entries.push({id:r.id,kind:r.kind,listId:r.listId,name:r.name,zone:r.zone,capturedAt:r.capturedAt,taskCount:r.tasks.length});if(entries.length>PROJECT_ARCHIVE_LIMIT)throw Error('项目归档目录超出上限');
   }
   if(records.length<4)break;after=records.at(-1)![0];
  }
  return entries;
 };
 async function projectArchiveCatalog(version:Cursor){
  counter(version,'cursor');return read(async t=>{const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');const rows=await readProjectArchives(t);
   return {viewVersion:version,pendingCount:m.pendingCount,rows:rows.sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt)||a.id.localeCompare(b.id))};
  });
 }
 async function readProjectArchive(id:EntityId,version:Cursor){
  uuid(id,'entity');counter(version,'cursor');return read(async t=>{if((await meta(t)).viewVersion!==version)throw Error('view-changed');const r=await get<unknown>(t,projectArchiveKey(id));validateProjectArchive(r);if(r.id!==id)throw Error('项目归档身份不一致');return r});
 }
 async function captureProjectArchive(id:EntityId,listId:EntityId,kind:'baseline'|'review',zone:string,marks:ProjectMark[],notes:string,version:Cursor,at:string){
  uuid(id,'entity');uuid(listId,'entity');counter(version,'cursor');const copied=structuredClone(marks);validateProjectMarks(copied);if(kind!=='baseline'&&kind!=='review'||!validText(notes,8000)||kind==='baseline'&&notes!=='')throw Error('项目归档参数无效');
  const initial=await read(async t=>{
   const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');if(m.pendingCount)throw Error('请先同步待确认操作，再保存项目归档');
   const rows=await readProjectArchives(t);if(rows.length>=PROJECT_ARCHIVE_LIMIT)throw Error('已达50份项目归档上限');if(rows.some(r=>r.id===id))throw Error('项目归档不可覆盖');
   const found=rows.find(r=>r.kind==='baseline'&&r.listId===listId);if(kind==='baseline'&&found)throw Error('项目基线已冻结，不可覆盖');
   const baseline=found?await get<unknown>(t,projectArchiveKey(found.id)):null;if(baseline!==null){validateProjectArchive(baseline);if(baseline.kind!=='baseline'||baseline.id!==found?.id)throw Error('项目基线身份不一致')}
   const list=await get<EntityRow>(t,key('view:',listId));validateRow(list,space);if(list.kind!=='list')throw Error('目标清单不可用');return {name:list.name,baseline,cursor:m.cursor};
  });
  const aggregate=projectArchiveAccumulator(listId,zone,at,copied,kind==='review'?initial.baseline:null);
  for await(const r of reportRows('view-active:',version)){if(r.kind!=='task')throw Error('invalid archive task');aggregate.task(r)}
  if(kind==='review')for await(const r of reportRows('view-kind:focus:',version)){if(r.kind!=='focus')throw Error('invalid archive focus');aggregate.focus(r)}
  const header={format:1 as const,id,listId,name:initial.name,zone,capturedAt:at,cursor:initial.cursor,viewVersion:version};
  const value:ProjectArchive=kind==='baseline'?aggregate.baseline(header):aggregate.review(header,notes);
  return write(async t=>{const m=await meta(t);if(m.viewVersion!==version||m.cursor!==initial.cursor)throw Error('view-changed');if(m.pendingCount)throw Error('请先同步待确认操作，再保存项目归档');if(await t.get(projectArchiveKey(id))!==undefined)throw Error('项目归档不可覆盖');await put(t,projectArchiveKey(id),value);m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);return value});
 }
 async function projectForecast(query:ProjectForecastQuery,version:Cursor,now:number,signal?:AbortSignal){
  const q=structuredClone(query);validateProjectForecast(q);counter(version,'cursor');
  const name=await read(async t=>{if((await meta(t)).viewVersion!==version)throw Error('view-changed');const r=await get<EntityRow>(t,key('view:',q.listId));validateRow(r,space);if(r.kind!=='list')throw Error('目标清单不可用');return r.name});
  const aggregate=projectForecastAccumulator(q,now);
  for(const prefix of ['view-active:','view-kind:calendar:','view-kind:focus:'])for await(const r of reportRows(prefix,version)){
   signal?.throwIfAborted();if(r.kind==='task')aggregate.task(r);else if(r.kind==='calendar')aggregate.calendar(r);else if(r.kind==='focus')aggregate.focus(r);else throw Error('invalid forecast fact');
  }
  // Only frozen pre-work estimate evidence is used for optional calibration.
  let calibration={count:0,factor:null as number|null};
  if(q.historical){const stats=await statisticsWorkspace(q.date,q.zone,version,signal),samples=frozenDurationSamples(stats.data,durationSamples(stats.data,q.date)).filter((s:{completedAt:number})=>s.completedAt<=now),f=durationForecast(samples,10000);calibration={count:Math.min(500,samples.length),factor:f&&f.median>0?f.median/10000:null}}
  const pendingCount=await read(async t=>{const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');return m.pendingCount});
  signal?.throwIfAborted();const result=aggregate.result(version,pendingCount,calibration);
  const labels:Record<string,string>={[q.listId]:name};
  for(const p of result.projects){signal?.throwIfAborted();if(Object.hasOwn(labels,p.listId))continue;labels[p.listId]=await read(async t=>{if((await meta(t)).viewVersion!==version)throw Error('view-changed');const r=await get<EntityRow>(t,key('view:',p.listId));validateRow(r,space);if(r.kind!=='list')throw Error('invalid forecast list');return r.name})}
  await checkReportVersion(version);signal?.throwIfAborted();return {...result,labels};
 }
 async function weeklyPlanning(query:WeeklyQuery,expectedVersion:Cursor,now:number,signal?:AbortSignal){
  counter(expectedVersion,'cursor');const aggregate=weeklyAccumulator(structuredClone(query),now);
  for(const prefix of ['view-active:','view-kind:calendar:','view-kind:focus:'])for await(const row of reportRows(prefix,expectedVersion)){
   signal?.throwIfAborted();
   if(row.kind==='task')aggregate.task(row);else if(row.kind==='calendar')aggregate.calendar(row);else if(row.kind==='focus')aggregate.focus(row);else throw Error('invalid weekly fact');
  }
  const pending=await read(async t=>{const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');return m.pendingCount});
  signal?.throwIfAborted();return aggregate.result(expectedVersion,pending);
 }
 async function smartPlanning(input:SmartQuery,expectedVersion:Cursor,now:number,signal?:AbortSignal){
  const q=structuredClone(input);validateSmartQuery(q);counter(expectedVersion,'cursor');
  const aggregate=weeklyAccumulator({date:q.date,days:q.days,zone:q.zone,week:q.week},now,q);
  for(const prefix of ['view-active:','view-kind:calendar:','view-kind:focus:'])for await(const row of reportRows(prefix,expectedVersion)){
   signal?.throwIfAborted();
   if(row.kind==='task')aggregate.task(row);else if(row.kind==='calendar')aggregate.calendar(row);else if(row.kind==='focus')aggregate.focus(row);else throw Error('invalid smart planning fact');
  }
  const pending=await read(async t=>{const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');return m.pendingCount});
  signal?.throwIfAborted();return aggregate.smartResult(expectedVersion,pending);
 }
 async function executeSmartPlanning(query:SmartQuery,expected:Placement[],selected:EntityId[],version:Cursor,operationId:OperationId,at:string){
  const proposal=structuredClone(expected),ids=structuredClone(selected),model=await smartPlanning(query,version,Date.parse(at)),command=smartCommand(model,proposal,ids);
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==version||m.pendingCount!==0)throw Error('view-changed');
   for(const id of ids){
    const confirmed=await get<EntityRow>(t,key('confirmed:',id)),row=await get<EntityRow>(t,key('view:',id));
    if(!confirmed||!row||row.kind!=='task'||row.revision!==proposal.find(p=>p.id===id)?.revision||canonical(row)!==canonical(confirmed)||await t.get(key('tail:',id))!==undefined||await t.get(key('batch-lock:',id))!==undefined)throw Error('任务未确认或已经变化');
   }
   return stage(t,operationId,command,at,'application',version);
  });
 }
 async function executeWeeklyReflow(query:WeeklyQuery,expected:Move[],version:Cursor,operationId:OperationId,at:string){
  const proposal=structuredClone(expected),model=await weeklyPlanning(query,version,Date.parse(at)),command=reflowCommand(model,proposal);
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==version||m.pendingCount!==0)throw Error('view-changed');
   for(const move of proposal){
    const confirmed=await get<EntityRow>(t,key('confirmed:',move.id)),row=await get<EntityRow>(t,key('view:',move.id));
    if(!confirmed||!row||row.kind!=='task'||row.revision!==move.revision||canonical(row)!==canonical(confirmed)||await t.get(key('tail:',move.id))!==undefined||await t.get(key('batch-lock:',move.id))!==undefined)throw Error('任务未确认或已经变化');
   }
   return stage(t,operationId,command,at,'application',version);
  });
 }
 async function goalProgress(dates:readonly string[],timeZone:string,expectedVersion:Cursor){
  counter(expectedVersion,'cursor');const aggregate=goalProgressAccumulator([...dates],timeZone);
  for await(const row of reportRows('view-active:',expectedVersion)){if(row.kind!=='task')throw Error('invalid goal task index');aggregate.task(row)}
  for await(const row of reportRows('view-kind:focus:',expectedVersion)){if(row.kind!=='focus')throw Error('invalid goal focus index');aggregate.focus(row)}
  await checkReportVersion(expectedVersion);
  return aggregate.result();
 }
 // Bundle definitions are local, while instantiated tasks are ordinary
 // synced entities in one existing transaction. Never split an instance.
 const bundleTemplates=async(t:RecordTransaction)=>{const rows=await get<unknown>(t,'bundle-templates')??[];validateBundles(rows);return rows};
 async function bundleTemplateModel(version:Cursor){
  counter(version,'cursor');return read(async t=>{const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');
   const rows=await bundleTemplates(t),tags:Record<string,string|null>={};
   for(const id of new Set(rows.flatMap(b=>b.nodes.flatMap(n=>n.tagIds)))){const r=await get<EntityRow>(t,key('view:',id));if(r){validateRow(r,space);tags[id]=r.kind==='tag'?r.name:null}else tags[id]=null}
   return {viewVersion:version,rows,tags};
  });
 }
 async function saveBundleTemplate(id:EntityId,value:BundleTemplate|null,version:Cursor){
  uuid(id,'entity');counter(version,'cursor');const copy=structuredClone(value);if(copy){validateBundle(copy);if(copy.id!==id)throw Error('组合模板身份不一致')}
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');const rows=await bundleTemplates(t);
   if(!copy&&!rows.some(r=>r.id===id))throw Error('组合模板不存在');
   if(copy)for(const ref of new Set(copy.nodes.flatMap(n=>n.tagIds))){const r=await get<EntityRow>(t,key('view:',ref));validateRow(r,space);if(r.kind!=='tag')throw Error('标签不可用')}
   const next=copy?[...rows.filter(r=>r.id!==id),copy]:rows.filter(r=>r.id!==id);validateBundles(next);
   await put(t,'bundle-templates',next);m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
  });
 }
 async function bundlePreviewIn(t:RecordTransaction,input:BundleInput,version:Cursor){
  if((await meta(t)).viewVersion!==version)throw Error('view-changed');
  const template=(await bundleTemplates(t)).find(r=>r.id===input.templateId);if(!template)throw Error('组合模板不存在');
  const list=await get<EntityRow>(t,key('view:',input.listId));validateRow(list,space);if(list.kind!=='list')throw Error('目标清单不可用');
  for(const ref of new Set(template.nodes.flatMap(n=>n.tagIds))){const r=await get<EntityRow>(t,key('view:',ref));validateRow(r,space);if(r.kind!=='tag')throw Error('标签不可用')}
  return bundlePreview(template,input,list.name);
 }
 async function previewBundle(input:BundleInput,version:Cursor){
  const copy=structuredClone(input);validateBundleInput(copy);counter(version,'cursor');return read(t=>bundlePreviewIn(t,copy,version));
 }
 async function executeBundle(input:BundleInput,expected:BundlePreview,version:Cursor,operationId:OperationId,at:string){
  const copy=structuredClone(input),proposal=structuredClone(expected);validateBundleInput(copy);counter(version,'cursor');
  return write(async t=>{
   const current=await bundlePreviewIn(t,copy,version);if(!sameBundlePreview(current,proposal))throw Error('组合预览已变化，请重新预览');
   const ids=Array.from({length:current.entityCount},()=>uuid(crypto.randomUUID(),'entity'));
   return stage(t,operationId,bundleCommand(current,ids),at,'application',version);
  });
 }
 // Local project goals are independent of general period targets and sync.
 const projectGoals=async(t:RecordTransaction)=>{const rows=await get<unknown>(t,'project-goals')??[];validateProjectGoals(rows);return rows};
 async function projectGoalModel(period:string,cutoff:string,zone:string,expectedVersion:Cursor,signal?:AbortSignal){
  counter(expectedVersion,'cursor');if(!validGoalPeriod(period)||!civilDay(cutoff)||!cutoff.startsWith(period))throw Error('项目目标周期不匹配');
  const initial=await read(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   const goals=(await projectGoals(t)).filter(g=>g.period===period),labels:Record<string,string|null>={};
   for(const g of goals)for(const [ids,kind] of [[g.listIds,'list'],[g.taskIds,'task']] as const)for(const id of ids){
    signal?.throwIfAborted();if(Object.hasOwn(labels,id))continue;const r=await get<EntityRow>(t,key('view:',id));
    if(r){validateRow(r,space);labels[id]=r.kind===kind?(r.kind==='list'?r.name:r.status==='deleted'?null:r.title):null}else labels[id]=null;
    if(kind==='task'&&r?.kind==='task'&&r.status!=='deleted'&&!Object.hasOwn(labels,r.listId)){
     const owner=await get<EntityRow>(t,key('view:',r.listId));validateRow(owner,space);if(owner.kind!=='list')throw Error('invalid project goal owner');labels[r.listId]=owner.name;
    }
   }
   return {goals,labels,pendingCount:m.pendingCount};
  });
  const aggregate=projectGoalAccumulator(initial.goals,cutoff,zone);
  if(initial.goals.length)for(const prefix of ['view-active:','view-kind:focus:'])for await(const row of reportRows(prefix,expectedVersion)){
   signal?.throwIfAborted();if(row.kind==='task')aggregate.task(row);else if(row.kind==='focus')aggregate.focus(row);else throw Error('invalid goal fact');
  }
  await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  return {viewVersion:expectedVersion,period,cutoff,zone,labels:initial.labels,pendingCount:initial.pendingCount,rows:aggregate.result()};
 }
 async function saveProjectGoal(id:EntityId,value:ProjectGoal|null,expectedVersion:Cursor){
  uuid(id,'entity');counter(expectedVersion,'cursor');const copy=structuredClone(value);
  if(copy!==null){validateProjectGoal(copy);if(copy.id!==id)throw Error('目标身份不一致')}
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   const rows=await projectGoals(t),old=rows.find(r=>r.id===id);
   if(!copy&&!old)throw Error('目标已不存在');
   if(copy){
    if(old&&old.period!==copy.period)throw Error('不能改变已有目标周期');
    for(const [ids,kind,prior] of [[copy.listIds,'list',old?.listIds??[]],[copy.taskIds,'task',old?.taskIds??[]]] as const)for(const ref of ids){
     if(prior.includes(ref))continue;const r=await get<EntityRow>(t,key('view:',ref));validateRow(r,space);
     if(r.kind!==kind||r.kind==='task'&&r.status==='deleted')throw Error('目标关联已不可用');
    }
   }
   const next=copy?[...rows.filter(r=>r.id!==id),copy]:rows.filter(r=>r.id!==id);validateProjectGoals(next);
   await put(t,'project-goals',next);m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
  });
 }
 // Immutable daily local baseline; not part of the synced entity image.
 // A complete, version-fenced scan is committed with its cursor and a quota
 // counter in one transaction. A peer tab cannot replace a saved baseline.
 const baselineKey=(date:string)=>'plan-baseline:'+date;
 async function freezePlanBaseline(date:string,zone:string,expectedVersion:Cursor,at:string){
  counter(expectedVersion,'cursor');const aggregate=planBaselineAccumulator(date,zone,at);
  for await(const row of reportRows('view-active:',expectedVersion)){
   if(row.kind!=='task')throw Error('invalid baseline task index');aggregate.task(row);
  }
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   if(m.pendingCount!==0)throw Error('请先同步待确认操作，再冻结计划');
   if(await t.get(baselineKey(date))!==undefined)throw Error('当天计划基线已冻结，不可覆盖');
   const storedCount=await get<number>(t,'plan-baseline-count');
   if(storedCount===undefined&&(await t.scan('plan-baseline:',1)).length)throw Error('计划基线计数缺失，原记录保留');
   const count=storedCount??0;
   if(!Number.isSafeInteger(count)||count<0||count>BASELINE_LIMIT)throw Error('计划基线计数异常，原记录保留');
   if(count===BASELINE_LIMIT)throw Error('已达到366份计划基线上限，原记录保留');
   const value=aggregate.result(m.cursor,m.viewVersion);
   await put(t,baselineKey(date),value);await put(t,'plan-baseline-count',count+1);
   m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);return value;
  });
 }
 async function reviewModel(period:ReviewRange,previous:ReviewRange,today:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();counter(expectedVersion,'cursor');const aggregate=reviewAccumulator(structuredClone(period),structuredClone(previous),today,timeZone);
  const base=await read(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   if(period.since!==period.until){
    const values:PlanBaseline[]=[],otherZoneDates:string[]=[];
    for(let date=period.since;date<=period.until;date=baselineShiftDay(date,1)){
     signal?.throwIfAborted();const value=await get<PlanBaseline>(t,baselineKey(date));if(value===undefined)continue;
     validateBaseline(value);if(value.date!==date)throw Error('计划基线身份不一致');
     if(value.zone===timeZone)values.push(value);else otherZoneDates.push(date);
    }
    return {value:null,values,otherZoneDates,blocked:null,pendingCount:m.pendingCount};
   }
   const value=await get<PlanBaseline>(t,baselineKey(period.since));
   if(value!==undefined){validateBaseline(value);if(value.date!==period.since)throw Error('计划基线身份不一致');if(value.zone!==timeZone)return {value:null,values:[],otherZoneDates:[period.since],blocked:'基线时区为 '+value.zone+'，请在原时区查看',pendingCount:m.pendingCount};return {value,values:[value],otherZoneDates:[],blocked:null,pendingCount:m.pendingCount}}
   return {value:null,values:[],otherZoneDates:[],blocked:period.since!==today?'不能补录过去日期的计划基线':m.pendingCount?'请先同步待确认操作':null,pendingCount:m.pendingCount};
  });
  const comparison=base.value?baselineComparison(base.value):null;
  const periodComparison=periodBaselineComparison(period.since,period.until,base.values,base.otherZoneDates);
  const flags=await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');return {statistics:await t.get(statisticsReady)==='1',review:await t.get(reviewReady)==='1'}});
  const indexed=flags.statistics;
  const baselineIds=new Set(base.values.flatMap(b=>b.tasks.map(t=>t.id)));
  const consumeEntity=(row:TaskRow)=>{aggregate.action(row);comparison?.task(row);periodComparison.task(row)};
  if(flags.review){
   // Pair the compact page with the authoritative lifecycle directory.
   // A missing, extra or reordered fact is an error, not a partial report.
   let after:string|undefined;
   for(;;){
    signal?.throwIfAborted();
    const page=await read(async t=>{
     if((await meta(t)).viewVersion!==expectedVersion||await t.get(reviewReady)!=='1')throw Error('view-changed');
     const active=await t.scan('view-active:',201,after===undefined?undefined:'view-active:'+after);
     const facts=await t.scan(reviewPrefix,201,after===undefined?undefined:reviewPrefix+after);
     if(active.length!==facts.length||active.some(([k],i)=>k.slice('view-active:'.length)!==facts[i][0].slice(reviewPrefix.length)))throw Error('incomplete review task index');
     for(let i=0;i<Math.min(200,facts.length);i++){
      signal?.throwIfAborted();
      const [k,raw]=facts[i],fact=readReviewTask(k,raw);
      if(uuid(JSON.parse(active[i][1]),'entity')!==fact.id)throw Error('invalid review task owner');
      aggregate.task(fact);
      if(baselineIds.has(fact.id)||aggregate.needsAction(fact)){
       const row=await get<EntityRow>(t,key('view:',fact.id));validateRow(row,space);
       if(row.kind!=='task'||lifecycleIndex(row)!==active[i][0]||canonical(reviewTaskFact(row))!==canonical(fact))throw Error('invalid review task entity');
       consumeEntity(row);
      }
     }
     return facts.length>200?facts[199][0].slice(reviewPrefix.length):undefined;
    });
    signal?.throwIfAborted();if(page===undefined)break;after=page;
   }
  }else for await(const row of reportRows('view-active:',expectedVersion,signal)){
   if(row.kind!=='task')throw Error('unexpected review task');aggregate.task(reviewTaskFact(row));consumeEntity(row);
  }
  const focusFact=(fact:import('../../core/v3/statistics.ts').StatisticsFocus)=>{aggregate.focusFact(fact);comparison?.focusFact(fact);periodComparison.focusFact(fact)};
  if(indexed){for await(const fact of statisticsRows('focus',expectedVersion,readStatisticsFocus,signal))focusFact(fact)}
  else for await(const row of reportRows('view-kind:focus:',expectedVersion,signal)){
   if(row.kind!=='focus')throw Error('unexpected review focus');const fact=statisticsFocus(row);if(fact)focusFact(fact);
  }
  for(const prefix of ['view-kind:list:','view-kind:habit:'])for await(const row of reportRows(prefix,expectedVersion,signal)){
   if(row.kind==='list')aggregate.list(row);else if(row.kind==='habit')aggregate.habit(row);else throw Error('unexpected report catalog');
  }
  if(indexed){for await(const fact of statisticsRows('checkin',expectedVersion,readStatisticsCheckin,signal))aggregate.checkin(fact)}
  else for await(const row of reportRows('view-checkin:',expectedVersion,signal)){
   if(row.kind!=='checkin')throw Error('unexpected report checkin');aggregate.checkin(row);
  }
  for await(const row of reportRows('view-kind:calendar:',expectedVersion,signal)){
   if(row.kind!=='calendar')throw Error('unexpected report calendar');aggregate.calendar(row);
  }
  signal?.throwIfAborted();await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  const result=aggregate.result(expectedVersion),baseline=comparison?.result()??null;
  if(baseline){
   const {capturedAt,cursor}=baseline.baseline;
   result.r.notes.push('计划基线冻结于 '+capturedAt+'（游标 '+cursor+'，仅本机）：原计划 '+baseline.planned+' 项 / '+baseline.plannedMinutes+' 分钟；当前本机状态显示当天完成 '+baseline.completed+' 项，计划属性已变更 '+baseline.changed+' 项，当前缺失 '+baseline.missing+' 项。');
   if(base.pendingCount)result.r.notes.push('当前对照包含本机 '+base.pendingCount+' 项待同步操作，可能因冲突而变化；冻结基线不受影响。');
   result.r.notes.push('冻结后有绑定专注且当天完成的样本 '+baseline.matched+' 项；原估计 '+baseline.estimated+' 分钟，已记录专注 '+Math.round(baseline.recorded*10)/10+' 分钟。未记录或冻结前的投入不计入偏差，不代表全部工时。');
  }
  const baselinePeriod=periodComparison.result();
  if(period.since!==period.until){
   const b=baselinePeriod;
   result.r.notes.push('本机计划基线覆盖 '+b.frozen+'/'+b.dates.length+' 天（其他时区及未冻结日期不计入）；原计划 '+b.planned+' 任务日 / '+b.plannedMinutes+' 分钟，当日完成 '+b.completed+' 任务日，计划属性变更 '+b.changed+'，当前缺失 '+b.missing+'。重复安排的任务按任务日计数。');
   result.r.notes.push('有效绑定专注样本 '+b.matched+' 项，原估计 '+b.estimated+' 分钟，冻结后记录投入 '+Math.round(b.recorded*10)/10+' 分钟；重叠会话、未知投入不计。');
   if(base.pendingCount)result.r.notes.push('当前对照包含 '+base.pendingCount+' 项待同步操作，可能变化；冻结记录不变。');
  }
  return {...result,baseline,baselinePeriod,baselineBlocked:base.blocked,baselinePendingCount:base.pendingCount};
 }
 const archiveRestoreStatus=()=>read(async t=>{const m=await meta(t);return {viewVersion:m.viewVersion,pendingCount:m.pendingCount,hasConflicts:await hasUnresolvedConflicts(t,device)}});
 async function importArchiveTasks(incoming:ContentImage,selection:EntityId[],target:EntityId,expected:Cursor,operationId:OperationId,at:string){
  const ids=structuredClone(selection);validateImportSelection(ids);uuid(target,'entity');
  // WebCrypto must run outside the IndexedDB write transaction.
  const mappings=await archiveImportMappings(space,incoming,ids);
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==counter(expected,'cursor'))throw Error('view-changed');
   if(m.pendingCount!==0||await hasUnresolvedConflicts(t,device))throw Error('请先同步并处理冲突，再导入归档任务');
   const rows=new Map<EntityId,EntityRow>();
   for(const id of new Set([target,...mappings.flatMap(m=>[m.sourceId,m.targetId])])){
    const row=await get<EntityRow>(t,key('view:',id));if(row){validateRow(row,space);rows.set(id,row)}
   }
   const command=archiveImportCommand(space,rows,incoming,target,mappings);
   return stage(t,operationId,command,at,'application',expected);
  });
 }
 async function restoreArchiveFields(incoming:ContentImage,selection:RestoreSelection[],expected:Cursor,operationId:OperationId,at:string){
  validateRestoreSelection(selection);
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==counter(expected,'cursor'))throw Error('view-changed');
   if(m.pendingCount!==0||await hasUnresolvedConflicts(t,device))throw Error('请先同步并处理冲突，再恢复归档属性');
   const rows=new Map<EntityId,EntityRow>();
   for(const item of selection){
    const row=await get<EntityRow>(t,key('view:',item.id));
    if(row){validateRow(row,space);rows.set(item.id,row)}
    if(await t.get(key('tail:',item.id))!==undefined||await t.get(key('batch-lock:',item.id))!==undefined)throw Error('任务尚有待确认修改');
   }
   const command=archiveRestoreCommand(space,rows,incoming,selection);
   return stage(t,operationId,command,at,'application',expected);
  });
 }
 async function contentImage(signal?:AbortSignal):Promise<ContentImage>{
  signal?.throwIfAborted();const initial=await read(meta),rows:EntityRow[]=[];let after:string|undefined,bytes=0;
  for(;;){
   signal?.throwIfAborted();
   const page=await read(async t=>{
    if((await meta(t)).viewVersion!==initial.viewVersion)throw Error('view-changed');
    const entries=await t.scan('view:',201,after);
    return entries;
   });
   for(const [k,raw] of page.slice(0,200)){
    signal?.throwIfAborted();bytes+=new TextEncoder().encode(raw).byteLength;
    if(rows.length>=ARCHIVE_ROWS||bytes>ARCHIVE_LIMIT)throw Error('内容归档超过本机安全上限，未导出部分数据');
    const r:unknown=JSON.parse(raw);validateRow(r,space);if(k!==key('view:',r.id))throw Error('invalid content image key');rows.push(r);
   }
   if(page.length<=200)break;after=page[199][0];
  }
  signal?.throwIfAborted();await checkReportVersion(initial.viewVersion);signal?.throwIfAborted();
  return {workspaceId:space,cursor:initial.cursor,viewVersion:initial.viewVersion,pendingCount:initial.pendingCount,rows};
 }
 // Use the same fenced reader for detail, queue and recovery budget.
 // During incremental upgrade, a complete fallback scan is mandatory.
 async function* taskFocusRows(ids:EntityId[],expectedVersion:Cursor,signal?:AbortSignal){
  if(!ids.length)return;
  signal?.throwIfAborted();
  const ready=await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');return await t.get(taskFocusReady)==='1'});
  const wanted=new Set(ids);
  for(const prefix of ready?ids.map(id=>taskFocusPrefix+id+':'):['view-kind:focus:']){
   for await(const r of reportRows(prefix,expectedVersion)){
    signal?.throwIfAborted();if(r.kind!=='focus')throw Error('invalid focus index');
    // Yield examined rows as well so both paths retain their scan budget.
    yield {row:r,matched:!!r.taskId&&wanted.has(r.taskId)&&r.status==='finished'&&!!r.endedAt&&r.cycle?.phase!=='break'};
   }
  }
 }
 // Compact statistics facts preserve list/rank/id order. Only skip rows
 // proven irrelevant to BOTH title matches and the independent backlog count.
 // Hold status is absent from these facts: verify all possible contributors.
 async function* focusCandidateRows(today:string,day:ReturnType<typeof dayProjector>,wanted:Set<EntityId>,needle:string,expectedVersion:Cursor,signal?:AbortSignal){
  signal?.throwIfAborted();
  const flags=await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');return {stats:needle!==''&&await t.get(statisticsReady)==='1',browse:await t.get(browseReady)==='1'}});
  if(!flags.stats){
   for await(const r of reportRows(flags.browse?browsePrefix+'pending:':'view-active:',expectedVersion)){
    signal?.throwIfAborted();if(r.kind!=='task')throw Error('invalid focus task index');yield r;
   }
   return;
  }
  // Both indexes share the list/rank/id suffix. When both are ready,
  // enumerate only pending keys and point-read their compact statistics facts.
  // This narrows the existing scan budget rather than increasing it.
  const statPrefix=statisticsPrefix+'task:',pendingPrefix=browsePrefix+'pending:',prefix=flags.browse?pendingPrefix:statPrefix;let after:string|undefined;
  for(;;){
   signal?.throwIfAborted();
   const page=await read(async t=>{
    if((await meta(t)).viewVersion!==expectedVersion||await t.get(statisticsReady)!=='1'||flags.browse&&await t.get(browseReady)!=='1')throw Error('view-changed');
    const keys=await t.scan(prefix,201,after),rows:(TaskRow|null)[]=[];
    for(const [indexKey,indexRaw] of keys.slice(0,200)){
     signal?.throwIfAborted();
     const k=flags.browse?statPrefix+indexKey.slice(pendingPrefix.length):indexKey;
     const raw=flags.browse?await t.get(k):indexRaw;
     if(raw===undefined)throw Error('missing focus candidate fact');
     const f=readStatisticsTask(k,raw);
     if(flags.browse){
      const candidate=browseCandidate(indexKey,indexRaw,'pending');
      if(f.status!=='pending'||candidate.id!==f.id||candidate.facts.listId!==f.listId||canonical(candidate.facts.start)!==canonical(f.start))throw Error('inconsistent focus candidate indexes');
     }
     const date=day(f.start),matches=f.title.normalize('NFC').toLocaleLowerCase().includes(needle);
     if(f.status!=='pending'||wanted.has(f.id)||!matches&&(!date||date>today)){rows.push(null);continue}
     const r=await get<EntityRow>(t,key('view:',f.id));validateRow(r,space);
     const fact=statisticsRecord(r);
     if(r.kind!=='task'||fact?.key!==k||canonical(fact.value)!==raw)throw Error('invalid focus candidate fact');
     rows.push(r);
    }
    return {rows,next:keys.length>200?keys[199][0]:undefined};
   });
   yield* page.rows;
   if(!page.next)break;after=page.next;
  }
 }
 const focusQueueModel=(ids:EntityId[],today:string,timeZone:string,text:string,expectedVersion:Cursor,signal?:AbortSignal,since?:string)=>readFocusQueue(ids,today,timeZone,text,expectedVersion,signal,since,true);
 async function readFocusQueue(ids:EntityId[],today:string,timeZone:string,text:string,expectedVersion:Cursor,signal?:AbortSignal,since?:string,includeCandidates=true){
  counter(expectedVersion,'cursor');if(!civilDay(today)||!Array.isArray(ids)||ids.length>100||new Set(ids).size!==ids.length||typeof text!=='string'||text.length>200)throw Error('invalid focus queue query');
  for(const id of ids)uuid(id,'entity');const day=dayProjector(timeZone),wanted=new Set(ids),needle=text.normalize('NFC').trim().toLocaleLowerCase();
  const snapshot=await read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   const rows=[];
   for(const id of ids){
    signal?.throwIfAborted();const row=await get<EntityRow>(t,key('view:',id));
    if(!row||row.kind!=='task'){rows.push({id,title:'已移除任务',status:'missing' as const,budget:0,blocked:true,revision:null,confirmed:false});continue}
    validateRow(row,space);let blocked=false;
    const confirmedRow=async(r:EntityRow)=>canonical(await get<EntityRow>(t,key('confirmed:',r.id))??null)===canonical(r)&&await t.get(key('tail:',r.id))===undefined&&await t.get(key('batch-lock:',r.id))===undefined;
    let confirmed=await confirmedRow(row);
    const held=row.status==='pending'&&executionHeld(row,today);
    for(const dep of row.dependsOn){const r=await get<EntityRow>(t,key('view:',dep));if(r?.kind!=='task'||r.status!=='completed'){blocked=true;break}if(!await confirmedRow(r))confirmed=false}
    rows.push({id,title:row.title,status:row.status,budget:row.durationMinutes*60,blocked,held,revision:row.revision,confirmed});

   }
   const runningId=await get<EntityId>(t,'view-business:focus:running');let switchReady=false;
   if(runningId){
    const confirmed=await get<EntityRow>(t,key('confirmed:',runningId)),current=await get<EntityRow>(t,key('view:',runningId));
    switchReady=confirmed?.kind==='focus'&&current?.kind==='focus'&&current.status==='running'&&current.ownerDeviceId===device&&canonical(confirmed)===canonical(current)&&await t.get(key('tail:',runningId))===undefined&&await t.get(key('batch-lock:',runningId))===undefined;
   }
   return {rows,switchReady};
  });
  const choices:{id:EntityId;title:string;day:string|null}[]=[],backlog:EntityId[]=[],totals=new Map<EntityId,number>(),subsequent=new Map<EntityId,number>();let matched=0,backlogCount=0,examined=0;
  const count=()=>{if(++examined>100000)throw Error('专注队列超过安全读取上限，请缩小工作空间；未生成不完整预算')};
  if(includeCandidates)for await(const r of focusCandidateRows(today,day,wanted,needle,expectedVersion,signal)){
   signal?.throwIfAborted();count();
   if(!r||r.status!=='pending'||wanted.has(r.id)||executionHeld(r,today))continue;
   const date=day(r.start);if(date&&date<=today){backlogCount++;if(backlog.length<100)backlog.push(r.id)}
   if(!r.title.normalize('NFC').toLocaleLowerCase().includes(needle))continue;
   matched++;if(choices.length<100)choices.push({id:r.id,title:r.title,day:date});
  }
  for await(const {row:r,matched} of taskFocusRows(ids,expectedVersion,signal)){
   count();
   if(matched&&r.taskId){
    const ms=focusActiveMs(r);totals.set(r.taskId,(totals.get(r.taskId)??0)+ms);
    if(since&&r.startedAt>=since)subsequent.set(r.taskId,(subsequent.get(r.taskId)??0)+ms);
   }
  }
  signal?.throwIfAborted();await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  return {viewVersion:expectedVersion,switchReady:snapshot.switchReady,rows:snapshot.rows.map(r=>({...r,actual:Math.floor((totals.get(r.id)??0)/1000),actualMs:totals.get(r.id)??0,...(since?{subsequentMs:subsequent.get(r.id)??0}:{})})),choices,matched,backlog,backlogCount};
 }
 // Explicit task-detail query: all saved effective focus, with only the
 // newest 20 source rows retained. Same budget semantics as the focus queue.
 async function taskFocusModel(id:EntityId,expectedVersion:Cursor,signal?:AbortSignal){
  uuid(id,'entity');counter(expectedVersion,'cursor');signal?.throwIfAborted();
  const task=await read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!=='task')throw Error('invalid focus task');
   return {id:row.id,revision:row.revision,budgetMs:row.durationMinutes*60000};
  });
  type Source={id:EntityId;startedAt:string;endedAt:string;activeMs:number;habitCredit:FocusRow['habitCredit']|null};
  const recent:Source[]=[];let actualMs=0,count=0,examined=0;
  for await(const {row:r,matched} of taskFocusRows([id],expectedVersion,signal)){
   if(++examined>100000)throw Error('任务专注超过100000条读取预算，未生成不完整结果');
   if(!matched||!r.endedAt)continue;
   const activeMs=focusActiveMs(r);actualMs+=activeMs;count++;
   if(!Number.isSafeInteger(actualMs))throw Error('专注累计溢出');
   recent.push({id:r.id,startedAt:r.startedAt,endedAt:r.endedAt,activeMs,habitCredit:r.habitCredit??null});
   recent.sort((a,b)=>b.startedAt.localeCompare(a.startedAt)||a.id.localeCompare(b.id));if(recent.length>20)recent.pop();
  }
  signal?.throwIfAborted();await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  return {viewVersion:expectedVersion,...task,actualMs,count,remainingMs:Math.max(0,task.budgetMs-actualMs),overrunMs:Math.max(0,actualMs-task.budgetMs),recent};
 }
 async function focusSessionHistory(expectedVersion:Cursor,after?:EntityId,signal?:AbortSignal){
  counter(expectedVersion,'cursor');if(after)uuid(after,'entity');
  const anchor=after?await read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   const r=await get<EntityRow>(t,key('view:',after));validateRow(r,space);
   if(r.kind!=='focus'||r.queuePlan?.sessionId!==r.id)throw Error('invalid session history anchor');return focusTimeIndex(r)!;
  }):null;
  // A ready directory supplies exact total and ordered page keys without
  // decoding unrelated timer bodies. Validate selected roots against rows.
  const indexed=await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');return await t.get(sessionReady)==='1'});
  const roots:FocusRow[]=[];let scanned=0,total=0;
  if(indexed){
   const rootAnchor=anchor?sessionRootPrefix+anchor.slice('view-focus:'.length):null;
   let cursor:string|undefined;
   for(;;){
    signal?.throwIfAborted();
    const batch=await read(async t=>{
     if((await meta(t)).viewVersion!==expectedVersion||await t.get(sessionReady)!=='1')throw Error('view-changed');
     const keys=await t.scan(sessionRootPrefix,201,cursor);
     for(const [k,raw] of keys.slice(0,200)){
      signal?.throwIfAborted();if(++total>100000)throw Error('连续会话历史超过100000条根节点读取预算');
      const id=uuid(JSON.parse(raw),'entity'),suffix=k.slice(sessionRootPrefix.length);
      if(!/^\d{16}:/.test(suffix)||suffix.slice(17)!==id)throw Error('invalid session root index');
      if(roots.length>=21||rootAnchor&&k<=rootAnchor)continue;
      const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
      if(row.kind!=='focus'||sessionRootIndex(row)!==k)throw Error('invalid session root index');
      roots.push(row);
     }
     return keys.length>200?keys[199][0]:undefined;
    });
    if(!batch)break;cursor=batch;
   }
  }else for await(const r of reportRows('view-kind:focus:',expectedVersion)){
   signal?.throwIfAborted();if(++scanned>100000)throw Error('连续会话历史超过100000条计时读取预算');
   if(r.kind!=='focus')throw Error('invalid focus history index');
   if(r.queuePlan?.sessionId!==r.id)continue;
   total++;if(anchor&&focusTimeIndex(r)!<=anchor)continue;
   roots.push(r);roots.sort((a,b)=>focusTimeIndex(a)!.localeCompare(focusTimeIndex(b)!));if(roots.length>21)roots.pop();
  }
  const page=roots.slice(0,20),selected=new Map(page.map(r=>[r.id,[] as FocusRow[]]));
  if(page.length){
   scanned=0;
   const prefixes=indexed?page.map(r=>sessionPhasePrefix+r.id+':'):['view-kind:focus:'];
   for(const prefix of prefixes)for await(const r of reportRows(prefix,expectedVersion)){
    signal?.throwIfAborted();if(++scanned>100000)throw Error('连续会话历史超过100000条计时读取预算');
    if(r.kind!=='focus')throw Error('invalid focus history index');
    const bucket=r.queuePlan&&selected.get(r.queuePlan.sessionId);
    if(bucket){if(bucket.length>=39)throw Error('invalid focus session phase count');bucket.push(r)}
   }
  }
  const summaries=page.map(root=>focusSessionSummary(root,selected.get(root.id)!)),titles=new Map<EntityId,string>();
  for(const id of new Set(summaries.flatMap(r=>r.tasks.map(t=>t.id)))){
   signal?.throwIfAborted();
   titles.set(id,await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');const r=await get<EntityRow>(t,key('view:',id));return r?.kind==='task'?r.title:'任务已不可读取'}));
  }
  await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  return {viewVersion:expectedVersion,total,next:roots.length>20?page.at(-1)!.id:null,rows:summaries.map(r=>({...r,tasks:r.tasks.map(t=>({...t,title:titles.get(t.id)!}))}))};
 }
 async function focusRecoveryModel(sessionId:EntityId,today:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal){
  uuid(sessionId,'entity');counter(expectedVersion,'cursor');
  const root=await read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   if(await get<EntityId>(t,'view-business:focus:running'))throw Error('请先结束当前计时');
   const r=await get<EntityRow>(t,key('view:',sessionId));validateRow(r,space);
   if(r.kind!=='focus'||r.queuePlan?.sessionId!==r.id)throw Error('invalid recovery session');return r;
  });
  const indexed=await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');return await t.get(sessionReady)==='1'});
  const records:FocusRow[]=[];let scanned=0;
  for await(const r of reportRows(indexed?sessionPhasePrefix+sessionId+':':'view-kind:focus:',expectedVersion)){
   signal?.throwIfAborted();if(++scanned>100000)throw Error('会话恢复超过计时读取预算');
   if(r.kind!=='focus')throw Error('invalid focus index');if(r.queuePlan?.sessionId!==sessionId)continue;
   if(records.length>=39)throw Error('invalid recovery phase count');
   await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
    if(canonical(await get<EntityRow>(t,key('confirmed:',r.id))??null)!==canonical(r)||await t.get(key('tail:',r.id))!==undefined||await t.get(key('batch-lock:',r.id))!==undefined)throw Error('原会话尚未同步确认');
   });
   records.push(r);
  }
  const summary=focusSessionSummary(root,records);
  if(summary.status==='running'||summary.status==='goal-reached')throw Error('会话仍在运行或已达计划目标');
  if(!summary.endedAt)throw Error('invalid recovery end');
  const model=await readFocusQueue(summary.tasks.map(t=>t.id),today,timeZone,'',expectedVersion,signal,summary.endedAt,false);
  await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  return {viewVersion:expectedVersion,sessionId,rows:focusRecoveryFacts(summary,model.rows),previouslyBound:!!root.habitBinding,split:root.queuePlan?.split===true};
 }
 // Read bounded compact facts at one logical view version; do not cache
 // a partially accumulated report or reuse it after changes to the view.
 async function* statisticsRows<T>(kind:string,expectedVersion:Cursor,parse:(k:string,raw:string)=>T,signal?:AbortSignal,listId?:EntityId){
  const prefix=statisticsPrefix+kind+':'+(listId?listId+':':'');let after:string|undefined;
  for(;;){
   signal?.throwIfAborted();
   const page=await read(async t=>{
    if((await meta(t)).viewVersion!==expectedVersion||await t.get(statisticsReady)!=='1')throw Error('view-changed');
    return t.scan(prefix,201,after);
   });
   for(const [k,raw] of page.slice(0,200)){signal?.throwIfAborted();yield parse(k,raw)}
   if(page.length<=200)break;after=page[199][0];
  }
 }
 async function statisticsWorkspace(today:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal,listId:EntityId|null=null){
  counter(expectedVersion,'cursor');if(listId!==null)uuid(listId,'entity');const aggregate=statisticsAccumulator(today,timeZone);
  signal?.throwIfAborted();
  const selectedIds=listId===null?null:new Set<EntityId>();
  const indexed=await read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   if(listId!==null){const row=await get<EntityRow>(t,key('view:',listId));validateRow(row,space);if(row.kind!=='list')throw Error('invalid statistics list');aggregate.list(row)}
   return await t.get(statisticsReady)==='1';
  });
  const taskFact=(r:import('../../core/v3/statistics.ts').StatisticsTask)=>{
   if(listId!==null&&r.listId!==listId)throw Error('invalid statistics scope');
   aggregate.task(r);if(r.status!=='deleted')selectedIds?.add(r.id);
  };
  const focusFact=(r:import('../../core/v3/statistics.ts').StatisticsFocus)=>{if(!selectedIds||r.taskId!==null&&selectedIds.has(r.taskId))aggregate.focusFact(r)};
  const taskPrefix='view-active:'+(listId===null?'':listId+':'),catalogPrefixes=listId===null?['view-kind:list:','view-kind:habit:']:['view-kind:habit:'];
  if(indexed){
   for await(const fact of statisticsRows('task',expectedVersion,readStatisticsTask,signal,listId??undefined))taskFact(fact);
   for await(const fact of statisticsRows('focus',expectedVersion,readStatisticsFocus,signal))focusFact(fact);
   for(const prefix of catalogPrefixes)for await(const row of reportRows(prefix,expectedVersion)){
    signal?.throwIfAborted();if(row.kind==='list')aggregate.list(row);else if(row.kind==='habit')aggregate.habit(row);else throw Error('unexpected statistics entity');
   }
   for await(const fact of statisticsRows('checkin',expectedVersion,readStatisticsCheckin,signal))aggregate.checkin(fact);
  }else for(const prefix of [taskPrefix,'view-kind:focus:',...catalogPrefixes,'view-checkin:'])for await(const row of reportRows(prefix,expectedVersion)){
   signal?.throwIfAborted();
   switch(row.kind){case 'task':taskFact(row);break;case 'focus':{const fact=statisticsFocus(row);if(fact)focusFact(fact);break}case 'list':aggregate.list(row);break;case 'habit':aggregate.habit(row);break;case 'checkin':aggregate.checkin(row);break;default:throw Error('unexpected statistics entity')}
  }
  // Read only bounded daily local records, project the minimal estimate
  // facts and discard full baseline bodies. The same view fence covers both
  // the statistics index and these local observations.
  const frozenEstimates:FrozenEstimate[]=[];
  const hasBaselines=await read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');return (await t.scan('plan-baseline:',1)).length>0});
  for(let i=0;hasBaselines&&i<180;i+=7){
   signal?.throwIfAborted();
   await read(async t=>{
    if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
    for(let j=i;j<Math.min(i+7,180);j++){
     const date=baselineShiftDay(today,-j),b=await get<PlanBaseline>(t,baselineKey(date));if(b===undefined)continue;
     validateBaseline(b);if(b.date!==date)throw Error('计划基线身份不一致');if(b.zone!==timeZone)continue;
     for(const task of b.tasks)if(!selectedIds||selectedIds.has(task.id))frozenEstimates.push({id:task.id,date,capturedAt:b.capturedAt,estimate:task.durationMinutes});
    }
   });
  }
  signal?.throwIfAborted();
  return read(async t=>{const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');signal?.throwIfAborted();const result=aggregate.result(expectedVersion,await wallet(t));return {...result,scopeListId:listId,data:{...result.data,frozenEstimates,forecastPendingCount:m.pendingCount}}});
 }
 // Complete ranked palette search with bounded memory (top 60 only).
 // Cancellation is checked between reads and within each page. No partial
 // results are returned if the view changes or the request is cancelled.
 async function searchCommands(text:string,scope:SearchScope,recent:readonly string[],expectedVersion:Cursor,signal?:AbortSignal):Promise<SearchResult>{
  validateSearchText(text);validateSearchScope(scope);counter(expectedVersion,'cursor');
  if(!Array.isArray(recent)||recent.length>12||recent.some(id=>typeof id!=='string'||id.length>256)||new Set(recent).size!==recent.length)throw Error('invalid search recency');
  const tokens=commandTokens(text),signature=querySignature(tokens),hint=new SearchAdaptive(),compare=searchRank([...recent]),hits:SearchHit[]=[];
  let matched=0,examined=0;
  const prefixes=scope==='command'?[]:scope==='task'?['view-active:']:scope==='list'?['view-kind:list:','view-kind:tag:','view-kind:smart-list:']:['view-kind:list:','view-kind:tag:','view-kind:smart-list:','view-active:'];
  for(const prefix of prefixes){
   let after:string|undefined;
   for(;;){
    signal?.throwIfAborted();
    const page=await read(async t=>{
     if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
     const {indexed,keys}=prefix==='view-active:'?await searchCandidates(t,after,101,signature,hint.bypass):{indexed:false,keys:await t.scan(prefix,101,after)},labels=searchLabels(t),filter=candidateFilter(labels,signature),found:SearchHit[]=[];
     for(const [k,raw] of keys.slice(0,100)){
      signal?.throwIfAborted();
      const candidate=await filter(k,raw,indexed);if(!candidate.possible)continue;
      const row=await get<EntityRow>(t,key('view:',candidate.id));validateRow(row,space);
      if((prefix==='view-active:'?lifecycleIndex(row):viewIndex(row))!==candidate.lifecycle)throw Error('invalid palette index');
      const hit=row.kind==='task'?await searchTask(t,row,tokens,labels):catalogSearchHit(row,tokens);
      if(hit)found.push(hit);
     }
     if(prefix==='view-active:')hint.observe(indexed,Math.min(keys.length,100),found.length);
     return {found,examined:Math.min(keys.length,100),next:keys.length>100?(indexed?'view-active:'+keys[99][0].slice(searchPrefix.length):keys[99][0]):undefined};
    });
    examined+=page.examined;matched+=page.found.length;
    hits.push(...page.found);hits.sort(compare);hits.splice(SEARCH_LIMIT);
    if(!page.next)break;after=page.next;
   }
  }
  signal?.throwIfAborted();await checkReportVersion(expectedVersion);signal?.throwIfAborted();
  return {viewVersion:expectedVersion,hits,matched,examined};
 }
 async function resolveSearchHit(id:EntityId,expectedVersion:Cursor){
  uuid(id,'entity');counter(expectedVersion,'cursor');
  return read(async t=>{if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   const row=await get<EntityRow>(t,key('view:',id));if(!row)return null;validateRow(row,space);
   if(row.kind==='task'&&row.status!=='deleted'||row.kind==='list'||row.kind==='tag'||row.kind==='smart-list'&&!row.archived)return row;
   return null;
  });
 }
 // Rules and journals are device/workspace/generation-scoped local
 // metadata; the resulting task operations use the existing sync protocol.
 const workflowState=async(t:RecordTransaction):Promise<RuleState>=>{
  const saved=await get<unknown>(t,'workflow-config');
  if(saved===undefined)return emptyWorkflow();validateWorkflowState(saved);return saved;
 };
 async function workflowOutcome(t:RecordTransaction,operation:Operation,sequence:Cursor):Promise<WorkflowOutcome>{
  if(operation.workspaceId!==space||operation.deviceId!==device||operation.generation!==generation||await t.get(key('identity:',operation.operationId))===undefined)throw Error('workflow evidence scope mismatch');
  const pendingKey='outbox:'+sequence.padStart(19,'0');
  const p=await get<Pending>(t,pendingKey),archived=await get<Pending>(t,key('conflict:',operation.operationId)),receipt=await get<Receipt>(t,key('finished:',operation.operationId));
  if(p){
   checkPending(pendingKey,p,identity);if(canonical(p.operation)!==canonical(operation)||archived||receipt)throw Error('invalid workflow pending evidence');
   return p.blocked||p.receipt&&p.receipt.status!=='accepted'?'conflict':'pending';
  }
  if(archived){
   checkPending(pendingKey,archived,identity);
   if(canonical(archived.operation)!==canonical(operation)||receipt&&receipt.status==='accepted')throw Error('invalid workflow conflict evidence');
   if(receipt)checkReceipt(receipt,operation);
   return 'conflict';
  }
  if(!receipt)throw Error('workflow receipt missing');checkReceipt(receipt,operation);
  if(receipt.status!=='accepted')throw Error('workflow terminal conflict evidence missing');
  return 'confirmed';
 }
 async function workflowRecords(t:RecordTransaction){
  const records=await t.scan('workflow-run:',WORKFLOW_RUN_LIMIT+1);
  if(records.length>WORKFLOW_RUN_LIMIT)throw Error('invalid workflow journal capacity');
  return records.map(([k,raw])=>{const r:unknown=JSON.parse(raw);validateWorkflowJournal(r);if(k!=='workflow-run:'+r.sequence.padStart(19,'0'))throw Error('workflow journal sequence mismatch');return {k,r}});
 }
 async function workflowUndoAllowed(t:RecordTransaction,r:WorkflowJournal){
  if(r.undo||await workflowOutcome(t,r.operation,r.sequence)!=='confirmed')return false;
  for(const c of r.changes){
   const row=await get<EntityRow>(t,key('view:',c.id)),confirmed=await get<EntityRow>(t,key('confirmed:',c.id));
   if(!row||!confirmed||row.kind!=='task'||confirmed.kind!=='task')return false;
   validateRow(row,space);validateRow(confirmed,space);
   if(!workflowCanUndo(c,row)||canonical(row)!==canonical(confirmed)||await t.get(key('tail:',c.id))!==undefined||await t.get(key('batch-lock:',c.id))!==undefined)return false;
  }
  return true;
 }
 const workflowWorkspace=()=>read(async(t):Promise<WorkflowWorkspace>=>{
  const m=await meta(t),state=await workflowState(t);
  // Original rule editor requires a complete catalog. Refuse rather than
  // misrepresent a truncated catalog as removed rules or labels.
  const lists=await queryIndex(t,'view-kind:list:',500),tags=await queryIndex(t,'view-kind:tag:',500);
  if(lists.length===500&&(await t.scan('view-kind:list:',1,viewIndex(lists[499])!)).length||tags.length===500&&(await t.scan('view-kind:tag:',1,viewIndex(tags[499])!)).length)throw Error('自动化编辑器清单或标签超过500项，尚需分页选择器');
  const label=(row:EntityRow,kind:'list'|'tag')=>{if(row.kind!==kind)throw Error('invalid workflow catalog');return {id:row.id,name:row.name}};
  const logs=[];
  for(const {r} of (await workflowRecords(t)).reverse()){
   const state=await workflowOutcome(t,r.operation,r.sequence),undoState=r.undo?await workflowOutcome(t,r.undo.operation,r.undo.sequence):null;
   logs.push({id:r.operation.operationId,at:r.at,trigger:'manual' as const,state,undoState,undone:undoState==='confirmed',canUndo:await workflowUndoAllowed(t,r),changes:workflowLogChanges(r.changes)});
  }
  return {viewVersion:m.viewVersion,state,lists:lists.map(r=>label(r,'list')),tags:tags.map(r=>label(r,'tag')),logs};
 });
 const saveWorkflow=async(rules:WorkflowRule[],expectedVersion:Cursor)=>{
  const copy=structuredClone(rules);validateWorkflowRules(copy);counter(expectedVersion,'cursor');
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   await workflowState(t);
   for(const r of copy){
    for(const [id,kind] of [[r.list==='all'?null:r.list,'list'],[r.tag||null,'tag']] as const){
     if(id===null)continue;const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!==kind)throw Error('invalid workflow reference');
    }
   }
   await put(t,'workflow-config',{...emptyWorkflow(),rules:copy});
   m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
  });
 };
 async function workflowInputsConfirmed(t:RecordTransaction,changes:WorkflowPreview['changes']){
  for(const c of changes){
   const row=await get<EntityRow>(t,key('view:',c.id)),confirmed=await get<EntityRow>(t,key('confirmed:',c.id));
   if(!row||!confirmed||row.kind!=='task'||confirmed.kind!=='task'||canonical(row)!==canonical(confirmed)||await t.get(key('tail:',c.id))!==undefined||await t.get(key('batch-lock:',c.id))!==undefined)return false;
  }
  return true;
 }
 async function previewWorkflow(rules:WorkflowRule[],day:string,timeZone:string,expectedVersion:Cursor,signal?:AbortSignal):Promise<WorkflowPreview>{
  counter(expectedVersion,'cursor');const copy=structuredClone(rules),aggregate=workflowAccumulator(copy,day,timeZone);
  for(const prefix of ['view-kind:list:','view-kind:tag:','view-active:']){
   for await(const row of reportRows(prefix,expectedVersion)){
    signal?.throwIfAborted();
    if(row.kind==='list')aggregate.list(row.id);else if(row.kind==='tag')aggregate.tag(row.id);else if(row.kind==='task')aggregate.task(row);else throw Error('unexpected workflow fact');
   }
  }
  signal?.throwIfAborted();const preview=aggregate.result(expectedVersion);
  await read(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   if(!preview.blocked&&!await workflowInputsConfirmed(t,preview.changes))preview.blocked='规则涉及尚未确认的任务，请先同步';
  });
  signal?.throwIfAborted();return preview;
 }
 function checkWorkflowDay(day:string,timeZone:string,at:string){
  if(!instant(at)||dayProjector(timeZone)({kind:'instant',timestamp:at})!==day)throw Error('自动化日期已变化，请重新预览');
 }
 async function executeWorkflow(rules:WorkflowRule[],day:string,timeZone:string,expectedVersion:Cursor,operationId:OperationId,at:string){
  const copy=structuredClone(rules);checkWorkflowDay(day,timeZone,at);
  const preview=await previewWorkflow(copy,day,timeZone,expectedVersion);
  if(preview.blocked||preview.matched!==preview.changes.length||!preview.matched)throw Error(preview.blocked??'没有可执行的规则变更');
  const command=workflowCommand(preview.changes);
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==expectedVersion)throw Error('view-changed');
   const saved=await workflowState(t);if(canonical(saved.rules)!==canonical(copy))throw Error('请先保存当前规则');
   // No predecessor and no pending participant. Every inverse refers to
   // exact confirmed revisions, not a speculative chain.
   if(!await workflowInputsConfirmed(t,preview.changes))throw Error('规则涉及尚未确认的任务，请先同步');
   const records=await workflowRecords(t);
   if(records.length===WORKFLOW_RUN_LIMIT){
    // Retain all unresolved evidence. The ordinary operation journal is
    // not pruned here, even when a settled workflow summary ages out.
    let victim:string|undefined;
    for(const {k,r} of records){
     const state=await workflowOutcome(t,r.operation,r.sequence);
     const undoState=r.undo?await workflowOutcome(t,r.undo.operation,r.undo.sequence):null;
     const pending=await t.get('outbox:'+r.sequence.padStart(19,'0'))!==undefined||r.undo!==null&&await t.get('outbox:'+r.undo.sequence.padStart(19,'0'))!==undefined;
     if(!pending&&state!=='pending'&&undoState!=='pending'){victim=k;break}
    }
    if(!victim)throw Error('自动化执行记录已满，请先处理待确认操作');
    await t.remove(victim);
   }
   const operation=await stage(t,operationId,command,at,'application',expectedVersion),after=await meta(t);
   const record:WorkflowJournal={sequence:after.sequence,operation,at,changes:preview.changes,undo:null};
   validateWorkflowJournal(record);await put(t,'workflow-run:'+record.sequence.padStart(19,'0'),record);return operation;
  });
 }
 async function undoWorkflow(runId:OperationId,expectedVersion:Cursor,operationId:OperationId,at:string){
  uuid(runId,'operation');counter(expectedVersion,'cursor');
  return write(async t=>{
   if((await meta(t)).viewVersion!==expectedVersion)throw Error('view-changed');
   const entry=(await workflowRecords(t)).find(({r})=>r.operation.operationId===runId);
   if(!entry||!await workflowUndoAllowed(t,entry.r))throw Error('执行记录未确认、已撤销或任务已变化，不能安全撤销');
   const operation=await stage(t,operationId,workflowCommand(entry.r.changes,true),at,'application',expectedVersion),m=await meta(t);
   entry.r.undo={operation,sequence:m.sequence,at};validateWorkflowJournal(entry.r);await put(t,entry.k,entry.r);return operation;
  });
 }
 const taskPage=(query:TaskPageQuery,limit=100,token:TaskPageToken|null=null)=>read(t=>readTaskPage(t,query,limit,token));
 // Bounded agenda query. Scan only a task page, keep its examined-anchor
 // continuation even if the post-filter yields no candidates.
 const planningAgenda=(query:import('../../core/v3/task-query.ts').BrowseQuery,scope:'day'|'undated'|'all',token:TaskPageToken|null=null)=>read(async t=>{
  if(query.kind!=='browse'||query.view!==(scope==='undated'?'someday':'all')||!['day','undated','all'].includes(scope)||query.priority!==null||query.tagId!==null)throw Error('invalid agenda query');
  const page=await readTaskPage(t,query,100,token);
  if(page.status!=='ok')return page;
  const day=dayProjector(query.timeZone);
  const rows=page.rows.filter(r=>scope==='day'?day(r.start)===query.day:scope==='undated'?r.start===null:r.start===null||r.start.kind==='date'&&r.start.date===query.day);
  return {...page,rows};
 });
 // One version-fenced page of pending tasks with authoritative dependency
 // point reads, never infer readiness from missing rows in a UI page.
 const dependencyBlockers=async(t:RecordTransaction,task:TaskRow,states:Map<EntityId,boolean>)=>{
  const blockers:EntityId[]=[];
  for(const id of task.dependsOn){
   if(!states.has(id)){const row=await get<EntityRow>(t,key('view:',id));if(row!==undefined)validateRow(row,space);states.set(id,row?.kind==='task'&&row.status==='completed')}
   if(!states.get(id))blockers.push(id);
  }
  return blockers;
 };
 const nextActionPage=(query:import('../../core/v3/task-query.ts').BrowseQuery,expected:Cursor,token:TaskPageToken|null=null)=>read(async t=>{
  counter(expected,'cursor');
  if(query.kind!=='browse'||query.view!=='all'||query.priority!==null||query.listId!==null||query.tagId!==null||query.text!=='')throw Error('invalid action query');
  const m=await meta(t);if(m.viewVersion!==expected)return {status:'restart' as const,viewVersion:m.viewVersion};
  const page=await readTaskPage(t,query,50,token);if(page.status!=='ok')return page;
  const states=new Map<EntityId,boolean>();
  const facts=[];
  for(const task of page.rows)facts.push({task,blockers:await dependencyBlockers(t,task,states)});
  return {...page,facts};
 });
 const focusTaskPicker=(query:import('../../core/v3/task-query.ts').BrowseQuery,selectedId:EntityId|null,token:TaskPageToken|null=null)=>read(async t=>{
  if(query.kind!=='browse'||query.view!=='all'||query.priority!==null||query.listId!==null||query.tagId!==null)throw Error('invalid focus task query');
  const page=await readTaskPage(t,query,50,token);
  if(page.status!=='ok')return page;
  let selected:TaskRow|null=null;
  if(selectedId){uuid(selectedId,'entity');const row=await get<EntityRow>(t,key('view:',selectedId));if(row!==undefined){validateRow(row,space);if(row.kind==='task'&&row.status==='pending')selected=row}}
  return {...page,selected};
 });

 // Catalog pagination is also fenced by local viewVersion. Query only the
 // requested list, not the entire workspace or the legacy snapshot.
 const taskWorkspace=(query:TaskPageQuery|null,limit=50,token:TaskPageToken|null=null,catalogAfter?:EntityId,folderAfter?:EntityId,tagAfter?:EntityId)=>read(async t=>{
  const m=await meta(t);
  const catalog=await queryIndex(t,'view-kind:list:',101,catalogAfter);
  const lists=catalog.slice(0,100).map(r=>{if(r.kind!=='list')throw Error('invalid list catalog');return r});
  const folderPage=await queryIndex(t,'view-kind:folder:',101,folderAfter),tagPage=await queryIndex(t,'view-kind:tag:',101,tagAfter);
  const folders=new Map(folderPage.slice(0,100).map(r=>[r.id,r]));
  for(const id of new Set(lists.flatMap(l=>l.folderId?[l.folderId]:[]))){
   if(folders.has(id))continue;
   const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!=='folder')throw Error('invalid list folder');folders.set(id,row);
  }
  const tags=tagPage.slice(0,100);
  const selected=query??(lists[0]?{kind:'list' as const,listId:lists[0].id}:null);
  let selectedList:ListRow|null=null;
  if(selected?.kind==='list'){
   const row=await get<EntityRow>(t,key('view:',selected.listId));validateRow(row,space);if(row.kind!=='list')throw Error('invalid selected list');selectedList=row;
  }
  let selectedSmart:import('../../core/v3/contracts.ts').SmartListRow|null=null;
  if(selected?.kind==='smart'){
   const row=await get<EntityRow>(t,key('view:',selected.id));validateRow(row,space);if(row.kind!=='smart-list')throw Error('invalid selected smart list');selectedSmart=row;
  }
  if(!selected&&token)throw Error('missing task query');
  const page=selected?await readTaskPage(t,selected,limit,token):null;
  const smartPage=await queryIndex(t,'view-kind:smart-list:',51);
  const sidebarSmart=smartPage.slice(0,50).map(r=>{if(r.kind!=='smart-list')throw Error('invalid smart list index');return r});
  const rowLists=new Map<EntityId,ListRow>(lists.map(r=>[r.id,r])),rowTags=new Map<EntityId,CatalogRow>(tags.filter((r):r is CatalogRow=>r.kind==='tag').map(r=>[r.id,r]));
  const rowSections=new Map<EntityId,CatalogRow>(),rowChecklist:Record<string,{total:number;done:number}|null>={};
  const rowBlocked:Record<string,boolean>={},dependencyStates=new Map<EntityId,boolean>();
  let checklistBudget=1000;
  if(page?.status==='ok')for(const row of page.rows){
   if(!rowLists.has(row.listId)){const l=await get<EntityRow>(t,key('view:',row.listId));validateRow(l,space);if(l.kind!=='list')throw Error('invalid row list');rowLists.set(l.id,l)}
   if(row.sectionId&&!rowSections.has(row.sectionId)){const section=await get<EntityRow>(t,key('view:',row.sectionId));validateRow(section,space);if(section.kind!=='section'||section.listId!==row.listId)throw Error('invalid row section');rowSections.set(section.id,section)}
   for(const id of row.tagIds)if(!rowTags.has(id)){const tag=await get<EntityRow>(t,key('view:',id));validateRow(tag,space);if(tag.kind!=='tag')throw Error('invalid row tag');rowTags.set(id,tag)}
   if(row.status==='pending')rowBlocked[row.id]=(await dependencyBlockers(t,row,dependencyStates)).length>0;
   // Bounded view-specific metadata; unknown is null, not a fabricated empty checklist.
   if(checklistBudget<=0){rowChecklist[row.id]=null;continue}
   const cap=Math.min(101,checklistBudget),children=await queryIndex(t,'view-child:'+row.id+':checklist:',cap);
   checklistBudget-=children.length;
   let done=0;for(const child of children){if(child.kind!=='checklist'||child.taskId!==row.id)throw Error('invalid row checklist');if(child.done)done++}
   rowChecklist[row.id]=children.length===cap?null:{total:children.length,done};
  }
  const first=await firstPending(t,identity,m);
  return {rowSections:[...rowSections.values()],sidebarSmart,sidebarSmartMore:smartPage.length>50,rowLists:[...rowLists.values()],rowTags:[...rowTags.values()],rowChecklist,rowBlocked,viewVersion:m.viewVersion,cursor:m.cursor,lists,folders:[...folders.values()],tags,nextFolder:folderPage.length>100?folderPage[99].id:null,nextTag:tagPage.length>100?tags.at(-1)!.id:null,nextList:catalog.length>100?lists.at(-1)!.id:null,query:selected,selectedList,selectedSmart,page,pendingCount:m.pendingCount,rejection:first?.receipt&&first.receipt.status!=='accepted'?{operationId:first.operation.operationId,reason:first.receipt.reason}:null};
 });
 // A single read transaction observes both streams and their fence. Each
 // stream advances by last examined identity, never by last matching row.
 const planningPage=(query:PlanningQuery,token:PlanningToken|null=null)=>read(async t=>{
  validatePlanningQuery(query);const m=await meta(t),match=planningMatcher(query);
  if(token!==null){
   if(!exact(token,['viewVersion','query','taskAfter','eventAfter','tasksDone','eventsDone'])||canonical(token.query)!==canonical(query)||typeof token.tasksDone!=='boolean'||typeof token.eventsDone!=='boolean'||token.tasksDone&&token.eventsDone)throw Error('invalid planning token');
   counter(token.viewVersion,'cursor');if(token.taskAfter!==null)uuid(token.taskAfter,'entity');if(token.eventAfter!==null)uuid(token.eventAfter,'entity');
   if(token.viewVersion!==m.viewVersion)return {status:'restart' as const,viewVersion:m.viewVersion};
  }
  const taskPrefix='view-active:'+(query.listId===null?'':query.listId+':'),eventPrefix='view-kind:calendar:';
  const buckets=!['board','matrix'].includes(query.mode)&&await t.get(planningReady)==='1'?planningBuckets(query):null;
  async function stream<K extends TaskRow|CalendarRow>(prefix:string,anchor:EntityId|null,done:boolean,kind:K['kind'],predicate:(r:K)=>boolean){
   const rows:K[]=[];if(done)return {rows,examined:0,after:anchor,done:true};
   let after:string|undefined;
   if(anchor){const r=await get<EntityRow>(t,key('view:',anchor));after=r?(kind==='task'?lifecycleIndex(r):viewIndex(r))??undefined:undefined;if(!after||!after.startsWith(prefix)||r?.kind!==kind)throw Error('invalid planning anchor')}
   const base=kind==='task'?'view-active:':'view-kind:calendar:';
   const candidates=buckets?(await planningCandidates(t,kind,buckets,query.listId,after?.slice(base.length),BROWSE_BUDGET+1)).map(([suffix,id])=>[base+suffix,JSON.stringify(id)] as const):await t.scan(prefix,BROWSE_BUDGET+1,after);
   let examined=0,last=anchor;
   for(const [k,raw] of candidates.slice(0,BROWSE_BUDGET)){
    const id=uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    if(r.kind!==kind||(kind==='task'?lifecycleIndex(r):viewIndex(r))!==k)throw Error('invalid planning index');
    examined++;last=id;if(predicate(r as K))rows.push(r as K);if(rows.length===50)break;
   }
   return {rows,examined,after:last,done:examined===candidates.length};
  }
  const a=await stream<TaskRow>(taskPrefix,token?.taskAfter??null,token?.tasksDone??false,'task',match.task);
  const b=await stream<CalendarRow>(eventPrefix,token?.eventAfter??null,['board','matrix'].includes(query.mode)||!!token?.eventsDone,'calendar',match.event);
  const boardLists:ListRow[]=[],boardTags:CatalogRow[]=[];
  if(['board','matrix','month','week'].includes(query.mode)){
   for(const id of new Set([...a.rows.map(r=>r.listId),...(query.listId?[query.listId]:[])])){
    const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='list')throw Error('invalid board list');boardLists.push(r);
   }
   const ids=new Set(a.rows.flatMap(r=>r.tagIds));
   for(const id of ids){const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='tag')throw Error('invalid board tag');boardTags.push(r)}
  }
  return {status:'ok' as const,viewVersion:m.viewVersion,tasks:a.rows,events:b.rows,boardLists,boardTags,examinedTasks:a.examined,examinedEvents:b.examined,next:a.done&&b.done?null:{viewVersion:m.viewVersion,query,taskAfter:a.after,eventAfter:b.after,tasksDone:a.done,eventsDone:b.done} satisfies PlanningToken};
 });
 // Bounded complete board/matrix/calendar read. Never present a truncated aggregate as a
 // complete count. Each page shares the same materialized view fence.
 const boardWindow=async(query:PlanningQuery,expectedVersion:Cursor,signal?:AbortSignal)=>{
  if(!['board','matrix','month','week'].includes(query.mode))throw Error('invalid planning window query');
  counter(expectedVersion,'cursor');signal?.throwIfAborted();
  const first=await planningPage(query);signal?.throwIfAborted();
  if(first.status==='restart')return first;
  if(first.viewVersion!==expectedVersion)return {status:'restart' as const,viewVersion:first.viewVersion};
  if(!first.next)return first;
  const tasks=[...first.tasks],events=[...first.events],lists=new Map(first.boardLists.map(r=>[r.id,r])),tags=new Map(first.boardTags.map(r=>[r.id,r]));
  let next:PlanningToken|null=first.next;let examinedEvents=first.examinedEvents;let examined=first.examinedTasks+first.examinedEvents,bytes=new TextEncoder().encode(JSON.stringify(first)).length;
  while(next){
   if(tasks.length+events.length>=1000||bytes>=8*1024*1024||examined>=1000)return first;
   signal?.throwIfAborted();
   const page=await planningPage(query,next);signal?.throwIfAborted();
   if(page.status==='restart')return page;
   if(page.viewVersion!==expectedVersion)return {status:'restart' as const,viewVersion:page.viewVersion};
   bytes+=new TextEncoder().encode(JSON.stringify(page)).length;
   examined+=page.examinedTasks+page.examinedEvents;examinedEvents+=page.examinedEvents;
   if(tasks.length+events.length+page.tasks.length+page.events.length>1000||bytes>8*1024*1024||examined>1000)return first;
   tasks.push(...page.tasks);events.push(...page.events);for(const r of page.boardLists)lists.set(r.id,r);for(const r of page.boardTags)tags.set(r.id,r);
   next=page.next;
  }
  return {...first,tasks,events,boardLists:[...lists.values()],boardTags:[...tags.values()],examinedTasks:examined-examinedEvents,examinedEvents,next:null};
 };
 // Supplemental calendar facts are read-only. Each enabled layer has a
 // strict scan/output budget, and an incomplete layer is explicitly marked.
 const calendarSupplement=(query:{from:string;to:string;today:string;zone:string;listId:EntityId|null;layers:ExtraCalendarLayer[]},expected:Cursor,signal?:AbortSignal)=>read(async t=>{
  const {from,to,today,zone,listId,layers}=query;
  counter(expected,'cursor');if(listId!==null)uuid(listId,'entity');
  if(!civilDay(from)||!civilDay(to)||!civilDay(today)||from>to||Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z')>366*86400000||!Array.isArray(layers)||layers.some(k=>!extraCalendarLayers.includes(k))||new Set(layers).size!==layers.length)throw Error('invalid calendar supplemental query');
  const project=dayProjector(zone),m=await meta(t);signal?.throwIfAborted();
  if(m.viewVersion!==expected)return {status:'restart' as const,viewVersion:m.viewVersion};
  const facts:CalendarFact[]=[],incomplete:ExtraCalendarLayer[]=[],inRange=(d:string)=>d>=from&&d<=to;
  const owners=new Map<string,EntityRow|undefined>();
  const owner=async(id:EntityId)=>{if(!owners.has(id))owners.set(id,await get<EntityRow>(t,key('view:',id)));return owners.get(id)};
  const date=(stamp:string)=>project({kind:'instant',timestamp:stamp})!;
  const indexed=await t.get(statisticsReady)==='1';
  for(const layer of layers){
   signal?.throwIfAborted();const output:CalendarFact[]=[];let limited=false;
   const add=(fact:CalendarFact)=>{if(output.length>=1000){limited=true;return}output.push(fact)};
   if(layer==='forecast'){
    const series=await queryIndex(t,'view-kind:series:',101);
    limited=series.length>100;let checks=0;
    outer:for(const r of series.slice(0,100)){
     signal?.throwIfAborted();if(r.kind!=='series')throw Error('invalid series index');
     if(r.archived||r.frequency==='completion'||listId!==null&&r.listId!==listId)continue;
     for(const d of calendarForecastDays(r,from,to,today)){
      signal?.throwIfAborted();if(++checks>4000){limited=true;break outer}
      if(await t.get('view-business:series:'+r.id+':'+d)!==undefined||await t.get('confirmed-business:series:'+r.id+':'+d)!==undefined)continue;
      add(calendarMarker('forecast:'+r.id+':'+d,'预测 · '+r.title,d,{task:false,forecast:true,seriesId:r.id}));
      if(limited&&output.length>=1000)break outer;
     }
    }
   }else if(layer==='habit'&&listId!==null){
    // Habit records have no list ownership; a list filter excludes them.
   }else if(!indexed)limited=true;
   else {
    const kind=layer==='completed'?'task':layer==='habit'?'checkin':'focus';
    const prefix=statisticsPrefix+kind+':'+(layer==='completed'&&listId!==null?listId+':':'');
    const rows=await t.scan(prefix,2001);limited=rows.length>2000;
    for(const [k,raw] of rows.slice(0,2000)){
     signal?.throwIfAborted();
     if(layer==='completed'){
      const r=readStatisticsTask(k,raw);if(r.status!=='completed'||!r.completedAt)continue;
      const d=date(r.completedAt);if(inRange(d))add(calendarMarker('history:completed:'+r.id,'完成 · '+r.title,d,{task:false,historyKind:'completed',ownerId:r.id}));
     }else if(layer==='habit'){
      const r=readStatisticsCheckin(k,raw);if(!inRange(r.day))continue;
      const h=await owner(r.habitId);if(h?.kind!=='habit')throw Error('invalid habit history owner');
      if(r.amount>=(r.targetAtRecord??h.target))add(calendarMarker('history:habit:'+r.habitId+':'+r.day,'习惯 · '+h.name,r.day,{task:false,historyKind:'habit'}));
     }else{
      const r=readStatisticsFocus(k,raw),d=date(r.startedAt);if(!inRange(d))continue;
      const task=r.taskId?await owner(uuid(r.taskId,'entity')):undefined;
      if(listId!==null&&(task?.kind!=='task'||task.listId!==listId))continue;
      add(calendarMarker('history:focus:'+r.id,'专注 '+Math.floor(r.seconds/60)+' 分钟 · '+(task?.kind==='task'?task.title:'未绑定或不可读取任务'),d,{task:false,historyKind:'focus'}));
     }
    }
   }
   facts.push(...output);if(limited)incomplete.push(layer);
  }
  signal?.throwIfAborted();return {status:'ok' as const,viewVersion:m.viewVersion,facts,incomplete};
 });
 // Twelve bounded monthly windows, aggregating counts only. A partial month
 // is never filled with fabricated zero values. No persisted report cache.
 const calendarYear=async(query:{year:number;today:string;zone:string;listId:EntityId|null;layers:CalendarLayer[]},expected:Cursor,signal?:AbortSignal)=>{
  const {year,today,zone,listId,layers}=query;counter(expected,'cursor');
  if(!Number.isInteger(year)||year<1900||year>9997||!civilDay(today)||!Array.isArray(layers)||layers.some(k=>!['task','period','deadline','external',...extraCalendarLayers].includes(k))||new Set(layers).size!==layers.length)throw Error('invalid year calendar query');
  dayProjector(zone);if(listId!==null)uuid(listId,'entity');
  const counts:Record<string,number>={},unknownMonths:number[]=[];
  const add=(f:CalendarFact)=>{const date=calendarFactDate(f,zone);if(date.startsWith(String(year)+'-'))counts[date]=(counts[date]??0)+1};
  if(layers.some(k=>!extraCalendarLayers.includes(k as ExtraCalendarLayer)))for(let month=1;month<=12;month++){
   signal?.throwIfAborted();const prefix=year+'-'+String(month).padStart(2,'0');
   const page=await boardWindow({mode:'month',day:prefix+'-01',timeZone:zone,listId},expected,signal);
   if(page.status==='restart')return page;
   if(page.next){unknownMonths.push(month);continue}
   for(const f of calendarFacts(page.tasks,page.events,expected,zone))if(layers.includes(calendarFactLayer(f))&&calendarFactDate(f,zone).startsWith(prefix))add(f);
  }
  const extra=await calendarSupplement({from:year+'-01-01',to:year+'-12-31',today,zone,listId,layers:layers.filter((k):k is ExtraCalendarLayer=>extraCalendarLayers.includes(k as ExtraCalendarLayer))},expected,signal);
  if(extra.status==='restart')return extra;
  for(const f of extra.facts)add(f);
  return {status:'ok' as const,viewVersion:expected,counts,unknownMonths:extra.incomplete.length?Array.from({length:12},(_,i)=>i+1):unknownMonths,incomplete:extra.incomplete};
 };
 const timelineWorkspace=(expected:Cursor,scopeId:EntityId|null=null,signal?:AbortSignal)=>read(async t=>{
  counter(expected,'cursor');if(scopeId)uuid(scopeId,'entity');signal?.throwIfAborted();
  const m=await meta(t);if(m.viewVersion!==expected)return {status:'restart' as const,viewVersion:m.viewVersion};
  const catalog=await queryIndex(t,'view-kind:list:',101),lists=new Map<EntityId,ListRow>(),sections=new Map<EntityId,CatalogRow>(),tasks:TaskRow[]=[],related:TaskRow[]=[],progress:Record<string,number|null>={};
  for(const r of catalog.slice(0,100)){if(r.kind!=='list')throw Error('invalid timeline catalog');lists.set(r.id,r)}
  const owner=async(id:EntityId)=>{if(lists.has(id))return;const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='list')throw Error('invalid timeline owner');lists.set(id,r)};
  if(scopeId)await owner(scopeId);
  const prefix='view-active:'+(scopeId?scopeId+':':''),maxRows=1000,maxBytes=8*1024*1024;
  let after:string|undefined,bytes=0,complete=true,checkBudget=10000,progressComplete=true,dependenciesComplete=true;
  while(true){
   signal?.throwIfAborted();const limit=Math.min(101,maxRows-tasks.length+1),candidates=await t.scan(prefix,limit,after);
   if(!candidates.length)break;
   for(const [k,raw] of candidates){
    signal?.throwIfAborted();
    if(tasks.length===maxRows){complete=false;break}
    const id=uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
    if(r.kind!=='task'||lifecycleIndex(r)!==k)throw Error('invalid timeline index');
    const size=new TextEncoder().encode(canonical(r)).length;
    if(bytes+size>maxBytes){complete=false;break}
    tasks.push(r);bytes+=size;after=k;
   }
   if(!complete||candidates.length<limit)break;
  }
  const known=new Set(tasks.map(r=>r.id));
  for(const row of tasks){
   signal?.throwIfAborted();await owner(row.listId);
   if(row.sectionId&&!sections.has(row.sectionId)){const r=await get<EntityRow>(t,key('view:',row.sectionId));validateRow(r,space);if(r.kind!=='section'||r.listId!==row.listId)throw Error('invalid timeline section');sections.set(r.id,r)}
   if(row.status==='completed'){progress[row.id]=100;continue}
   if(row.manualProgress!==undefined){progress[row.id]=row.manualProgress;continue}
   if(checkBudget<=0){progressComplete=false;progress[row.id]=null;continue}
   const cap=Math.min(101,checkBudget),children=await queryIndex(t,'view-child:'+row.id+':checklist:',cap);checkBudget-=children.length;
   let done=0;for(const r of children){if(r.kind!=='checklist')throw Error('invalid timeline checklist');if(r.done)done++}
   if(children.length===cap){progressComplete=false;progress[row.id]=null}else progress[row.id]=children.length?Math.floor(100*done/children.length):null;
  }
  // Direct prerequisites outside a scoped query must not be mistaken for
  // missing dependencies (especially by CPM). Do not include them in totals.
  if(complete)for(const id of new Set(tasks.flatMap(r=>r.dependsOn))){
   signal?.throwIfAborted();if(known.has(id))continue;
   if(related.length>=1000){dependenciesComplete=false;break}
   const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
   if(r.kind!=='task')throw Error('invalid timeline dependency');
   const size=new TextEncoder().encode(canonical(r)).length;
   if(bytes+size>maxBytes){dependenciesComplete=false;break}
   bytes+=size;related.push(r);known.add(id);
  }
  return {status:'ok' as const,viewVersion:m.viewVersion,tasks,related,lists:[...lists.values()],sections:[...sections.values()],progress,complete,progressComplete,dependenciesComplete,catalogMore:catalog.length>100,scopeId};
 });
 const smartLists=(after?:EntityId)=>read(async t=>{
  const m=await meta(t),rows=await queryIndex(t,'view-kind:smart-list:',51,after),tags=await queryIndex(t,'view-kind:tag:',101),lists=await queryIndex(t,'view-kind:list:',101);
  const page=rows.slice(0,50).map(r=>{if(r.kind!=='smart-list')throw Error('invalid smart list index');return r});
  // Resolve referenced catalog rows beyond the first picker page as well.
  const refs=new Map<EntityId,EntityRow>();
  for(const id of new Set(page.flatMap(r=>[r.filter.listId,r.filter.tagId].filter((id):id is EntityId=>id!==null)))){
   const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);refs.set(id,r);
  }
  return {viewVersion:m.viewVersion,rows:page,next:rows.length>50?page.at(-1)!.id:null,tags:tags.slice(0,100),lists:lists.slice(0,100),tagsTruncated:tags.length>100,listsTruncated:lists.length>100,related:[...refs.values()]};
 });
 // Aggregate all checklist pages, never derive the percentage from a
 // visible page. A bounded exceptional result is explicit, not zero.
 const checklistSummary=async(t:RecordTransaction,id:EntityId)=>{
  const prefix='view-child:'+id+':checklist:';let after:EntityId|undefined,total=0,done=0;
  for(;;){
   const rows=await queryIndex(t,prefix,201,after);
   for(const row of rows.slice(0,200)){
    if(row.kind!=='checklist'||row.taskId!==id)throw Error('invalid checklist summary');
    total++;if(row.done)done++;
    if(total>10000)return null;
   }
   if(rows.length<=200)return {total,done};
   after=rows[199].id;
  }
 };
 const sectionMigration=(id:EntityId,expected:Cursor)=>read(async t=>{
  uuid(id,'entity');counter(expected,'cursor');if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
  const section=await get<EntityRow>(t,key('view:',id));validateRow(section,space);if(section.kind!=='section')throw Error('section-not-found');
  const rows=await sectionMembers(t,space,section.listId,id,101);
  if(!rows||rows.length>100)throw Error('分组迁移超过100个任务或10000项扫描预算');
  const command:Command=rows.length?{type:'section.migrateDelete',id,baseRevision:section.revision,members:rows.map(r=>({id:r.id,baseRevision:r.revision}))}:{type:'section.delete',id,baseRevision:section.revision};
  return {command,counts:{pending:rows.filter(r=>r.status==='pending').length,completed:rows.filter(r=>r.status==='completed').length,deleted:rows.filter(r=>r.status==='deleted').length}};
 });
 const statusMigration=(listId:EntityId,config:StatusConfig,expected:Cursor)=>read(async t=>{
  uuid(listId,'entity');validateStatusConfig(config);counter(expected,'cursor');
  if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
  const list=await get<EntityRow>(t,key('view:',listId));validateRow(list,space);if(list.kind!=='list')throw Error('list-not-found');
  const tasks=await affectedStatusTasks(t,space,listId,config);
  if(!tasks)throw Error('状态迁移超过100个受影响任务或10000项扫描预算');
  return {type:'list.statusConfig' as const,id:listId,baseRevision:list.revision,config:structuredClone(config),members:tasks.map(r=>({id:r.id,baseRevision:r.revision}))};
 });
 const prepareChecklistOrder=(id:EntityId,from:EntityId|null,to:EntityId|null,expected:Cursor)=>read(async t=>{
  uuid(id,'entity');if(from)uuid(from,'entity');if(to)uuid(to,'entity');counter(expected,'cursor');
  if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
  const task=await get<EntityRow>(t,key('view:',id));validateRow(task,space);if(task.kind!=='task')throw Error('invalid checklist parent');
  const prefix='view-child:'+id+':checklist:',rows:ChecklistRow[]=[];let after:EntityId|undefined;
  for(;;){const page=await queryIndex(t,prefix,201,after);
   for(const row of page.slice(0,200)){if(row.kind!=='checklist')throw Error('invalid checklist');rows.push(row);if(rows.length>10000)throw Error('检查清单超过10000项排序预算')}
   if(page.length<=200)break;after=page[199].id;
  }
  const command=checklistWindowPlan(task,rows,from,to);
  if(command)for(const target of commandTargets(command))if(await t.get(key('tail:',target))!==undefined||await t.get(key('batch-lock:',target))!==undefined)throw Error('检查项或边界尚有待确认修改，请先同步');
  return command;
 });
 const prepareChecklistAppend=(taskId:EntityId,id:EntityId,text:string,expected:Cursor)=>read(async t=>{
  uuid(taskId,'entity');uuid(id,'entity');counter(expected,'cursor');
  if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
  const tail=await checklistTail(t,taskId,space);
  if(tail===undefined)throw Error('检查清单超出10000项安全读取预算');
  const sortKey=checklistAppendRank(tail);if(sortKey===null)throw Error('检查项排序空间已耗尽，请先整理顺序');
  const c:Command={type:'checklist.append',id,taskId,text,sortKey};validateCommand(c);return c;
 });
 const taskDetail=(id:EntityId,checklistAfter?:EntityId)=>read(async t=>{
  uuid(id,'entity');const m=await meta(t);
  const task=await get<EntityRow>(t,key('view:',id));if(task===undefined||task.kind==='task-tombstone')return null;
  validateRow(task,space);if(task.kind!=='task')throw Error('invalid task detail');
  const list=await get<EntityRow>(t,key('view:',task.listId));validateRow(list,space);if(list.kind!=='list')throw Error('invalid task list');
  // Assigned tags are point reads in the same fenced detail transaction.
  // Never load the full tag catalog just to render the note header.
  const assignedTags:CatalogRow[]=[];
  for(const tagId of task.tagIds){const row=await get<EntityRow>(t,key('view:',tagId));validateRow(row,space);if(row.kind!=='tag')throw Error('invalid task tag');assignedTags.push(row)}
  const all=await queryIndex(t,'view-child:'+id+':checklist:',101,checklistAfter);
  const checklist:ChecklistRow[]=all.slice(0,100).map(r=>{if(r.kind!=='checklist')throw Error('invalid checklist');return r});
  const blockers:EntityId[]=[];
  for(const id of task.dependsOn){const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='task')throw Error('invalid dependency');if(r.status!=='completed')blockers.push(id)}
  const summary=await checklistSummary(t,id);
  let checklistOrderReady=summary!==null&&task.status!=='deleted'&&await t.get(key('tail:',task.id))===undefined&&await t.get(key('batch-lock:',task.id))===undefined;
  if(checklistOrderReady)for(const r of checklist)if(await t.get(key('tail:',r.id))!==undefined||await t.get(key('batch-lock:',r.id))!==undefined){checklistOrderReady=false;break}
  return {viewVersion:m.viewVersion,task,list,assignedTags,checklist,checklistSummary:summary,checklistOrderReady,previousChecklist:checklistAfter??null,followingChecklist:all.length>100?all[100].id:null,nextChecklist:all.length>100?checklist.at(-1)!.id:null,blockers};
 });
 const taskChildrenPage=(id:EntityId,expected:Cursor,after?:EntityId)=>read(async t=>{
  uuid(id,'entity');counter(expected,'cursor');const m=await meta(t);
  if(m.viewVersion!==expected)return {status:'restart' as const,viewVersion:m.viewVersion};
  const parent=await get<EntityRow>(t,key('view:',id));validateRow(parent,space);if(parent.kind!=='task')throw Error('invalid parent');
  // Existing active index supports bounded scans without a local format migration.
  // The cursor describes the scanned population, not a count of child matches.
  const rows=await readLifecyclePage(t,'view-active:',201,after),page=rows.slice(0,200);
  return {status:'ok' as const,viewVersion:m.viewVersion,children:page.filter(r=>r.parentId===id),examined:page.length,next:rows.length>200?page.at(-1)!.id:null};
 });
 // Group picker reads a bounded catalog page and the selected group, not the tag/relationship catalog.
 const groupPage=async(t:RecordTransaction,task:TaskRow,after?:EntityId)=>{
  const rows=await queryIndex(t,'view-kind:section:',101,after);
  const sections=rows.slice(0,100).filter((r):r is CatalogRow&{kind:'section'}=>r.kind==='section'&&r.listId===task.listId);
  if(task.sectionId&&!sections.some(r=>r.id===task.sectionId)){
   const row=await get<EntityRow>(t,key('view:',task.sectionId));validateRow(row,space);
   if(row.kind!=='section'||row.listId!==task.listId)throw Error('invalid task section');
   sections.push(row);
  }
  return {sections,nextSection:rows.length>100?rows[99].id:null};
 };
 const taskGroupPage=(id:EntityId,after?:EntityId)=>read(async t=>{
  uuid(id,'entity');const m=await meta(t),task=await get<EntityRow>(t,key('view:',id));validateRow(task,space);
  if(task.kind!=='task')throw Error('invalid task detail');
  return {viewVersion:m.viewVersion,task,...await groupPage(t,task,after)};
 });
 const taskOrganization=(id:EntityId,tagAfter?:EntityId,sectionAfter?:EntityId)=>read(async t=>{
  uuid(id,'entity');const m=await meta(t),task=await get<EntityRow>(t,key('view:',id));validateRow(task,space);
  if(task.kind!=='task')throw Error('invalid task detail');
  const tags=await queryIndex(t,'view-kind:tag:',101,tagAfter),sections=await queryIndex(t,'view-kind:section:',101,sectionAfter);
  const resolve=async(ids:EntityId[])=>{
   const rows:EntityRow[]=[];
   for(const id of ids){const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);rows.push(r)}
   return rows;
  };
  const related=await resolve([...new Set([...task.tagIds,...(task.sectionId?[task.sectionId]:[]),...(task.parentId?[task.parentId]:[]),...task.dependsOn])]);
  return {viewVersion:m.viewVersion,task,tags:tags.slice(0,100),sections:sections.slice(0,100).filter(r=>r.kind==='section'&&r.listId===task.listId),tagsTruncated:tags.length>100,sectionsTruncated:sections.length>100,nextTag:tags.length>100?tags[99].id:null,nextSection:sections.length>100?sections[99].id:null,related};
 });
 // All module pages read their data and view fence in a single transaction.
 // Explicit catalog kind and page anchor prevent unbounded workspace scans.
 async function plannedHabits(day:string,expected:Cursor,signal?:AbortSignal){
  if(!civilDay(day))throw Error('invalid habit planning day');counter(expected,'cursor');
  const rows:{habit:Extract<EntityRow,{kind:'habit'}>;checkin:CheckinRow|null}[]=[];let examined=0;
  for await(const habit of reportRows('view-kind:habit:',expected)){
   signal?.throwIfAborted();if(++examined>10000)throw Error('习惯规划超过10000项读取预算');if(habit.kind!=='habit')throw Error('invalid habit index');
   if(habitStatus(habit)!=='active'||!habitPlanned(habit,day))continue;
   if(rows.length>=1000)throw Error('当日规划习惯超过1000项预算');
   const checkin=await read(async t=>{
    if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
    const id=await get<EntityId>(t,'view-business:checkin:'+habit.id+':'+day);if(id===undefined)return null;
    const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
    if(row.kind!=='checkin'||row.habitId!==habit.id||row.day!==day)throw Error('invalid planned habit checkin');return row;
   });
   rows.push({habit,checkin});
  }
  signal?.throwIfAborted();await checkReportVersion(expected);return {viewVersion:expected,day,rows};
 }
 async function habitStatistics(id:EntityId,today:string,expected:Cursor,signal?:AbortSignal){
  uuid(id,'entity');counter(expected,'cursor');if(!civilDay(today))throw Error('invalid habit statistics day');
  const habit=await read(async t=>{if((await meta(t)).viewVersion!==expected)throw Error('view-changed');const r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);if(r.kind!=='habit')throw Error('invalid habit');return r});
  const records:import('../../core/v3/habit-statistics.ts').HabitCheckinFact[]=[];
  const first=habit.rhythm?.[0]?.from;
  if(first&&first<=today){
   if((Date.parse(today)-Date.parse(first))/86400000>=HABIT_HISTORY_DAYS)throw Error('习惯周期历史超过100年读取预算');
   let examined=0;
   // Checkin index is ordered by civil day. Retain only compact facts in
   // the actual reporting range, not potentially large immutable journals.
   for await(const row of reportRows('view-checkin:'+id+':',expected)){
    signal?.throwIfAborted();if(row.kind!=='checkin'||row.habitId!==id)throw Error('invalid habit statistics index');
    if(row.day>today)break;
    if(++examined>HABIT_HISTORY_DAYS)throw Error('习惯历史超过36600条读取预算');
    if(row.day>=first)records.push({habitId:row.habitId,day:row.day,amount:row.amount,targetAtRecord:row.targetAtRecord});
   }
  }
  await checkReportVersion(expected);signal?.throwIfAborted();
  return {viewVersion:expected,stats:habitCycleStats(habit,today,records)};
 }
 const habitMonth=(id:EntityId,month:string,expected:Cursor)=>read(async t=>{
  uuid(id,'entity');counter(expected,'cursor');if(!/^\d{4}-\d{2}$/.test(month)||!civilDay(month+'-01'))throw Error('invalid habit month');
  const m=await meta(t);if(m.viewVersion!==expected)return {status:'restart' as const,viewVersion:m.viewVersion};
  const habit=await get<EntityRow>(t,key('view:',id));validateRow(habit,space);if(habit.kind!=='habit')throw Error('invalid habit');
  const records:CheckinRow[]=[];
  for(const [k,raw] of await t.scan('view-checkin:'+id+':'+month+'-',32)){
   const row=await get<EntityRow>(t,key('view:',uuid(JSON.parse(raw),'entity')));validateRow(row,space);
   if(row.kind!=='checkin'||row.habitId!==id||!row.day.startsWith(month+'-')||viewIndex(row)!==k)throw Error('invalid habit month index');
   records.push(row);
  }
  if(records.length>31||new Set(records.map(r=>r.day)).size!==records.length)throw Error('duplicate habit day');
  return {status:'ok' as const,viewVersion:m.viewVersion,habit,month,records};
 });
 async function focusHabitOptions(focusId:EntityId|null,day:string,expected:Cursor,text:string,signal?:AbortSignal){
  if(focusId)uuid(focusId,'entity');counter(expected,'cursor');if(!civilDay(day)||typeof text!=='string'||text.length>200)throw Error('invalid focus habit query');
  const fence=await read(async t=>{
   if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
   if(!focusId)return !await get<EntityId>(t,'view-business:focus:running');
   const row=await get<EntityRow>(t,key('view:',focusId));if(row?.kind!=='focus'||row.status!=='running'||row.ownerDeviceId!==device||row.cycle)throw Error('当前计时不可联动习惯');
   if(row.habitBinding&&day!==row.habitBinding.day||day<shiftDay(row.startedAt.slice(0,10),-1)||day>shiftDay(row.startedAt.slice(0,10),1))throw Error('invalid focus habit day');
   return await t.get(key('tail:',row.id))===undefined&&await t.get(key('batch-lock:',row.id))===undefined;
  });
  const bound=focusId?await read(async t=>{if((await meta(t)).viewVersion!==expected)throw Error('view-changed');const r=await get<EntityRow>(t,key('view:',focusId));return r?.kind==='focus'?r.habitBinding?.habitId:undefined}):undefined;
  const rows:{habit:Extract<EntityRow,{kind:'habit'}>;checkin:CheckinRow|null;ready:boolean}[]=[];let scanned=0,matched=0;
  for await(const h of reportRows('view-kind:habit:',expected)){
   signal?.throwIfAborted();if(++scanned>10000)throw Error('习惯选择超过10000项预算');if(h.kind!=='habit')throw Error('invalid habit index');
   if(bound&&h.id!==bound||h.mode!=='quantity'||h.unit!=='分钟'||!habitCanRecord(h,day)||!h.name.normalize('NFC').toLocaleLowerCase().includes(text.trim().normalize('NFC').toLocaleLowerCase()))continue;
   matched++;if(rows.length>=100)continue;
   rows.push(await read(async t=>{
    if((await meta(t)).viewVersion!==expected)throw Error('view-changed');
    const id=await get<EntityId>(t,'view-business:checkin:'+h.id+':'+day);const checkin=id?await get<EntityRow>(t,key('view:',id)):null;
    if(id){validateRow(checkin,space);if(checkin.kind!=='checkin'||checkin.habitId!==h.id||checkin.day!==day)throw Error('invalid focus habit checkin')}
    const ready=await t.get(key('tail:',h.id))===undefined&&await t.get(key('batch-lock:',h.id))===undefined&&(!id||await t.get(key('tail:',id))===undefined&&await t.get(key('batch-lock:',id))===undefined);
    return {habit:h,checkin:checkin?.kind==='checkin'?checkin:null,ready};
   }));
  }
  signal?.throwIfAborted();await checkReportVersion(expected);return {viewVersion:expected,day,fence,rows,matched};
 }
 const modulePage=(kind:'habit'|'series'|'focus'|'reward'|'redemption'|'calendar'|'template'|'field'|'smart-list',day:string,after?:EntityId)=>read(async t=>{
  if(!['habit','series','focus','reward','redemption','calendar','template','field','smart-list'].includes(kind)||!civilDay(day))throw Error('invalid module query');
  const m=await meta(t);
  const focusPage=async()=>{
   let anchor:string|undefined;
   if(after){const row=await get<EntityRow>(t,key('view:',after));validateRow(row,space);if(row.kind!=='focus')throw Error('invalid focus page anchor');anchor=focusTimeIndex(row)!}
   const result:FocusRow[]=[];
   for(const [k,raw] of await t.scan('view-focus:',51,anchor)){const id=uuid(JSON.parse(raw),'entity'),row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!=='focus'||focusTimeIndex(row)!==k)throw Error('invalid focus time index');result.push(row)}
   return result;
  };
  const rows=kind==='focus'?await focusPage():await queryIndex(t,'view-kind:'+kind+':',51,after),page=rows.slice(0,50);
  const lists=await queryIndex(t,'view-kind:list:',101);
  const templateTags=kind==='template'?await queryIndex(t,'view-kind:tag:',101):[];
  if(kind==='template')for(const id of new Set(page.flatMap(r=>r.kind==='template'?r.content?.tagIds??[]:[]))){
   if(templateTags.some(r=>r.id===id))continue;const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!=='tag')throw Error('invalid template tag');templateTags.push(row);
  }
  const checkins:CheckinRow[]=[],habitWeek:CheckinRow[]=[];
  if(kind==='habit')for(const h of page){
   if(h.kind!=='habit')throw Error('invalid habit index');
   for(let i=0;i<7;i++){
    const date=shiftDay(day,-i);if(!civilDay(date))continue;
    const id=await get<EntityId>(t,'view-business:checkin:'+h.id+':'+date);
    if(id===undefined)continue;
    const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);
    if(row.kind!=='checkin'||row.habitId!==h.id||row.day!==date)throw Error('invalid checkin index');
    habitWeek.push(row);if(i===0)checkins.push(row);
   }
  }
  const runningId=await get<EntityId>(t,'view-business:focus:running');let running:FocusRow|null=null;
  if(runningId!==undefined){const r=await get<EntityRow>(t,key('view:',runningId));validateRow(r,space);if(r.kind!=='focus'||r.status!=='running')throw Error('invalid running focus index');running=r}
  const focusTasks:TaskRow[]=[];
  if(kind==='focus')for(const id of new Set([...page,...(running?[running]:[])].flatMap(r=>r.kind==='focus'&&r.taskId?[r.taskId]:[]))){
   const row=await get<EntityRow>(t,key('view:',id));if(row?.kind==='task'){validateRow(row,space);focusTasks.push(row)}
  }
  return {viewVersion:m.viewVersion,kind,day,rows:page,next:rows.length>50?page.at(-1)!.id:null,lists:lists.slice(0,100).filter((r):r is ListRow=>r.kind==='list'),listsTruncated:lists.length>100,templateTags:templateTags.filter((r):r is CatalogRow=>r.kind==='tag'),checkins,habitWeek,focusTasks,running,deviceId:device,balance:await wallet(t)};
 });
 // Each detail area requests only its own bounded data; the compatibility
 // aggregate retains the same single-transaction semantics for other callers.
 const readExtensionTask=async(t:RecordTransaction,id:EntityId)=>{
  uuid(id,'entity');const m=await meta(t),task=await get<EntityRow>(t,key('view:',id));validateRow(task,space);
  if(task.kind!=='task')throw Error('invalid task detail');
  return {viewVersion:m.viewVersion,task};
 };
 const schedulePage=async(t:RecordTransaction,task:TaskRow,reminderAfter?:EntityId)=>{
  let series:SeriesRow|null=null;
  if(task.occurrence){const r=await get<EntityRow>(t,key('view:',task.occurrence.seriesId));validateRow(r,space);if(r.kind!=='series')throw Error('invalid series');series=r}
  const reminders=await queryIndex(t,'view-child:'+task.id+':reminder:',51,reminderAfter);
  return {series,reminders:reminders.slice(0,50).filter((r):r is ReminderRow=>r.kind==='reminder'),nextReminder:reminders.length>50?reminders[49].id:null};
 };
 const resourcePage=async(t:RecordTransaction,task:TaskRow,fieldAfter?:EntityId,attachmentAfter?:EntityId)=>{
  const fields=await queryIndex(t,'view-kind:field:',51,fieldAfter);
  const attachments=await queryIndex(t,'view-child:'+task.id+':attachment:',51,attachmentAfter);
  const values:FieldValueRow[]=[];
  for(const f of fields.slice(0,50)){
   if(f.kind!=='field')throw Error('invalid field index');
   const vid=await get<EntityId>(t,'view-business:field-value:'+task.id+':'+f.id);
   if(vid!==undefined){const r=await get<EntityRow>(t,key('view:',vid));validateRow(r,space);if(r.kind!=='field-value'||r.taskId!==task.id||r.fieldId!==f.id)throw Error('invalid field value index');values.push(r)}
  }
  return {fields:fields.slice(0,50).filter((r):r is FieldRow=>r.kind==='field'&&(r.listId===task.listId||values.some(v=>v.fieldId===r.id))),nextField:fields.length>50?fields[49].id:null,values,attachments:attachments.slice(0,50).filter((r):r is AttachmentRow=>r.kind==='attachment'),nextAttachment:attachments.length>50?attachments[49].id:null};
 };
 const taskSchedule=(id:EntityId,reminderAfter?:EntityId)=>read(async t=>{
  const base=await readExtensionTask(t,id);
  return {...base,...await schedulePage(t,base.task,reminderAfter)};
 });
 const taskResources=(id:EntityId,fieldAfter?:EntityId,attachmentAfter?:EntityId)=>read(async t=>{
  const base=await readExtensionTask(t,id);
  return {...base,...await resourcePage(t,base.task,fieldAfter,attachmentAfter)};
 });
 const taskExtensions=(id:EntityId,reminderAfter?:EntityId,fieldAfter?:EntityId,attachmentAfter?:EntityId)=>read(async t=>{
  const base=await readExtensionTask(t,id);
  return {...base,...await schedulePage(t,base.task,reminderAfter),...await resourcePage(t,base.task,fieldAfter,attachmentAfter)};
 });
 const reorderContext=(listId:EntityId)=>read(async t=>{
  uuid(listId,'entity');const m=await meta(t),list=await get<EntityRow>(t,key('view:',listId));validateRow(list,space);if(list.kind!=='list')throw Error('invalid list');
  const rows=await readLifecyclePage(t,'view-active:'+listId+':',101);
  return {viewVersion:m.viewVersion,list,rows:rows.slice(0,100),complete:rows.length<=100};
 });
 function readHistory(raw:string):History{
  const h=JSON.parse(raw) as History;
  if(!exact(h,['operation','at','receipt','outcome','reason','beforeEdit'])||!instant(h.at)||!['confirmed','conflict'].includes(h.outcome))throw Error('invalid history');
  validateOperation(h.operation);validateBeforeEdit(h.operation,h.beforeEdit);if(h.operation.workspaceId!==space||h.operation.deviceId!==device||h.operation.generation!==generation)throw Error('history scope mismatch');
  if(h.receipt)checkReceipt(h.receipt,h.operation);
  if(h.outcome==='confirmed'&&(h.receipt?.status!=='accepted'||h.reason!==null)||h.outcome==='conflict'&&(h.receipt?.status==='accepted'||typeof h.reason!=='string'))throw Error('invalid history outcome');
  return h;
 }
 const history=(limit=100,after?:Cursor)=>read(async t=>{
  if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Error('invalid history limit');
  if(after!==undefined)counter(after,'cursor');
  const rows=[];
  for(const [k,raw] of await t.scan('history:',limit,after===undefined?undefined:'history:'+after.padStart(19,'0'))){
   if(!/^history:[0-9]{19}$/.test(k))throw Error('invalid history sequence');
   const h=readHistory(raw);
   rows.push({sequence:counter(BigInt(k.slice(8)).toString(),'cursor'),...h});
  }
  return rows;
 });
 const taskActivityPage=(id:EntityId,expected:Cursor,after?:Cursor)=>read(async t=>{
  uuid(id,'entity');counter(expected,'cursor');if(after!==undefined)counter(after,'cursor');
  const m=await meta(t);if(m.viewVersion!==expected)return {status:'restart' as const,viewVersion:m.viewVersion};
  const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!=='task')throw Error('invalid task activity');
  const entries=await t.scan('history:',101,after===undefined?undefined:'history:'+after.padStart(19,'0'));
  const page=entries.slice(0,100),items:{sequence:Cursor;at:string;outcome:History['outcome'];types:string[]}[]=[];
  for(const [k,raw] of page){
   if(!/^history:[0-9]{19}$/.test(k))throw Error('invalid history sequence');
   const h=readHistory(raw),c=h.operation.command,commands=c.type==='transaction.apply'?c.commands:[c];
   const types=commands.filter(c=>c.id===id||c.type==='task.create'&&c.parent?.id===id||c.type==='task.completeBatch'&&c.others.some(m=>m.id===id)||c.type==='list.reorder'&&c.members.some(m=>m.id===id)||c.type==='list.statusConfig'&&c.members.some(m=>m.id===id)||c.type==='series.advance'&&c.nextId===id||'taskId' in c&&c.taskId===id).map(c=>c.type==='task.patch'&&Object.hasOwn(c.patch,'executionHold')?'task.executionHold':c.type);
   if(types.length)items.push({sequence:counter(BigInt(k.slice(8)).toString(),'cursor'),at:h.at,outcome:h.outcome,types:[...new Set(types)]});
  }
  const observed=(await t.scan(observedPrefix(id),30)).map(([k,raw])=>{const r=readObserved(raw);if(k!==observedPrefix(id)+r.cursor.padStart(19,'0')||BigInt(r.cursor)>BigInt(m.cursor))throw Error('invalid observed task cursor');return r}).reverse();
  return {status:'ok' as const,viewVersion:m.viewVersion,observed,items,examined:page.length,next:entries.length>100?counter(BigInt(page.at(-1)![0].slice(8)).toString(),'cursor'):null};
 });
 const pruneConfirmedHistory=(through:Cursor,limit=100,after?:Cursor)=>write(async t=>{
  const m=await meta(t);counter(through,'cursor');
  if(!Number.isSafeInteger(limit)||limit<1||limit>500||BigInt(through)>BigInt(m.sequence))throw Error('invalid history retention request');
  if(after!==undefined){counter(after,'cursor');if(BigInt(after)>BigInt(through))throw Error('invalid history retention anchor')}
  let removed=0,examined=0,last:Cursor|null=null;
  // Process a bounded prefix and preserve every conflict; callers paginate
  // separately using the explicit after cursor in history().
  for(const [k,raw] of await t.scan('history:',limit,after===undefined?undefined:'history:'+after.padStart(19,'0'))){
   if(!/^history:[0-9]{19}$/.test(k))throw Error('invalid history sequence');
   const seq=counter(BigInt(k.slice(8)).toString(),'cursor');if(BigInt(seq)>BigInt(through))break;
   examined++;last=seq;const h=readHistory(raw);
   if(h.outcome!=='confirmed')continue;
   const identityRecord=await get<IdentityRecord|true>(t,key('identity:',h.operation.operationId));
   const receipt=await get<Receipt>(t,key('finished:',h.operation.operationId));
   if(!identityRecord||!receipt||canonical(receipt)!==canonical(h.receipt))throw Error('history evidence missing');
   // Keep the idempotency fence and capture status, only remove history body.
   await t.remove(k);removed++;
  }
  if(removed){m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m)}
  return {removed,examined,last};
 });
 // Read-only retention inventory: authoritative revision, not optimistic
 // view or local clock, determines whether an inverse patch is obsolete.
 const inspectUndoRetention=(limit=100,after?:Cursor)=>read(async t=>{
  const m=await meta(t);
  if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('invalid undo inventory limit');
  if(after!==undefined)counter(after,'cursor');
  let examined=0,obsolete=0,protectedCount=0,unverified=0,reclaimableBytes=0,last:Cursor|null=null;
  for(const [k,raw] of await t.scan('history:',limit,after===undefined?undefined:'history:'+after.padStart(19,'0'))){
   if(!/^history:[0-9]{19}$/.test(k))throw Error('invalid history sequence');
   last=counter(BigInt(k.slice(8)).toString(),'cursor');examined++;
   const h=readHistory(raw);
   if(h.beforeEdit===null)continue;
   if(h.outcome!=='confirmed'||h.operation.command.type!=='task.edit'||h.receipt?.status!=='accepted'||h.receipt.entityRevision===null){protectedCount++;continue}
   const row=await get<EntityRow>(t,key('confirmed:',h.operation.command.id));
   const receipt=await get<Receipt>(t,key('finished:',h.operation.operationId));
   if(!row||!receipt||canonical(receipt)!==canonical(h.receipt)||await t.get(key('identity:',h.operation.operationId))===undefined){unverified++;continue}
   validateRow(row,space);
   if(row.id!==h.operation.command.id)throw Error('invalid confirmed identity');
   if((row.kind!=='task'&&row.kind!=='task-tombstone')||BigInt(row.revision)<BigInt(h.receipt.entityRevision)){unverified++;continue}
   if(BigInt(row.revision)===BigInt(h.receipt.entityRevision)){protectedCount++;continue}
   obsolete++;reclaimableBytes+=jsonBytes(h.beforeEdit)-jsonBytes(null);
  }
  return {viewVersion:m.viewVersion,examined,obsolete,protectedCount,unverified,reclaimableBytes,next:examined===limit?last:null};
 });
 const prepareUndoEdit=(sequence:Cursor)=>read(async t=>{
  counter(sequence,'cursor');const raw=await t.get('history:'+sequence.padStart(19,'0'));if(raw===undefined)throw Error('history not found');
  const h=readHistory(raw);
  if(h.outcome!=='confirmed'||h.operation.command.type!=='task.edit'||h.receipt?.status!=='accepted'||h.receipt.entityRevision===null||h.beforeEdit===null)throw Error('edit cannot be undone');
  const row=await get<EntityRow>(t,key('view:',h.operation.command.id));
  if(row?.kind!=='task'||row.status==='deleted'||row.revision!==h.receipt.entityRevision||await t.get(key('tail:',row.id))!==undefined)throw Error('undo requires unchanged confirmed task');
  const command:Command={type:'task.undoEdit',id:row.id,baseRevision:row.revision,originalOperationId:h.operation.operationId,patch:h.beforeEdit};
  return command;
 });
 // Bounded traversal of existing child index; no migration required for
 // deployed index format (unchanged by metadata epoch 4). The anchor is the last examined index key.
 const habitReminderCandidateIn=async(t:RecordTransaction,h:Extract<EntityRow,{kind:'habit'}>,now:number)=>{
  const due=dueHabitReminder(h,null,now);if(!due)return null;const day=due.day;
  const id=await get<EntityId>(t,'view-business:checkin:'+h.id+':'+day);
  let checkin:CheckinRow|null=null;
  if(id){const row=await get<EntityRow>(t,key('view:',id));validateRow(row,space);if(row.kind!=='checkin'||row.habitId!==h.id||row.day!==day)throw Error('invalid reminder checkin');checkin=row}
  const prior=await get<string>(t,'delivered-habit:'+h.id);
  if(prior!==undefined&&!civilDay(prior))throw Error('invalid habit delivery day');
  return prior&&prior>=day?null:dueHabitReminder(h,checkin,now);
 };
 const habitReminderPage=(now:number,after?:string)=>read(async t=>{
  if(!Number.isFinite(now)||after!==undefined&&!after.startsWith('view-kind:habit:'))throw Error('invalid habit reminder scan');
  await meta(t);const keys=await t.scan('view-kind:habit:',201,after),rows:NonNullable<ReturnType<typeof dueHabitReminder>>[]=[];
  for(const [k,raw] of keys.slice(0,200)){const id=uuid(JSON.parse(raw),'entity'),h=await get<EntityRow>(t,key('view:',id));validateRow(h,space);if(h.kind!=='habit'||viewIndex(h)!==k)throw Error('invalid habit reminder index');if(!h.reminderTime)continue;const r=await habitReminderCandidateIn(t,h,now);if(r)rows.push(r)}
  return {rows,next:keys.length>200?keys[199][0]:null};
 });
 const habitReminderCandidate=(id:EntityId,identity:string,now:number)=>read(async t=>{
  uuid(id,'entity');const h=await get<EntityRow>(t,key('view:',id));if(h?.kind!=='habit')return null;
  validateRow(h,space);const candidate=await habitReminderCandidateIn(t,h,now);return candidate?.identity===identity?candidate:null;
 });
 // The history is a bounded local diagnostic log, independent of durable
 // deduplication fences. No notification receipt or read status is inferred.
 const deliveryLog=async(t:RecordTransaction,record?:DeliveryRecord)=>{
  const rows=await get<DeliveryRecord[]>(t,'notification-history')??[];
  if(!Array.isArray(rows)||rows.length>200||rows.some(r=>!exact(r,['kind','id','title','identity','submittedAt'])||!['task','habit','followup'].includes(String(r.kind))||typeof r.title!=='string'||typeof r.identity!=='string'||!instant(r.submittedAt)))throw Error('提醒记录损坏，保留原记录');
  if(record&&!rows.some(r=>r.identity===record.identity))await put(t,'notification-history',[record,...rows].slice(0,200));
  return rows;
 };
 const notificationHistory=()=>read(async t=>{await meta(t);return deliveryLog(t)});
 const followupCandidateIn=async(t:RecordTransaction,task:TaskRow,now:number)=>{
  const candidate=dueFollowup(task,now);if(!candidate)return null;
  const prior=await get<string>(t,'delivered-followup:'+task.id);
  if(prior!==undefined&&!civilDay(prior))throw Error('invalid followup delivery day');
  return prior&&prior>=candidate.day?null:candidate;
 };
 const followupPage=(now:number,after?:string)=>read(async t=>{
  if(!Number.isFinite(now)||after!==undefined&&!after.startsWith('view-active:'))throw Error('invalid followup scan');
  await meta(t);const keys=await t.scan('view-active:',201,after),rows:NonNullable<ReturnType<typeof dueFollowup>>[]=[];
  for(const [k,raw] of keys.slice(0,200)){
   const id=uuid(JSON.parse(raw),'entity'),task=await get<EntityRow>(t,key('view:',id));validateRow(task,space);
   if(task.kind!=='task'||lifecycleIndex(task)!==k)throw Error('invalid followup task index');
   const candidate=await followupCandidateIn(t,task,now);if(candidate)rows.push(candidate);
  }
  return {rows,next:keys.length>200?keys[199][0]:null};
 });
 const followupCandidate=(id:EntityId,identity:string,now:number)=>read(async t=>{
  uuid(id,'entity');const task=await get<EntityRow>(t,key('view:',id));if(task?.kind!=='task')return null;
  validateRow(task,space);const candidate=await followupCandidateIn(t,task,now);return candidate?.identity===identity?candidate:null;
 });
 const markFollowup=(id:EntityId,day:string,record:DeliveryRecord)=>write(async t=>{
  uuid(id,'entity');if(!civilDay(day))throw Error('invalid followup day');const prior=await get<string>(t,'delivered-followup:'+id);
  if(!prior||day>prior){await put(t,'delivered-followup:'+id,day);await deliveryLog(t,record)}
 });
 const markHabitReminder=(id:EntityId,day:string,record?:DeliveryRecord)=>write(async t=>{
  uuid(id,'entity');if(!civilDay(day))throw Error('invalid habit delivery day');const prior=await get<string>(t,'delivered-habit:'+id);if(!prior||day>prior){await put(t,'delivered-habit:'+id,day);if(record)await deliveryLog(t,record)}
 });
 const reminderPage=(now:number,after?:string)=>read(async t=>{
  if(!Number.isFinite(now)||after!==undefined&&!after.startsWith('view-child:'))throw Error('invalid reminder scan');
  await meta(t);const items=await t.scan('view-child:',201,after),rows:{reminder:ReminderRow;task:TaskRow;identity:string}[]=[];
  for(const [k,raw] of items.slice(0,200)){
   if(!k.includes(':reminder:'))continue;
   const id=uuid(JSON.parse(raw),'entity'),r=await get<EntityRow>(t,key('view:',id));validateRow(r,space);
   if(r.kind!=='reminder'||childIndex(r)!==k)throw Error('invalid reminder index');
   const task=await get<EntityRow>(t,key('view:',r.taskId));validateRow(task,space);
   if(task.kind!=='task')throw Error('invalid reminder task');
   const identity=reminderIdentity(r,task);
   if(dueReminder(r,task,now)&&!await get<string[]>(t,'delivered:'+r.id).then(v=>v?.includes(identity)))rows.push({reminder:r,task,identity});
  }
  return {rows,next:items.length>200?items[199][0]:null};
 });
 const reminderCandidate=(id:EntityId,expected:string,now:number)=>read(async t=>{
  uuid(id,'entity');const r=await get<EntityRow>(t,key('view:',id));if(r?.kind!=='reminder')return null;
  const task=await get<EntityRow>(t,key('view:',r.taskId));if(task?.kind!=='task'||reminderIdentity(r,task)!==expected||!dueReminder(r,task,now)||(await get<string[]>(t,'delivered:'+id))?.includes(expected))return null;
  return {reminder:r,task,identity:expected};
 });
 const markReminder=(id:EntityId,identity:string,record?:DeliveryRecord)=>write(async t=>{
  const history=await get<string[]>(t,'delivered:'+id)??[];
  if(!history.includes(identity)){await put(t,'delivered:'+id,[...history,identity]);if(record)await deliveryLog(t,record)}
 });
 const captureStatus=(operationId:OperationId)=>read(async t=>{
  uuid(operationId,'operation');await meta(t);
  const entry=await get<IdentityRecord|true>(t,key('identity:',operationId));
  if(!entry||entry===true)return null;
  if(!exact(entry,['operation','sequence','source']))throw Error('invalid operation identity');
  validateOperation(entry.operation);counter(entry.sequence,'cursor');
  if(entry.operation.operationId!==operationId||entry.operation.workspaceId!==space||entry.operation.deviceId!==device||entry.operation.generation!==generation)throw Error('invalid operation identity');
  const p=await get<Pending>(t,key('outbox:',entry.sequence.padStart(19,'0')));
  if(p){
   if(canonical(p.operation)!==canonical(entry.operation))throw Error('outbox identity mismatch');
   if(p.receipt)checkReceipt(p.receipt,p.operation);
   return {phase:p.receipt?.status==='accepted'?'awaiting-confirmation':p.receipt||p.blocked?'conflict':'queued',receipt:p.receipt};
  }
  const conflict=await get<Pending>(t,key('conflict:',operationId));
  if(conflict){if(canonical(conflict.operation)!==canonical(entry.operation))throw Error('conflict identity mismatch');if(conflict.receipt)checkReceipt(conflict.receipt,entry.operation);return {phase:'conflict',receipt:conflict.receipt}}
  const finished=await get<Receipt>(t,key('finished:',operationId));
  if(!finished)throw Error('operation evidence missing');checkReceipt(finished,entry.operation);
  return {phase:finished.status==='accepted'?'confirmed':'conflict',receipt:finished};
 });
 const status=()=>read(async t=>{const m=await meta(t);return {cursor:m.cursor,pending:(await checkedPending(t,identity,m)).map(([,p])=>p)}});
 const syncState=()=>read(async t=>{const m=await meta(t),first=await firstPending(t,identity,m);return {cursor:m.cursor,pendingCount:m.pendingCount,first}});

 async function discardRejected(){
  return write(async t=>{
   const m=await meta(t),pending=await checkedPending(t,identity,m),first=pending[0];
   if(!first?.[1].receipt||first[1].receipt.status==='accepted')throw Error('terminal rejection required');
   // All subsequent requests may depend on the rejected operation. Preserve
   // them as recoverable conflicts, never transmit them with an altered base.
   const affected=new Set<EntityId>();
   for(const [k,p] of pending){
    for(const r of p.predicted){await readPrediction(t,p,r);affected.add(r.id)}
    await put(t,'history:'+k.slice(7),{operation:p.operation,at:p.at,receipt:p.receipt,outcome:'conflict',reason:p.receipt?.reason??p.blocked??'queue-discarded',beforeEdit:p.beforeEdit} satisfies History);
    if(await t.get(key('conflict:',p.operation.operationId))!==undefined)throw Error('conflict evidence already archived');
    await put(t,key('conflict:',p.operation.operationId),p);await t.remove(k);await t.remove(key('tail:',p.operation.command.id));
    if(multiEntityCommand(p.operation.command))for(const id of commandTargets(p.operation.command))await t.remove(key('batch-lock:',id));
    if(p.receipt)await put(t,key('finished:',p.operation.operationId),p.receipt);
   }
   for(const id of affected)await removeView(t,id);
   for(const id of affected){const r=await get<EntityRow>(t,key('confirmed:',id));if(r)await writeView(t,r)}
   m.pendingCount=0;m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
  });
 }
 // Administrative acknowledgement only: no command submission, no cloud
 // transport, no implicit inference from a manual edit. One immutable terminal
 // event per conflict; the next stage owns actual decision execution.
 const conflictResolution=(id:OperationId)=>read(async t=>{
  uuid(id,'operation');if(await t.get(key('conflict:',id))===undefined)throw Error('conflict evidence missing');
  return readConflictResolution(t,id,device);
 });
 async function acknowledgeConflict(id:OperationId,status:ResolvedConflictStatus,basis:string,eventId:string,at:string,expected:Cursor,confirmedOperationId:OperationId|null=null){
  return write(async t=>{
   const m=await meta(t);if(m.viewVersion!==counter(expected,'cursor'))throw Error('view-changed');
   if(m.pendingCount!==0)throw Error('pending operations must be confirmed before conflict acknowledgement');
   const p=await get<Pending>(t,key('conflict:',uuid(id,'operation')));
   if(!p)throw Error('conflict evidence missing');validateOperation(p.operation);
   if(p.operation.operationId!==id||p.operation.workspaceId!==space||p.operation.deviceId!==device||p.operation.generation!==generation)throw Error('conflict scope mismatch');
   if((await readConflictResolution(t,id,device)).status!=='unresolved')throw Error('conflict already handled');
   if(await t.get(conflictAuditKey(eventId))!==undefined)throw Error('decision identity already used');
   const predictions=[];for(const r of p.predicted)predictions.push(await readPrediction(t,p,r));
   const audit:ConflictAudit={eventId,operationId:id,from:'unresolved',to:status,actorDeviceId:device,at,basis,viewVersion:m.viewVersion,evidenceSha256:conflictEvidenceDigest(p,predictions),confirmedOperationId};
   validateConflictAudit(audit);
   if(confirmedOperationId){
    // Confirm a fresh, independently accepted operation affecting this
    // conflict's target. This is manual acknowledgement, not a merge engine.
    let oldSequence:string|undefined,newSequence:string|undefined,proof:History|undefined,after:string|undefined;
    for(;;){
     const page=await t.scan('history:',32,after);if(!page.length)break;
     for(const [k,raw] of page){const h=readHistory(raw);
      if(h.operation.operationId===id)oldSequence=k;
      if(h.operation.operationId===confirmedOperationId){newSequence=k;proof=h}
     }
     if(oldSequence&&newSequence)break;after=page[page.length-1][0];
    }
    if(!oldSequence||!newSequence||newSequence<=oldSequence||proof?.outcome!=='confirmed'||proof.receipt?.status!=='accepted'||!commandTargets(proof.operation.command).some(target=>commandTargets(p.operation.command).includes(target)))throw Error('fresh confirmed operation proof required');
    if(proof.operation.workspaceId!==space||proof.operation.deviceId!==device||proof.operation.generation!==generation)throw Error('resolution proof scope mismatch');
    checkReceipt(proof.receipt,proof.operation);
    if(canonical(await get(t,key('finished:',confirmedOperationId))??null)!==canonical(proof.receipt))throw Error('resolution receipt evidence missing');
   }
   const state:ConflictResolution={operationId:id,status,eventId};validateConflictResolution(state);
   await put(t,conflictAuditKey(eventId),audit);await put(t,conflictResolutionKey(id),state);
   m.viewVersion=nextCounter(m.viewVersion,'cursor');await put(t,'meta',m);
   return {state,audit};
  });
 }
 const conflicts=()=>read(async t=>{
  const result=[];
  for(const [,p] of await entries<Pending>(t,'conflict:')){
   validateOperation(p.operation);
   if(p.operation.workspaceId!==space||p.operation.deviceId!==device||p.operation.generation!==generation)throw Error('conflict scope mismatch');
   const predicted=[];for(const r of p.predicted)predicted.push(await readPrediction(t,p,r));
   result.push({...p,predicted});
  }
  return result;
 });
 return {isInitialized,openLocalFormat,maintainLocalImages,indexMaintenanceStatus,maintainSearchIndex,maintainBrowseIndex,maintainPlanningIndex,maintainStatisticsIndex,maintainStatisticsAggregate,maintainListStatisticsAggregate,maintainPartitions,maintainEvidence,maintainReviewReport,maintainReviewIndex,maintainTaskFocusIndex,maintainSessionIndex,inspectStaging:()=>readRaw(t=>inspectStaging(t,space)),hasAutomaticSeries,focusClockState,focusCycleCandidate,catalogVersion,bootstrap,snapshotProgress,beginSnapshot,appendSnapshot,discardSnapshot,publishSnapshot,beginFragment,appendFragment,stagedCommit,execute,nextPush,receiveReceipt,receiveCommit,find,findConfirmed,list,listTasks,listCatalog,listChildren,listCheckins,listActiveTasks,listTrash,taskPage,nextActionPage,focusTaskPicker,planningAgenda,taskWorkspace,searchCommands,resolveSearchHit,goalProgress,bundleTemplateModel,saveBundleTemplate,previewBundle,executeBundle,projectGoalModel,saveProjectGoal,reviewModel,reviewReportSummary,reviewReportPage,freezePlanBaseline,statisticsWorkspace,statisticsOverview,statisticsPartitions,habitPartition,activityDrillPage,durationEvidence,focusQueueModel,taskFocusModel,focusSessionHistory,focusRecoveryModel,contentImage,archiveRestoreStatus,restoreArchiveFields,importArchiveTasks,projectArchiveCatalog,readProjectArchive,captureProjectArchive,projectForecast,weeklyPlanning,executeWeeklyReflow,smartPlanning,executeSmartPlanning,workflowWorkspace,saveWorkflow,previewWorkflow,executeWorkflow,undoWorkflow,planningPage,boardWindow,calendarSupplement,calendarYear,timelineWorkspace,smartLists,statusMigration,sectionMigration,taskDetail,prepareChecklistAppend,prepareChecklistOrder,taskChildrenPage,taskActivityPage,taskOrganization,taskGroupPage,taskSchedule,taskResources,taskExtensions,modulePage,focusHabitOptions,plannedHabits,habitStatistics,habitMonth,reorderContext,history,pruneConfirmedHistory,inspectUndoRetention,prepareUndoEdit,pointsBalance,reminderPage,reminderCandidate,markReminder,habitReminderPage,habitReminderCandidate,markHabitReminder,followupPage,followupCandidate,markFollowup,notificationHistory,captureStatus,status,syncState,discardRejected,conflicts,conflictResolution,acknowledgeConflict};
}
