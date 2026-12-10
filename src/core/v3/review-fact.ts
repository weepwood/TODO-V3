import type {TaskRow} from './contracts.ts';
import type {StatisticsTask} from './statistics.ts';
export type ReviewSummaryTask=StatisticsTask&Pick<TaskRow,'deadline'>&{plan:NonNullable<TaskRow['plan']>|null};
export function reviewTaskFact(r:TaskRow):ReviewSummaryTask{
 const {id,title,listId,status,completedAt,start,durationMinutes,points,deadline}=r;
 return {id,title,listId,status,completedAt,start,durationMinutes,points,deadline,plan:r.plan??null};
}
