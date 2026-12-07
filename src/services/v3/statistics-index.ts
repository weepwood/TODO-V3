// Compact materialized facts are derived transactionally from the visible
// image. No clock or display-zone dependent values are persisted.
import {exact,instant,uuid,validRank,validText,pointsValue,quantityValue} from '../../core/v3/contracts.ts';
import type {EntityRow} from '../../core/v3/contracts.ts';
import {civilDay} from '../../core/v3/recurrence.ts';
import {nullableTemporal} from '../../core/v3/temporal.ts';
import {statisticsFocus} from '../../core/v3/statistics.ts';
import type {StatisticsTask,StatisticsFocus,StatisticsCheckin} from '../../core/v3/statistics.ts';
export const statisticsPrefix='view-stat:',statisticsReady='view-stat-ready',statisticsProgress='view-stat-progress';
type Fact={key:string;value:StatisticsTask|StatisticsFocus|StatisticsCheckin};
export function statisticsRecord(r:EntityRow):Fact|null{
 if(r.kind==='task'&&r.status!=='deleted'){
  const {id,title,listId,status,completedAt,start,durationMinutes,points}=r;
  return {key:statisticsPrefix+'task:'+listId+':'+r.sortKey+':'+id,value:{id,title,listId,status,completedAt,start,durationMinutes,points}};
 }
 if(r.kind==='focus'){
  const value=statisticsFocus(r);
  return value?{key:statisticsPrefix+'focus:'+r.id,value}:null;
 }
 if(r.kind==='checkin'){
  const {habitId,day,amount,targetAtRecord}=r;
  return {key:statisticsPrefix+'checkin:'+habitId+':'+day+':'+r.id,value:{habitId,day,amount,...(targetAtRecord===undefined?{}:{targetAtRecord})}};
 }
 return null;
}
function suffix(k:string,kind:string){const prefix=statisticsPrefix+kind+':';if(!k.startsWith(prefix))throw Error('invalid statistics key');return k.slice(prefix.length)}
export function readStatisticsTask(k:string,raw:string):StatisticsTask{
 const parts=suffix(k,'task').split(':'),v:unknown=JSON.parse(raw);
 if(parts.length!==3||!validRank(parts[1])||!exact(v,['id','title','listId','status','completedAt','start','durationMinutes','points'])||v.id!==uuid(parts[2],'entity')||v.listId!==uuid(parts[0],'entity')||!validText(v.title,1000,true)||(v.status!=='pending'&&v.status!=='completed')||(v.status==='completed'?!instant(v.completedAt):v.completedAt!==null)||typeof v.durationMinutes!=='number'||!Number.isInteger(v.durationMinutes)||v.durationMinutes<1||v.durationMinutes>10080||!pointsValue(v.points))throw Error('invalid statistics task fact');
 nullableTemporal(v.start);
 return v as StatisticsTask;
}
export function readStatisticsFocus(k:string,raw:string):StatisticsFocus{
 const v:unknown=JSON.parse(raw);
 if(!exact(v,['id','taskId','startedAt','endedAt','seconds','mode'])||v.id!==uuid(suffix(k,'focus'),'entity')||!instant(v.startedAt)||!instant(v.endedAt)||v.endedAt<v.startedAt||typeof v.seconds!=='number'||!Number.isFinite(v.seconds)||v.seconds<60||v.seconds>86400||v.seconds>(Date.parse(v.endedAt)-Date.parse(v.startedAt))/1000||(v.mode!=='focus'&&v.mode!=='stopwatch'))throw Error('invalid statistics focus fact');
 if(v.taskId!==null)uuid(v.taskId,'entity');
 return v as StatisticsFocus;
}
export function readStatisticsCheckin(k:string,raw:string):StatisticsCheckin{
 const parts=suffix(k,'checkin').split(':'),v:unknown=JSON.parse(raw);
 if(parts.length!==3)throw Error('invalid statistics checkin key');
 uuid(parts[2],'entity');
 if(!exact(v,['habitId','day','amount',...(v!==null&&typeof v==='object'&&Object.hasOwn(v,'targetAtRecord')?['targetAtRecord']:[])])||v.habitId!==uuid(parts[0],'entity')||v.day!==parts[1]||!civilDay(v.day)||!quantityValue(v.amount)||Object.hasOwn(v,'targetAtRecord')&&(!quantityValue(v.targetAtRecord)||v.targetAtRecord===0))throw Error('invalid statistics checkin fact');
 return v as StatisticsCheckin;
}
