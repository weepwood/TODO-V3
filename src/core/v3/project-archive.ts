import {canonical,counter,exact,instant,uuid,validText,validateTaskPlan,validExecutionPeriod,focusActiveMs} from './contracts.ts';
import type {Cursor,EntityId,TaskRow,FocusRow,ExecutionPeriod} from './contracts.ts';
import {baselineTask} from './plan-baseline.ts';
import type {BaselineTask} from './plan-baseline.ts';
import {nullableTemporal} from './temporal.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector} from './planning.ts';
import {jsonBytes} from './sync-budget.ts';
export const PROJECT_ARCHIVE_LIMIT=50,PROJECT_ARCHIVE_BYTES=512*1024,PROJECT_ARCHIVE_TASKS=500;
export type ProjectMark={taskId:EntityId;date:string};
export type ProjectArchiveTask=BaselineTask&{listId:EntityId;status:'pending'|'completed';completedAt:string|null;period:ExecutionPeriod|null;dependsOn:EntityId[];parentId:EntityId|null;sectionId:EntityId|null};
type Header={format:1;id:EntityId;listId:EntityId;name:string;zone:string;capturedAt:string;cursor:Cursor;viewVersion:Cursor};
export type ProjectBaseline=Header&{kind:'baseline';tasks:ProjectArchiveTask[];marks:ProjectMark[]};
export type ProjectReview=Header&{kind:'review';baseline:ProjectBaseline|null;tasks:ProjectArchiveTask[];marks:ProjectMark[];notes:string;focus:{id:EntityId;all:number|null;afterBaseline:number|null}[]};
export type ProjectArchive=ProjectBaseline|ProjectReview;
export function validateProjectMarks(v:unknown):asserts v is ProjectMark[]{
 if(!Array.isArray(v)||v.length>100)throw Error('里程碑记录无效');
 const seen=new Set<string>();for(const m of v){if(!exact(m,['taskId','date'])||!civilDay(m.date))throw Error('里程碑记录无效');const id=uuid(m.taskId,'entity');if(seen.has(id))throw Error('里程碑重复');seen.add(id)}
}
const fact=(t:TaskRow):ProjectArchiveTask=>({...baselineTask(t),listId:t.listId,status:t.status==='completed'?'completed':'pending',completedAt:t.completedAt,period:structuredClone(t.taskPeriod??null),dependsOn:[...t.dependsOn],parentId:t.parentId,sectionId:t.sectionId});
function validateFacts(v:unknown):asserts v is ProjectArchiveTask[]{
 if(!Array.isArray(v)||v.length>PROJECT_ARCHIVE_TASKS)throw Error('项目任务超出归档容量');
 let last='';for(const r of v){
  if(!exact(r,['id','revision','title','start','deadline','durationMinutes','plan','listId','status','completedAt','period','dependsOn','parentId','sectionId'])||!validText(r.title,1000,true)||!Number.isInteger(r.durationMinutes)||Number(r.durationMinutes)<1||Number(r.durationMinutes)>10080||r.status!=='pending'&&r.status!=='completed'||r.status==='pending'&&r.completedAt!==null||r.status==='completed'&&!instant(r.completedAt)||r.period!==null&&!validExecutionPeriod(r.period)||!Array.isArray(r.dependsOn)||r.dependsOn.length>100||new Set(r.dependsOn).size!==r.dependsOn.length)throw Error('项目任务快照无效');
  const id=uuid(r.id,'entity');if(id<=last)throw Error('项目任务快照顺序无效');last=id;uuid(r.listId,'entity');counter(r.revision,'revision');nullableTemporal(r.start);nullableTemporal(r.deadline);if(r.plan!==null)validateTaskPlan(r.plan);
  for(const d of r.dependsOn)uuid(d,'entity');if(r.parentId!==null)uuid(r.parentId,'entity');if(r.sectionId!==null)uuid(r.sectionId,'entity');
 }
}
export function validateProjectArchive(v:unknown):asserts v is ProjectArchive{
 if(!v||typeof v!=='object')throw Error('项目归档无效');
 const kind=(v as {kind?:unknown}).kind;
 if(kind!=='baseline'&&kind!=='review'||!exact(v,['format','kind','id','listId','name','zone','capturedAt','cursor','viewVersion','tasks','marks',...(kind==='review'?['baseline','notes','focus']:[])])||v.format!==1||!validText(v.name,200,true)||!validText(v.zone,100,true)||!instant(v.capturedAt)||jsonBytes(v)>PROJECT_ARCHIVE_BYTES)throw Error('项目归档无效或超出512 KiB');
 uuid(v.id,'entity');uuid(v.listId,'entity');counter(v.cursor,'cursor');counter(v.viewVersion,'cursor');dayProjector(v.zone);validateFacts(v.tasks);validateProjectMarks(v.marks);
 const tasks=v.tasks,ids=new Set(tasks.map(t=>t.id));
 if(kind==='baseline'){if(v.tasks.some(t=>t.listId!==v.listId)||v.marks.some(m=>!ids.has(m.taskId)))throw Error('项目基线归属无效');return}
 if(v.baseline!==null){if(!v.baseline||typeof v.baseline!=='object'||(v.baseline as {kind?:unknown}).kind!=='baseline')throw Error('归档基线无效');validateProjectArchive(v.baseline);if(v.baseline.listId!==v.listId||v.baseline.zone!==v.zone||v.baseline.capturedAt>v.capturedAt)throw Error('归档基线不匹配')}
 const original=new Set(v.baseline?.tasks.map(t=>t.id)??[]);
 if(v.tasks.some(t=>t.listId!==v.listId&&!original.has(t.id))||v.marks.some(m=>!tasks.some(t=>t.id===m.taskId&&t.listId===v.listId))||!validText(v.notes,8000)||!Array.isArray(v.focus)||v.focus.length!==v.tasks.length)throw Error('复盘内容无效');
 for(const [i,f] of v.focus.entries())if(!exact(f,['id','all','afterBaseline'])||f.id!==v.tasks[i].id||[f.all,f.afterBaseline].some(n=>n!==null&&(typeof n!=='number'||!Number.isFinite(n)||n<=0))||f.afterBaseline!==null&&(!v.baseline||f.all===null||Number(f.afterBaseline)>Number(f.all)))throw Error('复盘工时无效');
}
export function projectArchiveAccumulator(listId:EntityId,zone:string,at:string,marks:ProjectMark[],baseline:ProjectBaseline|null){
 uuid(listId,'entity');if(zone!==Intl.DateTimeFormat().resolvedOptions().timeZone||!instant(at))throw Error('归档时间无效');validateProjectMarks(marks);
 if(baseline){validateProjectArchive(baseline);if(baseline.kind!=='baseline'||baseline.listId!==listId||baseline.zone!==zone||baseline.capturedAt>at)throw Error('请在项目基线原时区归档')}
 const original=new Set(baseline?.tasks.map(t=>t.id)??[]),tasks=new Map<EntityId,ProjectArchiveTask>(),sessions=new Map<EntityId,{start:string;end:string;ms:number}[]>();
 let examined=0,bytes=0;const take=(n=100)=>{if(++examined>100000||(bytes+=n)>24*1024*1024)throw Error('项目归档读取超过安全预算，未保存部分记录')};
 const ordered=()=>[...tasks.values()].sort((a,b)=>a.id.localeCompare(b.id));
 const selectedMarks=()=>marks.filter(m=>tasks.get(m.taskId)?.listId===listId).sort((a,b)=>a.taskId.localeCompare(b.taskId));
 return {
  task(t:TaskRow){take(100+t.title.length*4+40*t.dependsOn.length);if(t.status==='deleted'||t.listId!==listId&&!original.has(t.id))return;if(tasks.size>=PROJECT_ARCHIVE_TASKS)throw Error('项目归档最多500项当前及基线关联任务');tasks.set(t.id,fact(t))},
  focus(r:FocusRow){take();if(r.status!=='finished'||r.cycle?.phase==='break'||!r.taskId||!r.endedAt||!tasks.has(r.taskId)||r.endedAt>at)return;const ms=focusActiveMs(r);if(ms<=0)return;const a=sessions.get(r.taskId)??[];a.push({start:r.startedAt,end:r.endedAt,ms});sessions.set(r.taskId,a)},
  baseline(header:Header):ProjectBaseline{const value:ProjectBaseline={...header,kind:'baseline',tasks:ordered(),marks:selectedMarks()};validateProjectArchive(value);return value},
  review(header:Header,notes:string):ProjectReview{
   const rows=ordered(),focus=rows.map(t=>{
    const a=sessions.get(t.id)??[];a.sort((x,y)=>x.start.localeCompare(y.start)||x.end.localeCompare(y.end));
    const sum=(values:typeof a)=>values.length&&values.every((r,i)=>i===0||r.start>=values[i-1].end)?values.reduce((n,r)=>n+r.ms,0)/60000:null;
    const all=sum(a),afterBaseline=all!==null&&baseline&&original.has(t.id)&&t.status==='completed'&&t.completedAt&&t.completedAt>=baseline.capturedAt&&t.completedAt<=at?sum(a.filter(r=>r.start>=baseline.capturedAt&&r.end<=t.completedAt!)):null;
    return {id:t.id,all,afterBaseline};
   });
   const value:ProjectReview={...header,kind:'review',baseline,tasks:rows,marks:selectedMarks(),notes,focus};validateProjectArchive(value);return value;
  }
 };
}
const timing=(t:ProjectArchiveTask)=>canonical([t.start,t.deadline,t.durationMinutes,t.plan,t.period]);
export function projectReviewSummary(review:ProjectReview){
 validateProjectArchive(review);const day=dayProjector(review.zone),today=day({kind:'instant',timestamp:review.capturedAt})!,current=review.tasks.filter(t=>t.listId===review.listId),byId=new Map(review.tasks.map(t=>[t.id,t])),original=new Map(review.baseline?.tasks.map(t=>[t.id,t])??[]),focus=new Map(review.focus.map(f=>[f.id,f]));
 const rows=(review.baseline?.tasks??[]).map(t=>{const c=byId.get(t.id);return {id:t.id,title:t.title,originalMinutes:t.durationMinutes,currentMinutes:c?.durationMinutes??null,membership:!c?'missing':c.listId!==review.listId?'moved':'retained',completed:!!c&&c.status==='completed'&&!!c.completedAt&&c.completedAt<=review.capturedAt,completedAfterBaseline:!!c&&t.status==='pending'&&c.status==='completed'&&!!c.completedAt&&c.completedAt>=review.baseline!.capturedAt&&c.completedAt<=review.capturedAt,changed:c?timing(t)!==timing(c):null,focusMinutes:t.status==='pending'?focus.get(t.id)?.afterBaseline??null:null}});
 const matched=rows.filter(r=>r.focusMinutes!==null),estimated=matched.reduce((n,r)=>n+r.originalMinutes,0),recorded=matched.reduce((n,r)=>n+r.focusMinutes!,0);
 const summarizeMarks=(marks:ProjectMark[])=>marks.map(m=>{const t=byId.get(m.taskId),completed=t?.status==='completed'&&t.completedAt&&t.completedAt<=review.capturedAt?day({kind:'instant',timestamp:t.completedAt}):null;return {...m,title:t?.title??original.get(m.taskId)?.title??'不可用任务',state:!t?'missing':t.listId!==review.listId?'moved':completed?completed<=m.date?'onTime':'late':m.date<=today?'due':'upcoming',completed}});
 const known=current.filter(t=>focus.get(t.id)?.all!=null);
 return {total:current.length,completed:current.filter(t=>t.status==='completed'&&t.completedAt!<=review.capturedAt).length,estimate:current.reduce((n,t)=>n+t.durationMinutes,0),knownFocus:known.length,recordedFocus:known.length?known.reduce((n,t)=>n+focus.get(t.id)!.all!,0):null,added:review.baseline?current.filter(t=>!original.has(t.id)).length:null,rows,matched:matched.length,estimated,recorded,bias:matched.length?recorded-estimated:null,baselineMarks:summarizeMarks(review.baseline?.marks??[]),marks:summarizeMarks(review.marks)};
}
