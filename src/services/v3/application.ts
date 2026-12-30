import {snapshotPageArgs} from './task-page-request.ts';
import {inspectContentArchive} from '../../core/v3/content-archive.ts';
import type {ContentArchive,RestoreSelection} from '../../core/v3/content-archive.ts';
import type {WeeklyQuery,Move,SmartQuery,Placement} from '../../core/v3/weekly-planning.ts';
import type {WorkflowRule} from '../../core/workflow.types.ts';
import {uuid,transactionCommand,canonical,counter} from '../../core/v3/contracts.ts';
import type {Command,OperationId,Cursor,TransactionMember,EntityId} from '../../core/v3/contracts.ts';
import type {RecordStore} from './record-store.ts';
import type {Scope,Transport} from './transport.ts';
import {focusMembers} from './focus-queue-reader.ts';
import {createV3Repository,snapshotDiscardExpectation,type DiscardRejectedExpectation} from './repository.ts';
import {createSyncEngine} from './sync-engine.ts';
import {unknownCapacity,type CapacityMonitor} from './storage-pressure.ts';
// Application-facing composition boundary. The host chooses its storage and
// credentials; a returning device can open offline without a network probe.
export type WebCoordination={exclusive:<T>(kind:'sync'|'delivery',work:()=>Promise<T>)=>Promise<T>;changed:()=>void;deferIndexes?:boolean;capacity?:CapacityMonitor;foreground?:<T>(work:()=>Promise<T>)=>Promise<T>};
export async function openV3Application(store:RecordStore,scope:Scope,transport:Transport,clock=()=>new Date().toISOString(),coordination?:WebCoordination){
 const repository=createV3Repository(store,scope);
 if(!await repository.openLocalFormat()){if(transport.bootstrapInto)await transport.bootstrapInto(repository,counter('0','cursor'));else await repository.bootstrap(await transport.bootstrap())}
 await repository.maintainLocalImages();
 const maintainSearch=async()=>{try{await repository.maintainSearchIndex()}catch{/* legacy full scan remains available */}try{await repository.maintainBrowseIndex()}catch{/* legacy browse remains available */}try{await repository.maintainPlanningIndex()}catch{/* legacy planning remains available */}try{await repository.maintainStatisticsIndex()}catch{/* legacy statistics remains available */}try{await repository.maintainReviewIndex()}catch{/* full review task scan remains available */}try{await repository.maintainTaskFocusIndex()}catch{/* full focus scan remains available */}try{await repository.maintainSessionIndex()}catch{/* full session scan remains available */}try{await repository.maintainListStatisticsAggregate()}catch{/* full scoped statistics remains available */}try{await repository.maintainReviewReport()}catch{/* bounded review remains unavailable */}try{await repository.maintainEvidence()}catch{/* original full statistics remains available */}try{await repository.maintainPartitions()}catch{/* full statistics remains available */}try{await repository.maintainStatisticsAggregate()}catch{/* full statistics remains available */}};
 if(!coordination?.deferIndexes)await maintainSearch();
 const engine=createSyncEngine(repository,transport);
 const listeners=new Set<(kind:'authority'|'indexes')=>void>(),delivering=new Set<string>();
 let closed=false;const active=new Set<Promise<unknown>>();
 const assertOpen=()=>{if(closed)throw Error('V3 application closed')};
 // Capture submitted data before the first microtask and any foreground
 // wait. Queries may contain live signals and delivery calls carry functions.
 const run=<A extends unknown[],T>(
  fn:(...args:A)=>Promise<T>,foreground=true,snapshot?:(input:A)=>A
 )=>(...args:A):Promise<T>=>{
  try{
   assertOpen();
   if(snapshot)args=snapshot(args);
  }catch(e){return Promise.reject(e)}
  const p=Promise.resolve().then(()=>foreground&&coordination?.foreground?coordination.foreground(()=>fn(...args)):fn(...args));
  active.add(p);
  void p.then(()=>active.delete(p),()=>active.delete(p));
  return p;
 };
 const submit=<A extends unknown[],T>(fn:(...args:A)=>Promise<T>)=>run(fn,true,input=>structuredClone(input));
 // Keep the canonical archive text while waiting for the foreground lock.
 // Only copy the small selection. Verification still precedes any write.
 const submitArchive=<A extends unknown[],T>(fn:(image:ContentArchive['image'],...args:A)=>Promise<T>)=>{
  const dispatch=run(async(text:string,...args:A)=>{
   const verified=await inspectContentArchive(text);
   assertOpen();
   return fn(verified.image,...args);
  });
  return async(archive:ContentArchive,...args:A)=>{
   assertOpen();
   return dispatch(canonical(archive),...structuredClone(args));
  };
 };
 const notify=(publish=true,kind:'authority'|'indexes'='authority')=>{if(publish){try{coordination?.changed()}catch{/* local transaction is already committed */}}if(closed)return;for(const listener of listeners){try{listener(kind)}catch{/* observer failures cannot reverse a committed write */}}};
 const exclusive=<T>(kind:'sync'|'delivery',work:()=>Promise<T>)=>coordination?coordination.exclusive(kind,async()=>{assertOpen();return work()}):work();
 return {
  refreshFromPeer(){notify(false)},
  refreshFromIndexes(){notify(false,'indexes')},
  capacityStatus:()=>coordination?.capacity?.status()??unknownCapacity,
  subscribeCapacity:(listener:()=>void)=>coordination?.capacity?.subscribe(listener)??(()=>{}),
  indexMaintenanceStatus:run(repository.indexMaintenanceStatus,false),
  indexMaintenanceBusy:()=>closed||active.size>0,
  catalogVersion:run(repository.catalogVersion,false),focusStatus:run(repository.focusStatus),focusClockState:run(repository.focusClockState,false),find:run(repository.find),findConfirmed:run(repository.findConfirmed),listTasks:run(repository.listTasks),listCatalog:run(repository.listCatalog),listChildren:run(repository.listChildren),listCheckins:run(repository.listCheckins),listActiveTasks:run(repository.listActiveTasks),listTrash:run(repository.listTrash),taskPage:run(repository.taskPage,true,snapshotPageArgs),nextActionPage:run(repository.nextActionPage,true,snapshotPageArgs),focusTaskPicker:run(repository.focusTaskPicker,true,snapshotPageArgs),planningAgenda:run(repository.planningAgenda,true,snapshotPageArgs),workspaceContext:run(repository.workspaceContext),taskFeed:run(repository.taskFeed,true,snapshotPageArgs),taskWorkspace:run(repository.taskWorkspace,true,snapshotPageArgs),searchCommands:run(repository.searchCommands),resolveSearchHit:run(repository.resolveSearchHit),goalProgress:run(repository.goalProgress),projectGoalModel:run(repository.projectGoalModel),bundleTemplateModel:run(repository.bundleTemplateModel),previewBundle:run(repository.previewBundle),reviewModel:run(repository.reviewModel),reviewReportSummary:run(repository.reviewReportSummary),reviewReportPage:run(repository.reviewReportPage),statisticsWorkspace:run(repository.statisticsWorkspace),statisticsOverview:run(repository.statisticsOverview),statisticsPartitions:run(repository.statisticsPartitions),habitPartition:run(repository.habitPartition),activityDrillPage:run(repository.activityDrillPage),durationEvidence:run(repository.durationEvidence),
  focusQueueModel:run(repository.focusQueueModel,true,args=>{
   args[0]=focusMembers(args[0]);
   return args;
  }),
  taskFocusModel:run(repository.taskFocusModel),focusSessionHistory:run(repository.focusSessionHistory),focusRecoveryModel:run(repository.focusRecoveryModel),contentImage:run(repository.contentImage),archiveRestoreStatus:run(repository.archiveRestoreStatus),projectArchiveCatalog:run(repository.projectArchiveCatalog),readProjectArchive:run(repository.readProjectArchive),projectForecast:run(repository.projectForecast),weeklyPlanning:run(repository.weeklyPlanning),smartPlanning:run(repository.smartPlanning),workflowWorkspace:run(repository.workflowWorkspace),previewWorkflow:run(repository.previewWorkflow),planningPage:run(repository.planningPage),boardWindow:run(repository.boardWindow),calendarSupplement:run(repository.calendarSupplement),calendarYear:run(repository.calendarYear),timelineWorkspace:run(repository.timelineWorkspace),smartLists:run(repository.smartLists),statusMigration:run(repository.statusMigration),sectionMigration:run(repository.sectionMigration),taskDetail:run(repository.taskDetail),prepareChecklistAppend:run(repository.prepareChecklistAppend),prepareChecklistOrder:run(repository.prepareChecklistOrder),taskChildrenPage:run(repository.taskChildrenPage),taskActivityPage:run(repository.taskActivityPage),taskOrganization:run(repository.taskOrganization),taskGroupPage:run(repository.taskGroupPage),taskSchedule:run(repository.taskSchedule),taskResources:run(repository.taskResources),taskExtensions:run(repository.taskExtensions),habitPage:run(repository.habitPage),modulePage:run(repository.modulePage),focusHabitOptions:run(repository.focusHabitOptions),habitMonth:run(repository.habitMonth),plannedHabits:run(repository.plannedHabits),habitStatistics:run(repository.habitStatistics),reorderContext:run(repository.reorderContext),history:run(repository.history),pointsBalance:run(repository.pointsBalance),status:run(repository.status,false),syncState:run(repository.syncState,false),conflicts:run(repository.conflicts),
  importArchiveTasks:submitArchive(async(image,selection:EntityId[],target:EntityId,version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.importArchiveTasks(image,selection,target,version,operationId,clock());
   notify();
   return result;
  }),
  restoreArchiveFields:submitArchive(async(image,selection:RestoreSelection[],version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.restoreArchiveFields(image,selection,version,operationId,clock());
   notify();
   return result;
  }),
  execute:submit(async(command:Command,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.execute(operationId,command,clock());notify();return result;
  }),
  advanceDueFocus:run(async(now:number=Date.now())=>{
   const candidate=await repository.focusCycleCandidate(now,uuid(crypto.randomUUID(),'entity'));
   if(!candidate)return false;assertOpen();
   await repository.execute(uuid(crypto.randomUUID(),'operation'),candidate.command,clock(),'application',candidate.viewVersion);notify();return true;
  }),
  executeFromView:submit(async(command:Command,viewVersion:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.execute(operationId,command,clock(),'application',viewVersion);notify();return result;
  }),
  executeTransaction:submit(async(commands:TransactionMember[],viewVersion:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.execute(operationId,transactionCommand(commands),clock(),'application',viewVersion);notify();return result;
  }),
  executeSmartPlanning:submit(async(query:SmartQuery,expected:Placement[],selected:import('../../core/v3/contracts.ts').EntityId[],version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.executeSmartPlanning(query,expected,selected,version,operationId,clock());notify();return result;
  }),
  executeWeeklyReflow:submit(async(query:WeeklyQuery,moves:Move[],version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.executeWeeklyReflow(query,moves,version,operationId,clock());notify();return result;
  }),
  saveBundleTemplate:submit(async(id:EntityId,value:import('../../core/v3/bundle-template.ts').BundleTemplate|null,version:Cursor)=>{await repository.saveBundleTemplate(id,value,version);notify()}),
  executeBundle:submit(async(input:import('../../core/v3/bundle-template.ts').BundleInput,expected:import('../../core/v3/bundle-template.ts').BundlePreview,version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{const result=await repository.executeBundle(input,expected,version,operationId,clock());notify();return result}),
  saveProjectGoal:submit(async(id:EntityId,goal:import('../../core/v3/project-goals.ts').ProjectGoal|null,version:Cursor,restore?:boolean)=>{await repository.saveProjectGoal(id,goal,version,clock(),restore);notify()}),
  captureProjectArchive:submit(async(id:EntityId,listId:EntityId,kind:'baseline'|'review',zone:string,marks:import('../../core/v3/project-archive.ts').ProjectMark[],notes:string,version:Cursor)=>{const result=await repository.captureProjectArchive(id,listId,kind,zone,marks,notes,version,clock());notify();return result}),
  freezePlanBaseline:run(async(date:string,zone:string,version:Cursor)=>{const result=await repository.freezePlanBaseline(date,zone,version,clock());notify();return result}),
  saveWorkflow:submit(async(rules:WorkflowRule[],version:Cursor)=>{await repository.saveWorkflow(rules,version);notify()}),
  executeWorkflow:submit(async(rules:WorkflowRule[],day:string,timeZone:string,version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.executeWorkflow(rules,day,timeZone,version,operationId,clock());notify();return result;
  }),
  undoWorkflow:run(async(runId:OperationId,version:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const result=await repository.undoWorkflow(runId,version,operationId,clock());notify();return result;
  }),
  undoEdit:run(async(sequence:Cursor,operationId:OperationId=uuid(crypto.randomUUID(),'operation'))=>{
   const command=await repository.prepareUndoEdit(sequence);
   const result=await repository.execute(operationId,command,clock());notify();return result;
  }),
  capture:submit(async(command:Command,operationId:OperationId,expectedView?:Cursor)=>{
   const result=await repository.execute(operationId,command,clock(),'capture',expectedView);notify();return result;
  }),
  habitReminderPage:run(repository.habitReminderPage,false),
  deliverHabitReminder:run(async(id:import('../../core/v3/contracts.ts').EntityId,identity:string,send:(candidate:NonNullable<Awaited<ReturnType<typeof repository.habitReminderCandidate>>>)=>Promise<void>)=>exclusive('delivery',async()=>{
   if(delivering.has(identity))return false;delivering.add(identity);
   try{const candidate=await repository.habitReminderCandidate(id,identity,Date.parse(clock()));if(!candidate||closed)return false;await send(candidate);await repository.markHabitReminder(id,candidate.day,{kind:'habit',id,title:candidate.habit.name,identity,submittedAt:clock()});return true}
   finally{delivering.delete(identity)}
  })),
  reminderPage:run(repository.reminderPage,false),
  deliverReminder:run(async(id:import('../../core/v3/contracts.ts').EntityId,identity:string,send:(candidate:NonNullable<Awaited<ReturnType<typeof repository.reminderCandidate>>>)=>Promise<void>)=>exclusive('delivery',async()=>{
   if(delivering.has(identity))return false;delivering.add(identity);
   try{const candidate=await repository.reminderCandidate(id,identity,Date.parse(clock()));if(!candidate||closed)return false;
    await send(candidate);await repository.markReminder(id,identity,{kind:'task',id,title:candidate.task.title,identity,submittedAt:clock()});return true;
   }finally{delivering.delete(identity)}
  })),
  followupPage:run(repository.followupPage,false),
  notificationHistory:run(repository.notificationHistory),
  deliverFollowup:run(async(id:EntityId,identity:string,send:(candidate:NonNullable<Awaited<ReturnType<typeof repository.followupCandidate>>>)=>Promise<void>)=>exclusive('delivery',async()=>{
   if(delivering.has(identity))return false;delivering.add(identity);
   try{const candidate=await repository.followupCandidate(id,identity,Date.parse(clock()));if(!candidate||closed)return false;
    await send(candidate);await repository.markFollowup(id,candidate.day,{kind:'followup',id,title:candidate.task.title,identity,submittedAt:clock()});return true;
   }finally{delivering.delete(identity)}
  })),
  captureStatus:run(repository.captureStatus),
  sync:run(async()=>exclusive('sync',async()=>{
   const before=coordination?await repository.catalogVersion():null;
   try{if(!coordination?.deferIndexes)await maintainSearch();await engine.sync()}finally{
    // An idle sync must not wake other tabs into an endless ping-pong.
    const changed=coordination?await repository.catalogVersion().then(v=>v!==before,()=>true):true;
    notify(changed);
   }
  })),
  maintainSearchIndex:run(repository.maintainSearchIndex,false),
  maintainBrowseIndex:run(repository.maintainBrowseIndex,false),
  maintainPlanningIndex:run(repository.maintainPlanningIndex,false),
  maintainStatisticsIndex:run(repository.maintainStatisticsIndex,false),maintainReviewIndex:run(repository.maintainReviewIndex,false),maintainTaskFocusIndex:run(repository.maintainTaskFocusIndex,false),maintainSessionIndex:run(repository.maintainSessionIndex,false),maintainStatisticsAggregate:run(repository.maintainStatisticsAggregate,false),maintainListStatisticsAggregate:run(repository.maintainListStatisticsAggregate,false),maintainPartitions:run(repository.maintainPartitions,false),maintainEvidence:run(repository.maintainEvidence,false),maintainReviewReport:run(repository.maintainReviewReport,false),
  inspectStaging:run(repository.inspectStaging),
  inspectUndoRetention:run(repository.inspectUndoRetention),
  pruneConfirmedHistory:run(async(through:Cursor,limit:number=100,after?:Cursor)=>{const result=await repository.pruneConfirmedHistory(through,limit,after);notify();return result}),
  discardRejected:run(async(expected?:DiscardRejectedExpectation)=>{
   await repository.discardRejected(expected);notify();
  },true,args=>{
   args[0]=snapshotDiscardExpectation(args[0]);
   return args;
  }),
  subscribe(listener:(kind:'authority'|'indexes')=>void){assertOpen();listeners.add(listener);return()=>{listeners.delete(listener)}},
  async freezeForRebind(){
   assertOpen();closed=true;listeners.clear();await Promise.allSettled([...active]);
   const state=await repository.syncState();
   if(state.pendingCount!==0||(await repository.conflicts()).length!==0)throw Error('未同步或冲突操作仍在旧设备中，禁止重新绑定');
  },
  dispose(){closed=true;listeners.clear();return Promise.allSettled([...active]).then(()=>undefined)}

 };
}
