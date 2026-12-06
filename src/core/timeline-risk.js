import {dayKey,shiftDay} from './domain.js';
import {deadlineEnd} from './deadline.ts';
import {timelineProgress} from './project-timeline.js';
import {calendarDaysBetween,periodDays} from './task-period.ts';
import {timelineTaskWindow} from './project-timeline.js';
import {dependencyTiming} from './timeline-dependencies.js';
export const RISK_LEVELS=['high','watch','clear','unknown'];
export const RISK_LABELS={high:'高风险',watch:'待关注',clear:'未触发风险',unknown:'缺少日期'};
export const RISK_LOOKAHEAD=3,RISK_PROGRESS_GAP=20;
export function projectRisks(tasks,{scope='',periods=false,progress=true,marks=[],criticalIds,now=new Date()}={}){
 const today=dayKey(now),soon=shiftDay(today,RISK_LOOKAHEAD),byId=new Map(tasks.map(t=>[t.id,t])),markMap=new Map(marks.map(m=>[m.taskId,m.date]));
 const rows=[],counts=Object.fromEntries(RISK_LEVELS.map(k=>[k,0]));
 for(const task of tasks){
  if(task.deletedAt||task.status!=='pending'||scope&&task.listId!==scope)continue;
  const reasons=[],add=(level,code,label)=>reasons.push({level,code,label});
  const span=timelineTaskWindow(task,periods),due=Object.hasOwn(task,'deadlineInstant')?task.deadlineInstant:deadlineEnd(task.deadline),hasDue=Number.isFinite(due),milestone=markMap.get(task.id),p=progress?timelineProgress(task):null;
  const critical=!!criticalIds?.has(task.id);
  if(!hasDue&&task.deadlineDay)add('watch','deadline-ambiguous','截止时刻无法唯一解析，请在任务详情确认');
  if(hasDue){
   if(due<+now)add('high','deadline-overdue','截止期限已过，任务尚未完成');
   else{
    if((task.deadlineDay??task.deadline.slice(0,10))<=soon)add('watch','deadline-soon','截止期限在未来 3 天内（含今天）');
    if(Number.isFinite(task.duration)&&task.duration>0){
     const minutes=Math.ceil(task.duration*(100-(p??0))/100);
     // Only flag when even continuous wall-clock time is insufficient.
     if(minutes>0&&minutes*60000>due-+now)add('high','effort','预计剩余 '+minutes+' 分钟，超过截止前全部自然时间'+(p===null?'（未使用进度，按完整工时）':''));
    }
   }
  }
  if(span){
   if(span.kind==='period'){
    if(hasDue&&span.end>(task.deadlineDay??task.deadline.slice(0,10)))add('high','period-after-deadline','计划周期结束日晚于截止日期');
    if(milestone&&span.end>milestone)add('watch','period-after-milestone','计划周期结束日晚于本机交付节点');
    if(span.end<today)add('high','period-overdue','执行周期已结束，任务尚未完成');
    else if(span.end<=soon)add('watch','period-soon','周期将在未来 3 天内结束');
    if(p!==null&&span.start<=today&&span.end>=today){
     const expected=Math.floor(100*Math.max(0,calendarDaysBetween(span.start,today))/periodDays(span));
     if(expected-p>=RISK_PROGRESS_GAP)add('watch','progress-gap','已过自然日比例 '+expected+'%，记录进度 '+p+'%（线性参考）');
    }
   }else if(span.end<today)add('watch','plan-past','计划日期已过，任务尚未完成');
  }
  if(milestone){
   if(milestone<today)add('high','milestone-overdue','本机里程碑日期已过，任务尚未完成');
   else if(milestone<=soon)add('watch','milestone-soon','本机里程碑在未来 3 天内（含今天）');
  }
  const blockers=[...new Set(task.dependsOn||[])].map(id=>byId.get(id)).filter(t=>t&&!t.deletedAt&&t.status!=='completed');
  if(blockers.length){
   const conflicts=blockers.filter(t=>dependencyTiming(t,task,periods)==='overlap').length;
   if(conflicts)add('high','dependency-conflict',conflicts+' 项前置任务存在计划日期冲突');
   add('watch','blocked',blockers.length+' 项前置未完成'+(span&&span.start<=today?'，计划已到开始日':''));
  }
  const level=reasons.some(r=>r.level==='high')?'high':reasons.length?'watch':span||hasDue||milestone?'clear':'unknown';
  counts[level]++;
  rows.push({task,level,reasons,critical,progress:p});
 }
 rows.sort((a,b)=>RISK_LEVELS.indexOf(a.level)-RISK_LEVELS.indexOf(b.level)||Number(b.critical)-Number(a.critical)||b.reasons.length-a.reasons.length||a.task.title.localeCompare(b.task.title,'zh-CN',{numeric:true})||a.task.id.localeCompare(b.task.id));
 return {rows,counts,total:rows.length};
}
