import {shiftDay} from '../civil-date.ts';
import {inheritedPeriod,periodFields} from './period-inheritance.ts';
import {canonical,counter,nextCounter,emptyOrganization,emptyTiming,focusActiveMs,nextFocusCycle,focusStageTarget,habitStatus,habitCanRecord,nextHabitMonday,habitTargetAt,appendHabitEntry,habitManualEntries,HABIT_JOURNAL_LIMIT,validFocusHabitBinding} from './contracts.ts';
import type {Command,EntityRow,EntityId,WorkspaceId,DeviceId,SeriesRow,TaskRow,FocusRow,FocusQueueMember} from './contracts.ts';
import type {Decision,Lookup} from './task-domain.ts';
import {civilDay,occursOn,nextCompletionDay} from './recurrence.ts';
export type BusinessLookup=(key:string)=>EntityRow|undefined;
export const businessKey=(r:EntityRow):string|null=>r.kind==='field-value'?'field-value:'+r.taskId+':'+r.fieldId:r.kind==='checkin'?'checkin:'+r.habitId+':'+r.day:r.kind==='focus'&&r.status==='running'?'focus:running':r.kind==='task'&&r.occurrence?(r.occurrence.mode==='completion'?'series-chain:'+r.occurrence.seriesId+':'+(r.occurrence.previousId??'initial'):'series:'+r.occurrence.seriesId+':'+r.occurrence.day):null;
export function requestedBusinessKey(c:Command,get:Lookup):string|null{
 if(c.type==='field-value.create')return 'field-value:'+c.taskId+':'+c.fieldId;
 if(c.type==='habit.checkin')return 'checkin:'+c.habitId+':'+c.day;
 if(c.type==='focus.start')return 'focus:running';
 if(c.type==='series.materialize'){const s=get(c.seriesId);return s?.kind==='series'&&s.frequency==='completion'?'series-chain:'+c.seriesId+':initial':'series:'+c.seriesId+':'+c.day}
 if(c.type==='series.advance'&&c.nextId){const t=get(c.id);if(t?.kind==='task'&&t.occurrence)return 'series-chain:'+t.occurrence.seriesId+':'+t.id}
 return null;
}
export const walletContribution=(r:EntityRow)=>r.kind==='task'&&r.status==='completed'?r.points:r.kind==='redemption'&&r.refundedAt===null?-r.cost:0;
export function focusQueueTaskReady(member:FocusQueueMember,get:Lookup){
 const row=get(member.taskId);
 return row?.kind==='task'&&row.status==='pending'&&row.revision===member.revision&&(member.minutes===undefined||member.minutes<=row.durationMinutes)&&row.dependsOn.every(id=>{const dep=get(id);return dep?.kind==='task'&&dep.status==='completed'});
}
// An automatic transition is anchored to the actual deadline. A late
// resume cannot move the clock back to a phase that has already elapsed.
export function focusCycleDue(row:FocusRow,now?:number){
 if(row.status!=='running'||!row.cycle||!row.targetMinutes||row.clock?.pausedAt)return null;
 const due=Date.parse(row.startedAt)+(row.clock?.pausedMs??0)+row.targetMinutes*60000;
 if(!Number.isSafeInteger(due)||due<Date.parse(row.clock?.changedAt??row.startedAt))return null;
 if(now!==undefined&&(!Number.isFinite(now)||now<due||now>due+60000))return null;
 return due;
}
export function focusNextStage(row:FocusRow,get:Lookup){
 if(!row.cycle)return null;
 const next=nextFocusCycle(row.cycle);if(!next)return null;
 if(row.queuePlan){
  if(!focusQueueTaskReady(row.queuePlan.members[row.cycle.round-1],get)||!focusQueueTaskReady(row.queuePlan.members[next.round-1],get))return null;
  return {cycle:next,taskId:row.queuePlan.members[next.round-1].taskId};
 }
 const task=row.taskId?get(row.taskId):null;
 return row.taskId&&(task?.kind!=='task'||task.status!=='pending')?null:{cycle:next,taskId:row.taskId};
}
export function lifeDecision(c:Command,space:WorkspaceId,get:Lookup,at:string,device:DeviceId,business:BusinessLookup,balance:number):Decision|null{
 const row=get(c.id),base={id:c.id,workspaceId:space,revision:counter('1','revision')};
 const ok=(...rows:EntityRow[]):Decision=>({status:'accepted',rows});
 const reject=(reason:string):Decision=>({status:'rejected',reason});
 const conflict=(reason:string):Decision=>({status:'conflict',reason});
 const duplicate=()=>{const k=requestedBusinessKey(c,get);return k!==null&&business(k)!==undefined};
 const version=(r:EntityRow)=>nextCounter(r.revision,'revision');
 switch(c.type){
 case 'habit.create':
  return row?conflict('identity-reserved'):ok({...base,kind:'habit',name:c.name,mode:c.mode,target:c.target,unit:c.unit,archived:false});
 case 'habit.edit':
  if(row?.kind!=='habit')return reject('habit-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if(row.mode==='binary'&&c.target!==1)return reject('binary-target');
  if(row.targetVersions&&row.target!==c.target)return reject('habit-target-version-required');
  if(row.lifecycle&&row.archived!==c.archived)return reject('habit-lifecycle-required');
  return row.name===c.name&&row.target===c.target&&row.archived===c.archived?ok():ok({...row,name:c.name,target:c.target,archived:c.archived,revision:version(row)});
 case 'habit.target':{
  if(row?.kind!=='habit'||row.mode!=='quantity'||!habitCanRecord(row,c.day))return reject('habit-not-active-quantity');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const from=shiftDay(c.day,1),prior=row.targetVersions??[];
  if(!civilDay(from)||(prior.at(-1)?.from??'')>from)return reject('habit-target-date-conflict');
  if(habitTargetAt(row,from)===c.target)return ok();
  const next=[...prior.filter(r=>r.from!==from),{from,target:c.target}];
  if(next.length>366)return reject('habit-target-limit');
  return ok({...row,targetVersions:next,revision:version(row)});
 }
 case 'habit.reminder':{
  if(row?.kind!=='habit')return reject('habit-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if(c.time!==null&&habitStatus(row)!=='active')return reject('habit-not-active');
  if((row.reminderTime??null)===c.time)return ok();
  const {reminderTime:_,...rest}=row;
  return ok({...rest,...(c.time===null?{}:{reminderTime:c.time}),revision:version(row)});
 }
 case 'habit.rhythm':case 'habit.plan':{
  if(row?.kind!=='habit'||!habitCanRecord(row,c.day))return reject('habit-not-active');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const days=[...c.days].sort((a,b)=>a-b);
  if(c.type==='habit.rhythm'){
   const prior=row.rhythm??[],from=prior.length?nextHabitMonday(c.day):c.day;
   if(!civilDay(from)||prior.length&&c.day<prior[0].from||(prior.at(-1)?.from??'')>from)return reject('habit-schedule-date-conflict');
   const next=[...prior.filter(r=>r.from!==from),{from,days,goal:c.goal}];
   if(next.length>366)return reject('habit-schedule-limit');
   return canonical(prior)===canonical(next)?ok():ok({...row,rhythm:next,revision:version(row)});
  }
  const prior=row.planning??[];
  if((prior.at(-1)?.from??'')>c.day)return reject('habit-schedule-date-conflict');
  const next=[...prior.filter(r=>r.from!==c.day),{from:c.day,days,enabled:c.enabled}];
  if(next.length>366)return reject('habit-schedule-limit');
  return canonical(prior)===canonical(next)?ok():ok({...row,planning:next,revision:version(row)});
 }
 case 'habit.lifecycle':{
  if(row?.kind!=='habit')return reject('habit-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const previous=row.lifecycle?.changes??[],last=previous.at(-1);
  if(last&&c.day<last.from)return reject('habit-lifecycle-date-conflict');
  if(habitStatus(row)===c.status)return ok();
  const changes=[...previous.filter(r=>r.from!==c.day),{from:c.day,status:c.status}];
  if(changes.length>366)return reject('habit-lifecycle-limit');
  return ok({...row,archived:c.status==='archived',lifecycle:{initial:row.lifecycle?.initial??(row.archived?'archived':'active'),changes},revision:version(row)});
 }
 case 'habit.checkin':{
  if(row||duplicate())return conflict('checkin-exists');
  const habit=get(c.habitId);
  if(habit?.kind!=='habit'||!habitCanRecord(habit,c.day))return reject('habit-not-active');
  if(habit.targetVersions&&c.habitRevision===undefined)return reject('habit-revision-required');
  if(c.habitRevision!==undefined&&habit.revision!==c.habitRevision)return conflict('habit-revision-conflict');
  if(habit.mode==='binary'&&c.amount>1)return reject('binary-amount');
  return ok({...base,kind:'checkin',habitId:c.habitId,day:c.day,amount:c.amount,...(habit.mode==='quantity'?{journal:appendHabitEntry({amount:0},{revision:base.revision,kind:c.amount>0?'manual':'correction',delta:c.amount})}:{}),...(c.habitRevision!==undefined?{targetAtRecord:habitTargetAt(habit,c.day),targetRevision:habit.revision}:{})});
 }
 case 'habit.increment':case 'habit.correct':case 'habit.logAdjust':{
  if(row?.kind!=='checkin')return reject('checkin-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  const habit=get(row.habitId);if(habit?.kind!=='habit')return reject('habit-not-found');
  if(c.type==='habit.increment'&&(habit.mode!=='quantity'||!habitCanRecord(habit,row.day)))return reject('habit-not-active-quantity');
  let delta=c.type==='habit.increment'?c.delta:c.amount-row.amount;
  if(c.type==='habit.logAdjust'){
   const previous=row.journal&&habitManualEntries(row.journal).get(c.entryRevision);
   if(habit.mode!=='quantity'||!previous)return reject('habit-log-not-editable');
   delta=c.amount-previous;
  }
  const amount=row.amount+delta;
  if(amount<0)return reject('habit-quantity-underflow');
  if(amount>1000000000)return reject('habit-quantity-overflow');
  if(habit.mode==='binary'&&amount>1)return reject('binary-amount');
  if(!delta)return ok();
  if(habit.mode==='quantity'&&(row.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT)return reject('habit-journal-limit');
  return ok({...row,amount,revision:version(row),...(habit.mode==='quantity'?{journal:appendHabitEntry(row,{revision:version(row),kind:c.type==='habit.increment'?'manual':c.type==='habit.logAdjust'?'adjust':'correction',delta,...(c.type==='habit.logAdjust'?{source:c.entryRevision}:{})})}:{})});
 }
 case 'focus.start':{
  if(row)return conflict('identity-reserved');
  if(duplicate())return conflict('timer-already-running');
  if(c.taskId){const t=get(c.taskId);if(t?.kind!=='task'||t.status==='deleted'||c.cycle&&t.status!=='pending')return reject('task-not-active')}
  if(c.taskRevision&&c.taskId&&!focusQueueTaskReady({taskId:c.taskId,revision:c.taskRevision},get)||c.queuePlan&&!c.queuePlan.members.every(m=>focusQueueTaskReady(m,get)))return conflict('focus-queue-task-conflict');
  if(c.queuePlan?.split){
   const totals=new Map<EntityId,number>();
   for(const m of c.queuePlan.members)totals.set(m.taskId,(totals.get(m.taskId)??0)+m.minutes!);
   for(const [id,minutes] of totals){const task=get(id);if(task?.kind!=='task'||minutes>task.durationMinutes)return reject('focus-queue-budget-exceeded')}
  }
  if(c.habitBinding){
   const h=get(c.habitBinding.habitId);
   if(h?.kind!=='habit'||h.mode!=='quantity'||h.unit!=='分钟'||!habitCanRecord(h,c.habitBinding.day))return reject('habit-not-active-minutes');
   if(h.revision!==c.habitRevision)return conflict('habit-revision-conflict');
  }
  return ok({...base,kind:'focus',taskId:c.taskId,ownerDeviceId:device,startedAt:c.startedAt,endedAt:null,status:'running',...(c.targetMinutes!==undefined?{targetMinutes:c.targetMinutes}:{}),...(c.cycle?{cycle:{...c.cycle,phase:'focus' as const,round:1}}:{}),...(c.queuePlan?{queuePlan:c.queuePlan}:{}),...(c.habitBinding?{habitBinding:c.habitBinding}:{})});
 }
 case 'focus.advance':{
  if(row?.kind!=='focus'||!row.cycle||!row.targetMinutes)return reject('focus-cycle-required');
  if(row.revision!==c.baseRevision||row.status!=='running')return conflict('timer-conflict');
  if(row.ownerDeviceId!==device)return conflict('timer-owner-conflict');
  if(row.clock?.pausedAt)return conflict('timer-phase-conflict');
  const boundary=focusCycleDue(row,Date.parse(c.at));
  if(boundary===null)return reject('focus-transition-window');
  const stamp=new Date(boundary).toISOString();if(stamp.length!==24)return reject('invalid-focus-duration');
  const next=focusNextStage(row,get);
  if(!!next!==!!c.nextId)return conflict('focus-cycle-next-conflict');
  if(c.nextId&&get(c.nextId))return conflict('identity-reserved');
  const finished:FocusRow={...row,status:'finished',endedAt:stamp,...(row.clock?{clock:{...row.clock,pausedAt:null,changedAt:stamp}}:{}),revision:version(row)};
  if(c.nextId&&row.habitBinding&&!validFocusHabitBinding(row.habitBinding,c.at))return reject('focus-habit-date-limit');
  const required=!!row.habitBinding&&row.cycle.phase==='focus';
  if(required!==!!c.credit)return reject('focus-cycle-credit-required');
  let credited:EntityRow|undefined;
  if(c.credit){
   const x=c.credit;
   if(row.habitBinding?.habitId!==x.habitId||row.habitBinding.day!==x.day)return reject('focus-habit-binding-mismatch');
   const h=get(x.habitId),existing=get(x.checkinId),record=business('checkin:'+x.habitId+':'+x.day),minutes=row.targetMinutes;
   if(h?.kind!=='habit'||h.mode!=='quantity'||h.unit!=='分钟'||!habitCanRecord(h,x.day))return reject('habit-not-active-minutes');
   if(h.revision!==x.habitRevision)return conflict('habit-revision-conflict');
   if(x.checkinRevision===null?(existing!==undefined||record!==undefined):existing?.kind!=='checkin'||existing.id!==record?.id||existing.revision!==x.checkinRevision)return conflict('habit-checkin-conflict');
   if(existing?.kind==='checkin'&&existing.amount>1000000000-minutes)return reject('habit-quantity-overflow');
   if(existing?.kind==='checkin'&&(existing.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT)return reject('habit-journal-limit');
   const journal=appendHabitEntry(existing?.kind==='checkin'?existing:{amount:0},{revision:existing?.kind==='checkin'?version(existing):base.revision,kind:'focus',delta:minutes,source:row.id});
   credited=existing?.kind==='checkin'?{...existing,amount:existing.amount+minutes,revision:version(existing),journal}:{...base,id:x.checkinId,kind:'checkin',journal,habitId:x.habitId,day:x.day,amount:minutes,targetAtRecord:habitTargetAt(h,x.day),targetRevision:h.revision};
   finished.habitCredit={habitId:x.habitId,checkinId:x.checkinId,day:x.day,minutes};
  }
  const successor:FocusRow|undefined=next&&c.nextId?{...base,id:c.nextId,kind:'focus',taskId:next.taskId,ownerDeviceId:device,startedAt:c.at,endedAt:null,status:'running',targetMinutes:focusStageTarget(next.cycle,row.queuePlan),cycle:next.cycle,...(row.queuePlan?{queuePlan:row.queuePlan}:{}),...(row.habitBinding?{habitBinding:row.habitBinding}:{})}:undefined;
  return ok(finished,...(credited?[credited]:[]),...(successor?[successor]:[]));
 }
 case 'focus.pause':case 'focus.resume':case 'focus.finish':case 'focus.finishHabit':case 'focus.cancel':case 'focus.takeover':{
  if(row?.kind!=='focus')return reject('focus-not-found');
  if(row.revision!==c.baseRevision||row.status!=='running')return conflict('timer-conflict');
  if(c.type==='focus.takeover')return row.ownerDeviceId===device?ok():ok({...row,ownerDeviceId:device,revision:version(row)});
  if(row.ownerDeviceId!==device)return conflict('timer-owner-conflict');
  const stamp='at' in c?c.at:c.endedAt;
  if(stamp<(row.clock?.changedAt??row.startedAt))return reject('invalid-focus-duration');
  const paused=row.clock?.pausedAt??null,pausedMs=row.clock?.pausedMs??0;
  if(c.type==='focus.pause'||c.type==='focus.resume'){
   if(c.type==='focus.pause'?paused!==null:paused===null)return conflict('timer-phase-conflict');
   return ok({...row,clock:{pausedAt:c.type==='focus.pause'?stamp:null,pausedMs:pausedMs+(paused?Date.parse(stamp)-Date.parse(paused):0),changedAt:stamp},revision:version(row)});
  }
  const clock=row.clock?{pausedAt:null,pausedMs:pausedMs+(paused?Date.parse(stamp)-Date.parse(paused):0),changedAt:stamp}:undefined;
  const result:FocusRow={...row,...(clock?{clock}:{}),status:c.type==='focus.finish'||c.type==='focus.finishHabit'?'finished':'cancelled',endedAt:stamp,revision:version(row)};
  const ms=focusActiveMs(result);if((c.type==='focus.finish'||c.type==='focus.finishHabit')&&(ms<60000||ms>86400000))return reject('invalid-focus-duration');
  if(c.type==='focus.finishHabit'){
   if(row.habitBinding&&(row.habitBinding.habitId!==c.habitId||row.habitBinding.day!==c.day))return reject('focus-habit-binding-mismatch');
   const h=get(c.habitId),existing=get(c.checkinId),record=business('checkin:'+c.habitId+':'+c.day),minutes=Math.floor(ms/60000);
   if(row.cycle||c.day<shiftDay(row.startedAt.slice(0,10),-1)||c.day>shiftDay(row.startedAt.slice(0,10),1))return reject('invalid-focus-habit-day');
   if(h?.kind!=='habit'||h.mode!=='quantity'||h.unit!=='分钟'||!habitCanRecord(h,c.day))return reject('habit-not-active-minutes');
   if(h.revision!==c.habitRevision)return conflict('habit-revision-conflict');
   if(c.checkinRevision===null?(existing!==undefined||record!==undefined):existing?.kind!=='checkin'||existing.id!==record?.id||existing.revision!==c.checkinRevision)return conflict('habit-checkin-conflict');
   if(existing?.kind==='checkin'&&existing.amount>1000000000-minutes)return reject('habit-quantity-overflow');
   if(existing?.kind==='checkin'&&(existing.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT)return reject('habit-journal-limit');
   const journal=appendHabitEntry(existing?.kind==='checkin'?existing:{amount:0},{revision:existing?.kind==='checkin'?version(existing):base.revision,kind:'focus',delta:minutes,source:row.id});
   const credited=existing?.kind==='checkin'?{...existing,amount:existing.amount+minutes,revision:version(existing),journal}:{...base,id:c.checkinId,kind:'checkin' as const,journal,habitId:c.habitId,day:c.day,amount:minutes,targetAtRecord:habitTargetAt(h,c.day),targetRevision:h.revision};
   return ok({...result,habitCredit:{habitId:c.habitId,checkinId:c.checkinId,day:c.day,minutes}},credited);
  }
  return ok(result);
 }
 case 'series.create':case 'series.edit':{
  const {listId,frequency,interval,startsOn,endsOn,title,notes,priority}=c;
  if(get(listId)?.kind!=='list')return reject('list-not-found');
  const fields={listId,frequency,interval,startsOn,endsOn,title,notes,priority,...(c.options?{options:structuredClone(c.options)}:{})};
  if(c.type==='series.create')return row?conflict('identity-reserved'):ok({...base,kind:'series',...fields,...periodFields(c.periodDays),archived:false});
  if(row?.kind!=='series')return reject('series-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  if((row.frequency==='completion')!==(c.frequency==='completion'))return reject('series-mode-immutable');
  const {options:_priorOptions,periodDays:priorPeriod,...previous}=row;
  const next:SeriesRow={...previous,...fields,...periodFields(c.periodDays,priorPeriod),archived:c.archived};
  return canonical(row)===canonical(next)?ok():ok({...next,revision:version(row)});
 }
 case 'series.materialize':{
  if(row||duplicate())return conflict('occurrence-exists');
  const series=get(c.seriesId);
  if(series?.kind!=='series'||series.archived)return reject('series-not-active');
  if(series.revision!==c.seriesRevision)return conflict('series-revision-conflict');
  if(!occursOn(series,c.day))return reject('invalid-occurrence-date');
  if(get(series.listId)?.kind!=='list')return reject('list-not-found');
  const period=inheritedPeriod(series.periodDays,c.day);if(period===undefined)return reject('period-out-of-range');
  const task:TaskRow={...base,kind:'task',...(period?{taskPeriod:period}:{}),...emptyOrganization(series.listId),...emptyTiming,start:{kind:'date',date:c.day},title:series.title,notes:series.notes,priority:series.priority,points:0,occurrence:{seriesId:series.id,day:c.day,ruleRevision:series.revision,mode:series.frequency==='completion'?'completion':'fixed',previousId:null,completedOn:null},status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null};
  return ok(task);
 }
 case 'series.advance':{
  if(row?.kind!=='task'||row.occurrence?.mode!=='completion')return reject('completion-occurrence-required');
  if(row.revision!==c.baseRevision||row.status!=='pending')return conflict('revision-conflict');
  const series=get(row.occurrence.seriesId);
  if(series?.kind!=='series'||series.frequency!=='completion')return reject('series-not-found');
  if(series.revision!==c.seriesRevision)return conflict('series-revision-conflict');
  if(row.dependsOn.some(id=>{const d=get(id);return d?.kind!=='task'||d.status!=='completed'}))return reject('dependency-blocked');
  const day=series.archived?null:nextCompletionDay(series,c.completedOn);
  if((day===null)!==(c.nextId===null))return reject('successor-required');
  if(c.nextId&&(get(c.nextId)||duplicate()))return conflict('occurrence-exists');
  const completedAt=at<row.updatedAt?row.updatedAt:at;
  const finished:TaskRow={...row,revision:version(row),updatedAt:completedAt,status:'completed',completedAt,occurrence:{...row.occurrence,completedOn:c.completedOn}};
  if(!c.nextId||!day)return ok(finished);
  if(get(series.listId)?.kind!=='list')return reject('list-not-found');
  const period=inheritedPeriod(series.periodDays,day);if(period===undefined)return reject('period-out-of-range');
  const successor:TaskRow={...(period?{taskPeriod:period}:{}),id:c.nextId,workspaceId:space,revision:counter('1','revision'),kind:'task',...emptyOrganization(series.listId),...emptyTiming,start:{kind:'date',date:day},title:series.title,notes:series.notes,priority:series.priority,points:0,...(row.manualProgress!==undefined?{manualProgress:0}:{}),occurrence:{seriesId:series.id,day,ruleRevision:series.revision,mode:'completion',previousId:row.id,completedOn:null},status:'pending',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null};
  return ok(finished,successor);
 }
 case 'task.points':
  if(row?.kind!=='task')return reject('task-not-found');
  if(row.revision!==c.baseRevision||row.status==='deleted')return conflict('revision-conflict');
  return row.points===c.points?ok():ok({...row,points:c.points,revision:version(row),updatedAt:at<row.updatedAt?row.updatedAt:at});
 case 'reward.create':
  return row?conflict('identity-reserved'):ok({...base,kind:'reward',name:c.name,cost:c.cost,archived:false});
 case 'reward.edit':
  if(row?.kind!=='reward')return reject('reward-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  return row.name===c.name&&row.cost===c.cost&&row.archived===c.archived?ok():ok({...row,name:c.name,cost:c.cost,archived:c.archived,revision:version(row)});
 case 'reward.redeem':{
  if(row)return conflict('identity-reserved');
  const reward=get(c.rewardId);
  if(reward?.kind!=='reward'||reward.archived)return reject('reward-not-active');
  if(reward.revision!==c.rewardRevision)return conflict('reward-revision-conflict');
  if(balance<reward.cost)return reject('insufficient-points');
  return ok({...base,kind:'redemption',rewardId:reward.id,name:reward.name,cost:reward.cost,createdAt:at,refundedAt:null});
 }
 case 'reward.refund':
  if(row?.kind!=='redemption')return reject('redemption-not-found');
  if(row.revision!==c.baseRevision)return conflict('revision-conflict');
  return row.refundedAt!==null?ok():ok({...row,refundedAt:at<row.createdAt?row.createdAt:at,revision:version(row)});
 default:return null;
 }
}
