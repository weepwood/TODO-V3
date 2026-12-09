import {timelineProgress} from './project-timeline.js';
export function projectOverview(tasks,{scope='',progress=true}={}){
 const result={total:0,completed:0,doing:0,todo:0,estimated:0,estimatedMinutes:0,covered:0,coveredMinutes:0,weightedProgress:null,completion:null,progressLow:null,progressHigh:null};
 let weighted=0;
 for(const t of tasks){
  if(t.deletedAt||!['pending','completed'].includes(t.status)||scope&&t.listId!==scope)continue;
  result.total++;
  if(t.status==='completed')result.completed++;else if(t.stage==='doing')result.doing++;else result.todo++;
  if(!Number.isFinite(t.duration)||t.duration<=0)continue;
  result.estimated++;result.estimatedMinutes+=t.duration;
  const p=progress?timelineProgress(t):null;
  if(p===null)continue;
  result.covered++;result.coveredMinutes+=t.duration;weighted+=t.duration*p;
 }
 if(result.total)result.completion=Math.floor(100*result.completed/result.total);
 if(result.coveredMinutes)result.weightedProgress=Math.floor(weighted/result.coveredMinutes);
 if(progress&&result.estimatedMinutes&&result.estimated===result.total){result.progressLow=Math.floor(weighted/result.estimatedMinutes);result.progressHigh=Math.ceil((weighted+100*(result.estimatedMinutes-result.coveredMinutes))/result.estimatedMinutes)}
 return result;
}
