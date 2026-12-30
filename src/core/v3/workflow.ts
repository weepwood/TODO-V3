import {canonical,counter,exact,isRecord,nextCounter,uuid,validText,validPriority,validateCommand,validateOperation,transactionCommand,TRANSACTION_LIMIT,instant} from './contracts.ts';
import type {Cursor,EntityId,ListRow,Operation,PendingStage,Priority,TaskRow,TaskTiming,Revision,TransactionMember,TaskPatch} from './contracts.ts';
import {nullableTemporal} from './temporal.ts';
import type {TemporalValue} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector,shiftDay} from './planning.ts';
import {uniqueWallInstant} from '../wall-time.ts';
import type {WorkflowRule,RuleCondition,RuleState,RuleDiagnostic} from '../workflow.types.ts';
import {validRule} from '../workflow-rules.ts';
export const workflowConditions=['due-today','due-overdue','due-next7','overdue','unscheduled','today','any','high','unblocked','doing','todo'] as const;
export const workflowActions=['today','tomorrow','high','low','clear-date','doing','todo','closeout'] as const;
export const workflowTriggers=['daily','time','manual'] as const;
export const WORKFLOW_RUN_LIMIT=30;
export const WORKFLOW_FACT_LIMIT=100000;
type Label={id:EntityId;name:string};
type TaskFact=Pick<TaskRow,'id'|'title'|'listId'|'tagIds'|'dependsOn'|'revision'|'priority'|'start'|'deadline'|'durationMinutes'|'status'|'occurrence'>&{planLocked:boolean;stage:PendingStage;customStage:boolean};
type StageChange={kind:'stage';id:EntityId;title:string;baseRevision:Revision;listRevision:Revision;before:PendingStage;after:PendingStage};
type PriorityChange={kind:'priority';id:EntityId;title:string;baseRevision:Revision;before:Priority;after:Priority};
type ScheduleChange={kind:'schedule';id:EntityId;title:string;baseRevision:Revision;before:TaskTiming;after:TaskTiming};
type CombinedChange={kind:'combined';id:EntityId;title:string;baseRevision:Revision;before:TaskTiming&{priority:Priority};after:TaskTiming&{priority:Priority}};
export type WorkflowChange=PriorityChange|ScheduleChange|CombinedChange|StageChange;
type WorkflowFields={date?:string;priority?:Priority;stage?:PendingStage};
export type WorkflowPreviewRow={id:EntityId;title:string;date:string;priority:Priority;listId:EntityId;patch:WorkflowFields;rules:string[]};
export type WorkflowPreview={viewVersion:Cursor;day:string;timeZone:string;rows:WorkflowPreviewRow[];changes:WorkflowChange[];matched:number;issues:RuleDiagnostic[];blocked:string|null};
export type WorkflowJournal={sequence:Cursor;operation:Operation;at:string;changes:WorkflowChange[];undo:{sequence:Cursor;operation:Operation;at:string}|null};
export type WorkflowOutcome='pending'|'confirmed'|'conflict';
export type WorkflowLog={id:string;at:string;trigger:'manual';state:WorkflowOutcome;undoState:WorkflowOutcome|null;undone:boolean;canUndo:boolean;changes:{id:string;title:string;before:WorkflowFields;after:WorkflowFields}[]};
export type WorkflowWorkspace={viewVersion:Cursor;state:RuleState;lists:Label[];tags:Label[];logs:WorkflowLog[]};
const has=(values:readonly string[],v:unknown)=>typeof v==='string'&&values.includes(v);
export const emptyWorkflow=():RuleState=>({rules:[],auto:false,lastRun:'',snapshot:'none',snapshotAt:'21:00'});
// Original account rules are local-only. No event/schedule trigger or
// periodic automatic snapshot is claimed for a cloud-bound workspace.
export function validateWorkflowRules(value:unknown):asserts value is WorkflowRule[]{
 if(!Array.isArray(value)||value.length>20)throw Error('invalid workflow rules');
 const ids=new Set<string>();
 for(const r of value){
  if(!validRule(r)||!validText(r.name,80,true)||Object.keys(r).some(k=>!['id','name','list','condition','action','enabled','extra','match','tag','trigger','at'].includes(k))||!has(workflowConditions,r.condition)||r.extra!==undefined&&!has(workflowConditions,r.extra)||!has(workflowActions,r.action)||!has(workflowTriggers,r.trigger??'daily'))throw Error('unsupported V3 workflow rule');
  uuid(r.id,'entity');if(ids.has(r.id))throw Error('duplicate workflow rule');ids.add(r.id);
  if(r.list!=='all')uuid(r.list,'entity');if(r.tag)uuid(r.tag,'entity');
  if(r.at!==undefined&&(typeof r.at!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)))throw Error('invalid workflow time');
 }
}
export function validateWorkflowState(value:unknown):asserts value is RuleState{
 if(!exact(value,['rules','auto','lastRun','snapshot','snapshotAt'])||value.auto!==false||value.lastRun!==''||value.snapshot!=='none'||value.snapshotAt!=='21:00')throw Error('invalid V3 workflow settings');
 validateWorkflowRules(value.rules);
}
const label=(v:TemporalValue|null)=>v===null?'':v.kind==='date'?v.date:v.kind==='floating'?v.dateTime:v.kind==='zoned'?v.dateTime+' '+v.timeZone:v.timestamp;
const timing=(r:TaskRow|TaskFact):TaskTiming=>({start:r.start,deadline:r.deadline,durationMinutes:r.durationMinutes});
const ordinary=(r:TaskRow|TaskFact)=>r.status==='pending'&&r.occurrence===null;
export function workflowAccumulator(rules:WorkflowRule[],today:string,timeZone:string){
 validateWorkflowRules(rules);
 if(!civilDay(today)||typeof timeZone!=='string'||timeZone.length>100)throw Error('invalid workflow date');
 const day=dayProjector(timeZone),tomorrow=shiftDay(today,1),last=shiftDay(today,6);
 if(!civilDay(tomorrow)||!civilDay(last))throw Error('workflow date outside supported range');
 const tasks=new Map<EntityId,TaskFact>(),lists=new Map<EntityId,{revision:Revision;customDefault:boolean}>(),tags=new Set<EntityId>();let facts=0,estimated=0;
 const take=(bytes:number)=>{facts++;estimated+=bytes;if(facts>WORKFLOW_FACT_LIMIT||estimated>32*1024*1024)throw Error('自动化查询超出本机安全预算，未执行任何任务')};
 const active=rules.filter(r=>r.enabled);
 function condition(c:RuleCondition,r:TaskFact):boolean{
  const start=day(r.start),due=day(r.deadline);
  switch(c){
   case 'doing':case 'todo':return r.stage===c;
   case 'any':return true;case 'today':return start===today;case 'overdue':return start!==null&&start<today;
   case 'unscheduled':return r.start===null;case 'high':return r.priority===3;
   case 'due-today':return due===today;case 'due-overdue':return due!==null&&due<today;case 'due-next7':return due!==null&&due>=today&&due<=last;
   case 'unblocked':return r.dependsOn.length>0&&r.dependsOn.every(id=>tasks.get(id)?.status==='completed');
   default:return false;
  }
 }
 return {
  task(row:TaskRow){take(196+row.title.length*4+(row.tagIds.length+row.dependsOn.length)*40);const {id,title,listId,tagIds,dependsOn,revision,priority,start,deadline,durationMinutes,status,occurrence}=row;tasks.set(id,{id,title,listId,tagIds,dependsOn,revision,priority,start,deadline,durationMinutes,status,occurrence,planLocked:!!row.plan?.locked,stage:row.stage??'todo',customStage:!!row.customStage})},
  list(row:ListRow){take(72);lists.set(row.id,{revision:row.revision,customDefault:!!row.statusConfig?.defaultId})},
  tag(id:EntityId){take(40);tags.add(id)},
  result(viewVersion:Cursor):WorkflowPreview{
   const rows:WorkflowPreviewRow[]=[],changes:WorkflowChange[]=[],issues:RuleDiagnostic[]=[];
   let matched=0,blocked:string|null=null;
   const issue=(r:WorkflowRule,t:TaskFact|undefined,reason:string)=>{if(issues.length<100)issues.push({id:r.id,taskId:t?.id??r.id,title:t?.title??r.name,reason})};
   for(const r of active)if(r.list!=='all'&&!lists.has(r.list as EntityId)||r.tag&&!tags.has(r.tag as EntityId)){issue(r,undefined,'目标清单或标签不存在');blocked='规则引用失效，请修正规则'}
   for(const t of tasks.values()){
    if(!ordinary(t))continue;
    let priority:Priority|undefined,start:TemporalValue|null|undefined;
    let stage:{value:PendingStage;owner:WorkflowRule;listRevision:Revision}|undefined;
    const list=lists.get(t.listId);
    let priorityOwner='',startOwner='';const used:string[]=[];
    for(const r of active){
     if(r.list!=='all'&&r.list!==t.listId||r.tag&&!t.tagIds.includes(r.tag as EntityId))continue;
     const a=condition(r.condition,t),b=r.extra?condition(r.extra,t):false;
     if(!(r.extra?(r.match==='any'?a||b:a&&b):a))continue;
     if(r.action==='doing'||r.action==='todo'){
      if(t.customStage){issue(r,t,'自定义状态由用户管理，跳过状态动作');continue}
      if(!list){blocked='任务清单不存在，请刷新后重试';issue(r,t,blocked);continue}
      // A custom default replaces the built-in todo option. Neither direction
      // is safe unless both the command and its inverse can use built-in IDs.
      if(list.customDefault){issue(r,t,'清单使用自定义默认状态，跳过状态动作');continue}
      if(stage){if(stage.value!==r.action)issue(r,t,'与优先规则 '+stage.owner.name+' 冲突');continue}
      stage={value:r.action,owner:r,listRevision:list.revision};if(t.stage!==r.action)used.push(r.name);continue;
     }
     if(r.action==='high'||r.action==='low'){
      const next=r.action==='high'?3:1;
      if(priority!==undefined){if(priority!==next)issue(r,t,'与优先规则 '+priorityOwner+' 冲突');continue}
      priority=next;priorityOwner=r.name;if(t.priority!==next)used.push(r.name);continue;
     }
     if(t.planLocked){issue(r,t,'计划已锁定，跳过改期');continue}
     if(r.action==='closeout'&&(t.start===null||(day(t.start)??'9999-12-31')>today))continue;
     // Do not silently clear or reinterpret exact instants / named zones.
     // Preserve floating clock labels, but require unique local wall time.
     const target=r.action==='today'?today:tomorrow;
     let next:TemporalValue|null=null;
     if(t.start?.kind==='instant'||t.start?.kind==='zoned'){
      issue(r,t,'绝对时间或指定时区需专用编辑，不自动改变');blocked='存在不能安全自动改期的任务';continue;
     }
     if(r.action!=='clear-date'){
      if(t.start?.kind==='floating'){
       const time=t.start.dateTime.slice(11);
       if(timeZone!==Intl.DateTimeFormat().resolvedOptions().timeZone||uniqueWallInstant(target,time)===null){issue(r,t,'本地时间不能唯一解析');blocked='存在不能安全自动改期的任务';continue}
       next={kind:'floating',dateTime:target+'T'+time};
      }else next={kind:'date',date:target};
     }
     if(start!==undefined){if(canonical(start)!==canonical(next))issue(r,t,'与优先规则 '+startOwner+' 冲突');continue}
     start=next;startOwner=r.name;if(canonical(t.start)!==canonical(next))used.push(r.name);
    }
    const priorityChanged=priority!==undefined&&priority!==t.priority,dateChanged=start!==undefined&&canonical(start)!==canonical(t.start);
    const stageChange=stage&&stage.value!==t.stage?stage:undefined;
    if(!priorityChanged&&!dateChanged&&!stageChange)continue;
    // task.patch excludes stage, and a transaction cannot target a task twice.
    if(stageChange&&(priorityChanged||dateChanged)){
     blocked='同一任务的状态与优先级或日期变更请分开执行，本次不会部分执行';
     issue(stageChange.owner,t,blocked);
    }
    matched++;
    if(rows.length<TRANSACTION_LIMIT){
     const patch:WorkflowPreviewRow['patch']={};
     if(priorityChanged)patch.priority=priority!;
     if(dateChanged)patch.date=label(start!);
     if(stageChange)patch.stage=stageChange.value;
     rows.push({id:t.id,title:t.title,date:label(t.start),priority:t.priority,listId:t.listId,patch,rules:used});
     if(stageChange){
      if(!priorityChanged&&!dateChanged)changes.push({kind:'stage',id:t.id,title:t.title,baseRevision:t.revision,listRevision:stageChange.listRevision,before:t.stage,after:stageChange.value});
      continue;
     }
     if(priorityChanged&&dateChanged)changes.push({kind:'combined',id:t.id,title:t.title,baseRevision:t.revision,before:{...timing(t),priority:t.priority},after:{...timing(t),start:start!,priority:priority!}});
     if(priorityChanged&&!dateChanged)changes.push({kind:'priority',id:t.id,title:t.title,baseRevision:t.revision,before:t.priority,after:priority!});
     if(dateChanged&&!priorityChanged)changes.push({kind:'schedule',id:t.id,title:t.title,baseRevision:t.revision,before:timing(t),after:{...timing(t),start:start!}});
    }
   }
   if(matched>TRANSACTION_LIMIT)blocked='匹配超过 '+TRANSACTION_LIMIT+' 项，请缩小规则范围；不会分批部分执行';
   return {viewVersion,day:today,timeZone,rows,changes,matched,issues,blocked};
  }
 };
}
function validTiming(v:unknown):asserts v is TaskTiming{
 if(!exact(v,['start','deadline','durationMinutes'])||typeof v.durationMinutes!=='number'||!Number.isInteger(v.durationMinutes)||v.durationMinutes<1||v.durationMinutes>10080)throw Error('invalid workflow timing');
 nullableTemporal(v.start);nullableTemporal(v.deadline);
}
export function validateWorkflowChange(v:unknown):asserts v is WorkflowChange{
 const fields=['kind','id','title','baseRevision','before','after'];
 if(!isRecord(v)||!exact(v,v.kind==='stage'?[...fields,'listRevision']:fields)||!validText(v.title,1000,true))throw Error('invalid workflow change');
 uuid(v.id,'entity');counter(v.baseRevision,'revision');
 if(v.kind==='stage'){
  counter(v.listRevision,'revision');
  if(!has(['todo','doing'],v.before)||!has(['todo','doing'],v.after)||v.before===v.after)throw Error('invalid workflow stage change');
 }
 else if(v.kind==='priority'){if(!validPriority(v.before)||!validPriority(v.after)||v.before===v.after)throw Error('invalid priority change')}
 else if(v.kind==='schedule'||v.kind==='combined'){
  let before:unknown=v.before,after:unknown=v.after;
  if(v.kind==='combined'){
   if(!exact(before,['start','deadline','durationMinutes','priority'])||!exact(after,['start','deadline','durationMinutes','priority'])||!validPriority(before.priority)||!validPriority(after.priority)||before.priority===after.priority)throw Error('invalid combined workflow change');
   before={start:before.start,deadline:before.deadline,durationMinutes:before.durationMinutes};after={start:after.start,deadline:after.deadline,durationMinutes:after.durationMinutes};
  }
  validTiming(before);validTiming(after);
  if(canonical(before.start)===canonical(after.start)||canonical(before.deadline)!==canonical(after.deadline)||before.durationMinutes!==after.durationMinutes||[before.start?.kind,after.start?.kind].some(k=>k==='instant'||k==='zoned'))throw Error('invalid schedule change');
 }
 else throw Error('invalid workflow change');
}
export function workflowCommand(changes:WorkflowChange[],undo=false,legacy=false){
 if(!Array.isArray(changes)||changes.length<1||changes.length>TRANSACTION_LIMIT)throw Error('invalid workflow changes');
 const ids=new Set<string>();
 const commands=changes.map(c=>{
  validateWorkflowChange(c);if(ids.has(c.id))throw Error('duplicate workflow target');ids.add(c.id);
  const baseRevision=undo?nextCounter(c.baseRevision,'revision'):c.baseRevision;
  let cmd:TransactionMember;
  if(c.kind==='stage'){
   cmd={type:'task.stage',id:c.id,baseRevision,listRevision:c.listRevision,value:undo?c.before:c.after};
  }else if(legacy){
   if(c.kind==='combined')throw Error('combined changes require task.patch');
   cmd=c.kind==='priority'?{type:'task.edit',id:c.id,baseRevision,patch:{priority:undo?c.before:c.after}}:{type:'task.schedule',id:c.id,baseRevision,...(undo?c.before:c.after)};
  }else{
   const patch:TaskPatch=c.kind==='priority'?{priority:undo?c.before:c.after}:c.kind==='schedule'?{start:(undo?c.before:c.after).start}:{start:(undo?c.before:c.after).start,priority:(undo?c.before:c.after).priority};
   cmd={type:'task.patch',id:c.id,baseRevision,patch};
  }
  validateCommand(cmd);return cmd;
 });
 return commands.length===1?commands[0]:transactionCommand(commands);
}
export function validateWorkflowJournal(v:unknown,key?:string):asserts v is WorkflowJournal{
 if(!exact(v,['sequence','operation','at','changes','undo'])||!instant(v.at)||!Array.isArray(v.changes))throw Error('invalid workflow journal');
 const sequence=counter(v.sequence,'cursor');validateOperation(v.operation);
 if(key!==undefined&&key!=='workflow-run:'+sequence.padStart(19,'0'))throw Error('workflow journal sequence mismatch');
 const changes=v.changes;
 const matches=(command:Operation['command'],undo=false)=>canonical(command)===canonical(workflowCommand(changes,undo))||!changes.some(c=>c.kind==='combined'||c.kind==='stage')&&canonical(command)===canonical(workflowCommand(changes,undo,true));
 if(v.operation.predecessor!==null||!matches(v.operation.command))throw Error('workflow journal command mismatch');
 if(v.undo!==null){
  if(!exact(v.undo,['sequence','operation','at'])||!instant(v.undo.at)||counter(v.undo.sequence,'cursor')===v.sequence)throw Error('invalid workflow undo');
  validateOperation(v.undo.operation);
  if(BigInt(v.undo.sequence as string)<=BigInt(v.sequence as string)||v.undo.operation.predecessor!==null||!matches(v.undo.operation.command,true))throw Error('workflow undo command mismatch');
 }
}
export function workflowCanUndo(c:WorkflowChange,row:TaskRow){
 if(!ordinary(row)||row.id!==c.id||row.revision!==nextCounter(c.baseRevision,'revision'))return false;
 if(c.kind==='stage')return !row.customStage&&(row.stage??'todo')===c.after;
 return c.kind==='priority'?row.priority===c.after:c.kind==='schedule'?canonical(timing(row))===canonical(c.after):canonical({...timing(row),priority:row.priority})===canonical(c.after);
}
export function workflowLogChanges(changes:WorkflowChange[]):WorkflowLog['changes']{
 const fields=(c:WorkflowChange,side:'before'|'after'):WorkflowFields=>{
  if(c.kind==='stage')return {stage:c[side]};
  if(c.kind==='priority')return {priority:c[side]};
  if(c.kind==='schedule')return {date:label(c[side].start)};
  return {date:label(c[side].start),priority:c[side].priority};
 };
 return changes.map(c=>({id:c.id,title:c.title,before:fields(c,'before'),after:fields(c,'after')}));
}
