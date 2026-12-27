import type {Command,EntityId,SeriesRow,TaskRow} from '../../../core/v3/contracts.ts';
import {nextCompletionDay,effectiveRecurrenceDay,civilDay} from '../../../core/v3/recurrence.ts';
import {localDay} from './workspace-metadata.ts';
import {newEntityId} from './task-intents.ts';

type Schedule={task:TaskRow;series:SeriesRow|null};
type Advance=Extract<Command,{type:'series.advance'}>;

export function completionDayFor(series:SeriesRow|null|undefined,now=new Date()){
 return series?.options?effectiveRecurrenceDay(now,series.options):localDay(now);
}

export function completionPreview(series:SeriesRow|null|undefined,completedOn:string){
 return series?.frequency==='completion'&&!series.archived&&civilDay(completedOn)?nextCompletionDay(series,completedOn):null;
}

export function advanceCommand({task,series}:Schedule,completedOn:string,newId:()=>EntityId=newEntityId):Advance{
 if(task.status!=='pending'||task.occurrence?.mode!=='completion'||!series||series.frequency!=='completion'||
    series.id!==task.occurrence.seriesId)throw Error('completion-occurrence-required');
 if(!civilDay(completedOn))throw Error('invalid completion rule');
 const day=completionPreview(series,completedOn);
 return {type:'series.advance',id:task.id,baseRevision:task.revision,seriesRevision:series.revision,completedOn,nextId:day?newId():null};
}
