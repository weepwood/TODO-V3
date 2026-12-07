import {canonical,focusActiveMs,nextFocusCycle,focusStageTarget} from './contracts.ts';
import type {FocusRow,EntityId} from './contracts.ts';

export function focusSessionSummary(root:FocusRow,records:FocusRow[]){
 const plan=root.queuePlan,cycle=root.cycle;
 if(!plan||!cycle||root.id!==plan.sessionId)throw Error('invalid focus session root');
 const ordinal=(r:FocusRow)=>r.cycle?(r.cycle.round-1)*2+(r.cycle.phase==='break'?1:0):-1;
 const phases=[...records].sort((a,b)=>ordinal(a)-ordinal(b));
 if(!phases.length||phases[0].id!==root.id||phases.length>cycle.rounds*2-1)throw Error('invalid focus session phases');
 let focusMs=0,breakMs=0,completed=0;
 const perTask=new Map<EntityId,number>();
 for(let i=0;i<phases.length;i++){
  const r=phases[i],previous=phases[i-1];
  if(ordinal(r)!==i||!r.cycle||canonical(r.queuePlan??null)!==canonical(plan)||canonical(r.habitBinding??null)!==canonical(root.habitBinding??null)||r.taskId!==plan.members[r.cycle.round-1].taskId||canonical({...r.cycle,phase:'focus',round:1})!==canonical(cycle)||previous&&(previous.status!=='finished'||!previous.endedAt||r.startedAt<previous.endedAt||canonical(nextFocusCycle(previous.cycle!))!==canonical(r.cycle)))throw Error('invalid focus session chain');
  if(r.status==='finished'){
   const elapsed=focusActiveMs(r);
   if(r.cycle.phase==='break')breakMs+=elapsed;
   else{focusMs+=elapsed;perTask.set(r.taskId!,elapsed);if(elapsed>=focusStageTarget(r.cycle,plan)*60000)completed++}
  }
 }
 const last=phases.at(-1)!,goalMs=plan.members.reduce((sum,m)=>sum+(m.minutes??cycle.focusMinutes)*60000,0);
 const status:'running'|'cancelled'|'goal-reached'|'ended'=last.status==='running'?'running':last.status==='cancelled'?'cancelled':completed===cycle.rounds?'goal-reached':'ended';
 return {id:root.id,startedAt:root.startedAt,endedAt:last.endedAt,status,goalMs,focusMs,breakMs,completed,taskCount:cycle.rounds,phases,tasks:plan.members.map(m=>({id:m.taskId,revision:m.revision,goalMs:(m.minutes??cycle.focusMinutes)*60000,focusMs:perTask.get(m.taskId)??0}))};
}
