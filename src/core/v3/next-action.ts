import {dayProjector,shiftDay} from './planning.ts';
import type {TaskRow,EntityId} from './contracts.ts';
export type ActionFact={task:TaskRow;blockers:readonly EntityId[]};
export type ActionCandidate=ActionFact&{score:number;reasons:string[];fits:boolean;group:'ready'|'blocked'|'backlog'|'waiting'|'followup'|'snoozed'};
// Automatic proposals must respect active holds; waiting never expires into
// execution, while a snooze expires on the local civil day.
export function executionHeld(t:TaskRow,today:string){
 return t.status==='pending'&&!!t.executionHold&&(t.executionHold.kind==='waiting'||t.executionHold.date>today);
}
export function executionHoldLabel(t:TaskRow,today:string){
 const h=t.executionHold;if(!h||t.status!=='pending')return null;
 return h.kind==='waiting'?(h.date<=today?'待跟进 · ':'等待至 ')+h.date:h.date<=today?'暂缓到期':'暂缓至 '+h.date;
}
export function nextActions(facts:readonly ActionFact[],today:string,zone:string,minutes:number):ActionCandidate[]{
 if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('invalid action budget');
 const day=dayProjector(zone),soon=shiftDay(today,3),old=shiftDay(today,-7);
 const result:ActionCandidate[]=[];
 for(const fact of facts){
  const t=fact.task;if(t.status!=='pending')continue;
  const start=day(t.start),due=day(t.deadline),created=day({kind:'instant',timestamp:t.createdAt});
  const hold=t.executionHold;
  if(hold&&executionHeld(t,today)){
   const group=hold.kind==='waiting'?(hold.date<=today?'followup':'waiting'):'snoozed';
   const reasons=[executionHoldLabel(t,today)!,...(hold.reason?[hold.reason]:[]),...(due!==null&&due<=today?['截止日期已到或过期']:[])];
   result.push({...fact,score:t.priority*10,fits:t.durationMinutes<=minutes,reasons,group});continue;
  }
  // Do not recommend pulling future scheduled tasks forward. A looming
  // deadline can still be inspected in the ordinary calendar and task list.
  if(start!==null&&start>today)continue;
  const overdue=start!==null&&start<today,urgent=due!==null&&due<=today;
  const stale=start===null&&created!==null&&created<=old;
  const fits=t.durationMinutes<=minutes,reasons:string[]=[];
  let score=t.priority*10+(fits?15:0);
  if(hold?.kind==='snoozed'){score+=10;reasons.push('暂缓已到期')}
  if(t.stage==='doing'){score+=25;reasons.push('进行中')}
  if(urgent){score+=40;reasons.push('截止日期已到或过期')}
  else if(due!==null&&due<=soon){score+=20;reasons.push('三天内截止')}
  if(overdue){score+=20;reasons.push('计划已过期')}
  else if(start===today){score+=15;reasons.push('计划今天')}
  if(stale){score+=10;reasons.push('至少7天未安排')}
  if(t.dependsOn.length&&fact.blockers.length===0){score+=10;reasons.push('前置任务已完成')}
  if(t.priority>0)reasons.push(['','低优先级','中优先级','高优先级'][t.priority]);
  if(!fits)reasons.push('超过当前可用时间');
  const group=fact.blockers.length?'blocked':start===null&&!urgent&&t.stage!=='doing'&&hold?.kind!=='snoozed'?'backlog':'ready';
  if(fact.blockers.length)reasons.unshift('等待 '+fact.blockers.length+' 项前置任务');
  if(!reasons.length)reasons.push('尚未安排');
  result.push({...fact,score,reasons,fits,group});
 }
 return result.sort((a,b)=>Number(b.fits)-Number(a.fits)||b.score-a.score||a.task.id.localeCompare(b.task.id));
}
