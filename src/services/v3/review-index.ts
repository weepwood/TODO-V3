// Local, transactionally maintained review summary. The active task index
// remains the completeness authority; execution and frozen comparisons use
// validated visible entities, never reconstructed synthetic TaskRows.
import {exact,validateTaskPlan} from '../../core/v3/contracts.ts';
import type {EntityRow} from '../../core/v3/contracts.ts';
import {nullableTemporal} from '../../core/v3/temporal.ts';
import {reviewTaskFact} from '../../core/v3/review-fact.ts';
import type {ReviewSummaryTask} from '../../core/v3/review-fact.ts';
import {readStatisticsTask,statisticsPrefix} from './statistics-index.ts';
export const reviewPrefix='view-review:task:',reviewReady='view-review-ready',reviewProgress='view-review-progress';
export function reviewRecord(r:EntityRow){
 return r.kind==='task'&&r.status!=='deleted'?{key:reviewPrefix+r.listId+':'+r.sortKey+':'+r.id,value:reviewTaskFact(r)}:null;
}
export function readReviewTask(k:string,raw:string):ReviewSummaryTask{
 const v:unknown=JSON.parse(raw);
 if(!k.startsWith(reviewPrefix)||!exact(v,['id','title','listId','status','completedAt','start','durationMinutes','points','deadline','plan']))throw Error('invalid review task fact');
 const {deadline,plan,...shared}=v;
 nullableTemporal(deadline);if(plan!==null)validateTaskPlan(plan);
 const basic=readStatisticsTask(statisticsPrefix+'task:'+k.slice(reviewPrefix.length),JSON.stringify(shared));
 return {...basic,deadline,plan} as ReviewSummaryTask;
}
