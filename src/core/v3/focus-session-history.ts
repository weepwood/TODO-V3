import {canonical,focusActiveMs,nextFocusCycle,focusStageTarget} from './contracts.ts';
import type {FocusRow,EntityId} from './contracts.ts';

export function focusSessionSummary(root:FocusRow,records:FocusRow[]){
 const plan=root.queuePlan,cycle=root.cycle;
 if(!plan||!cycle||root.id!==plan.sessionId)throw Error('invalid focus session root');
 const ordinal=(r:FocusRow)=>r.cycle?(r.cycle.round-1)*2+(r.cycle.phase==='break'?1:0):-1;
 const phases=[...records].sort((a,b)=>ordinal(a)-ordinal(b));
 if(!phases.length||phases[0].id!==root.id||phases.length>cycle.rounds*2-1)throw Error('invalid focus session phases');
 let focusMs=0,breakMs=0,completedRounds=0;
 const perTask=new Map<EntityId,number>(),goals=new Map<EntityId,{id:EntityId;revision:FocusRow['revision'];goalMs:number;rounds:number;completedRounds:number}>();
 for(const m of plan.members){const t=goals.get(m.taskId)??{id:m.taskId,revision:m.revision,goalMs:0,rounds:0,completedRounds:0};t.goalMs+=(m.minutes??cycle.focusMinutes)*60000;t.rounds++;goals.set(m.taskId,t)}
 for(let i=0;i<phases.length;i++){
  const r=phases[i],previous=phases[i-1];
  if(ordinal(r)!==i||!r.cycle||canonical(r.queuePlan??null)!==canonical(plan)||canonical(r.habitBinding??null)!==canonical(root.habitBinding??null)||r.taskId!==plan.members[r.cycle.round-1].taskId||canonical({...r.cycle,phase:'focus',round:1})!==canonical(cycle)||previous&&(previous.status!=='finished'||!previous.endedAt||r.startedAt<previous.endedAt||canonical(nextFocusCycle(previous.cycle!))!==canonical(r.cycle)))throw Error('invalid focus session chain');
  if(r.status==='finished'){
   const elapsed=focusActiveMs(r);
   if(r.cycle.phase==='break')breakMs+=elapsed;
   else{focusMs+=elapsed;perTask.set(r.taskId!,(perTask.get(r.taskId!)??0)+elapsed);if(elapsed>=focusStageTarget(r.cycle,plan)*60000){completedRounds++;goals.get(r.taskId!)!.completedRounds++}}
  }
 }
 const last=phases.at(-1)!,goalMs=plan.members.reduce((sum,m)=>sum+(m.minutes??cycle.focusMinutes)*60000,0);
 const status:'running'|'cancelled'|'goal-reached'|'ended'=last.status==='running'?'running':last.status==='cancelled'?'cancelled':completedRounds===cycle.rounds?'goal-reached':'ended';
 return {id:root.id,startedAt:root.startedAt,endedAt:last.endedAt,status,goalMs,focusMs,breakMs,completed:[...goals.values()].filter(t=>t.completedRounds===t.rounds).length,taskCount:goals.size,completedRounds,roundCount:cycle.rounds,phases,tasks:[...goals.values()].map(t=>({...t,focusMs:perTask.get(t.id)??0}))};
}

type RecoveryFact={id:EntityId;title:string;status:'pending'|'completed'|'deleted'|'missing';budget:number;actual:number;actualMs:number;blocked:boolean;held?:boolean;revision:FocusRow['revision']|null;confirmed:boolean;subsequentMs?:number};
export function focusRecoveryFacts(summary:ReturnType<typeof focusSessionSummary>,current:RecoveryFact[]){
 if(summary.status==='running'||summary.status==='goal-reached')throw Error('会话仍在运行或已达计划目标');
 return summary.tasks.map(t=>{
  const r=current.find(x=>x.id===t.id);if(!r)throw Error('invalid recovery task result');
  const originalRemaining=Math.max(0,Math.floor((t.goalMs-t.focusMs)/1000)),remaining=Math.max(0,Math.min(Math.floor((t.goalMs-t.focusMs-(r.subsequentMs??0))/1000),Math.floor((r.budget*1000-r.actualMs)/1000)));
  const reason=t.completedRounds===t.rounds?'原计划已达标':r.status!=='pending'?'任务已结束或不可读取':r.held?'等待或暂缓中':r.blocked?'依赖未完成':!r.confirmed?'任务尚未确认':remaining<60?'剩余不足1分钟':null;
  return {...r,originalRevision:t.revision,originalRemaining,remaining,reason};
 });
}
