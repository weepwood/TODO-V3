import {exact,instant,uuid,validText,focusActiveMs} from './contracts.ts';
import type {EntityId,TaskRow,FocusRow} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {dayProjector} from './planning.ts';

export const PROJECT_GOAL_LIMIT=100,PROJECT_GOAL_PERIOD_LIMIT=20,PROJECT_GOAL_LINK_LIMIT=30;
export const PROJECT_GOAL_HISTORY_KEY='project-goals:history',PROJECT_GOAL_HISTORY_LIMIT=100;
export type ProjectGoal={id:EntityId;period:string;title:string;listIds:EntityId[];taskIds:EntityId[];completed:number;focusMinutes:number};
export type ProjectGoalVersion={at:string;action:'create'|'update'|'delete';goal:ProjectGoal};
export type ProjectGoalExport={format:'todo-v3-project-goals';version:1;exportedAt:string;goals:ProjectGoal[];history:ProjectGoalVersion[]};
export function validGoalPeriod(period:unknown):period is string{
 return typeof period==='string'&&(/^\d{4}$/.test(period)&&civilDay(period+'-01-01')||/^\d{4}-\d{2}$/.test(period)&&civilDay(period+'-01'));
}
export function validateProjectGoal(value:unknown):asserts value is ProjectGoal{
 if(!exact(value,['id','period','title','listIds','taskIds','completed','focusMinutes'])||!validGoalPeriod(value.period)||!validText(value.title,100,true)||!Array.isArray(value.listIds)||!Array.isArray(value.taskIds)||value.listIds.length+value.taskIds.length<1||value.listIds.length+value.taskIds.length>PROJECT_GOAL_LINK_LIMIT)throw Error('项目目标或关联范围无效');
 uuid(value.id,'entity');
 if(new Set([...value.listIds,...value.taskIds]).size!==value.listIds.length+value.taskIds.length)throw Error('重复目标关联');
 for(const ids of [value.listIds,value.taskIds]){if(new Set(ids).size!==ids.length)throw Error('重复目标关联');for(const id of ids)uuid(id,'entity')}
 const yearly=value.period.length===4;
 if(typeof value.completed!=='number'||!Number.isInteger(value.completed)||value.completed<0||value.completed>(yearly?1000000:100000)||typeof value.focusMinutes!=='number'||!Number.isInteger(value.focusMinutes)||value.focusMinutes<0||value.focusMinutes>(yearly?527040:44640)||value.completed+value.focusMinutes===0)throw Error('至少设置一个有效的量化目标');
}
export function validateProjectGoals(rows:unknown):asserts rows is ProjectGoal[]{
 if(!Array.isArray(rows)||rows.length>PROJECT_GOAL_LIMIT)throw Error('项目目标配置超过上限');
 const ids=new Set(),periods=new Map<string,number>();
 for(const row of rows){validateProjectGoal(row);if(ids.has(row.id))throw Error('重复目标');ids.add(row.id);const n=(periods.get(row.period)??0)+1;if(n>PROJECT_GOAL_PERIOD_LIMIT)throw Error('每个周期最多20个项目目标');periods.set(row.period,n)}
}
export function validateProjectGoalHistory(value:unknown):asserts value is ProjectGoalVersion[]{
 if(!Array.isArray(value)||value.length>PROJECT_GOAL_HISTORY_LIMIT)throw Error('项目目标历史记录无效或超过上限');
 for(const entry of value){
  if(!exact(entry,['at','action','goal'])||!instant(entry.at)||typeof entry.action!=='string'||!['create','update','delete'].includes(entry.action))throw Error('项目目标历史版本无效');
  // Versions can repeat an ID and keep links to since-deleted entities.
  validateProjectGoal(entry.goal);
 }
}
export function validateProjectGoalExport(value:unknown):asserts value is ProjectGoalExport{
 if(!exact(value,['format','version','exportedAt','goals','history'])||value.format!=='todo-v3-project-goals'||value.version!==1||!instant(value.exportedAt))throw Error('项目目标导出格式无效');
 validateProjectGoals(value.goals);
 validateProjectGoalHistory(value.history);
}
export function buildProjectGoalExport(goals:ProjectGoal[],history:ProjectGoalVersion[],exportedAt:string):ProjectGoalExport{
 const data={format:'todo-v3-project-goals',version:1,exportedAt,goals,history};
 validateProjectGoalExport(data);
 return structuredClone(data);
}
export function projectGoalAccumulator(goals:ProjectGoal[],cutoff:string,zone:string){
 validateProjectGoals(goals);if(goals.length>PROJECT_GOAL_PERIOD_LIMIT||!civilDay(cutoff)||goals.some(g=>!cutoff.startsWith(g.period)||g.period!==goals[0].period))throw Error('项目目标周期不匹配');
 const day=dayProjector(zone),byList=new Map<EntityId,number[]>(),byTask=new Map<EntityId,number[]>(),membership=new Map<EntityId,{indices:number[];credited:number;title:string;listId:EntityId;completedDay:string|null;focusMilliseconds:number;focusCount:number}>();
 const rows=goals.map(goal=>({goal,active:0,pending:0,completed:0,focusMilliseconds:0,contributors:0}));
 const add=(map:Map<EntityId,number[]>,id:EntityId,i:number)=>{const a=map.get(id)??[];a.push(i);map.set(id,a)};
 for(const [i,g] of goals.entries()){for(const id of g.listIds)add(byList,id,i);for(const id of g.taskIds)add(byTask,id,i)}
 let scanned=0;const count=()=>{if(++scanned>200000)throw Error('项目目标统计超出20万条读取预算，未展示部分结果')};
 const credit=(member:{credited:number},i:number)=>{const bit=1<<i;if(!(member.credited&bit)){rows[i].contributors++;member.credited|=bit}};
 const inPeriod=(date:string|null,g:ProjectGoal)=>!!date&&date<=cutoff&&date.startsWith(g.period);
 return {
  task(row:TaskRow){
   count();if(row.status==='deleted')return;
   const matches=[...new Set([...(byList.get(row.listId)??[]),...(byTask.get(row.id)??[])])];
   if(!matches.length)return;
   const completedDay=row.status==='completed'&&row.completedAt?day({kind:'instant',timestamp:row.completedAt}):null;
   const member={indices:matches,credited:0,title:row.title,listId:row.listId,completedDay,focusMilliseconds:0,focusCount:0};membership.set(row.id,member);
   for(const i of matches){const r=rows[i];r.active++;if(row.status==='pending')r.pending++;
    if(inPeriod(completedDay,r.goal)){r.completed++;credit(member,i)}
   }
  },
  focus(row:FocusRow){
   count();if(!row.taskId||row.status!=='finished'||!row.endedAt||row.cycle?.phase==='break')return;
   const member=membership.get(row.taskId);if(!member)return;
   const startedDay=day({kind:'instant',timestamp:row.startedAt}),ms=focusActiveMs(row);if(ms<=0||!inPeriod(startedDay,rows[member.indices[0]].goal))return;
   member.focusMilliseconds+=ms;member.focusCount++;
   for(const i of member.indices){const r=rows[i];r.focusMilliseconds+=ms;credit(member,i);if(!Number.isSafeInteger(r.focusMilliseconds))throw Error('专注累计溢出')}
  },
  result(){
   const groups=goals.map(()=>new Map<EntityId,{listId:EntityId;members:number;completed:number;focusMilliseconds:number}>());
   const top=goals.map(()=>[] as {id:EntityId;title:string;listId:EntityId;completed:boolean;focusMinutes:number;focusCount:number}[]);
   const contributed=[];
   for(const [id,m] of membership){
    const completed=inPeriod(m.completedDay,goals[m.indices[0]]);
    for(const i of m.indices){
     const g=groups[i].get(m.listId)??{listId:m.listId,members:0,completed:0,focusMilliseconds:0};
     g.members++;g.completed+=Number(completed);g.focusMilliseconds+=m.focusMilliseconds;groups[i].set(m.listId,g);
    }
    if(m.credited)contributed.push({id,m,completed});
   }
   contributed.sort((a,b)=>b.m.focusMilliseconds-a.m.focusMilliseconds||Number(b.completed)-Number(a.completed)||a.id.localeCompare(b.id));
   for(const {id,m,completed} of contributed)for(const i of m.indices)if(top[i].length<20)top[i].push({id,title:m.title,listId:m.listId,completed,focusMinutes:Math.round(m.focusMilliseconds/60000),focusCount:m.focusCount});
   return rows.map(({focusMilliseconds,...row},i)=>({...row,focusMinutes:Math.round(focusMilliseconds/60000),groups:[...groups[i].values()].sort((a,b)=>a.listId.localeCompare(b.listId)).map(({focusMilliseconds,...g})=>({...g,focusMinutes:Math.round(focusMilliseconds/60000)})),topContributors:top[i]}))
  }
 };
}
