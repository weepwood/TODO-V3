import {commandScore,commandTokens} from '../command-ranking.ts';
import {validText} from './contracts.ts';
import type {EntityId,TaskRow,EntityRow,Cursor} from './contracts.ts';
export type SearchScope='all'|'task'|'list'|'command';
export type SearchHit={id:string;entityId:EntityId;kind:'task'|'list'|'tag'|'smart-list';name:string;detail:string;score:number};
export type SearchResult={viewVersion:Cursor;hits:SearchHit[];matched:number;examined:number};
export const SEARCH_LIMIT=60;
export function validateSearchText(text:unknown):asserts text is string{if(!validText(text,200))throw Error('invalid search text')}
export function validateSearchScope(scope:unknown):asserts scope is SearchScope{if(!['all','task','list','command'].includes(String(scope))||typeof scope!=='string')throw Error('invalid search scope')}
type TaskSummary=Pick<TaskRow,'id'|'title'|'start'|'status'>;
function taskDay({start}:TaskSummary){
 if(!start)return '';
 if(start.kind==='date')return start.date;
 return start.kind==='instant'?start.timestamp.slice(0,10):start.dateTime.slice(0,10);
}
function describeTask(row:TaskSummary,listName:string,day:string,score:number):SearchHit{
 const detail=listName+(day?' · '+day:'')+(row.status==='completed'?' · 已完成':'');
 return {id:'task:'+row.id,entityId:row.id,kind:'task',name:row.title,detail,score};
}
// Blank queries need only the compact display facts. Keyword queries must
// always go through the full scorer, which includes notes and tag labels.
export function taskSummaryHit(row:TaskSummary,listName:string):SearchHit|null{
 return row.status==='deleted'?null:describeTask(row,listName,taskDay(row),0);
}
export function taskSearchHit(row:TaskRow,listName:string,tags:string[],tokens:readonly string[]):SearchHit|null{
 if(!tokens.length)return taskSummaryHit(row,listName);
 if(row.status==='deleted')return null;
 const day=taskDay(row);
 const score=commandScore({name:row.title,keywords:['任务',listName,day,row.notes,...tags].join(' ')},tokens);
 return score===null?null:describeTask(row,listName,day,score);
}
export function catalogSearchHit(row:EntityRow,tokens:readonly string[]):SearchHit|null{
 if(row.kind!=='list'&&row.kind!=='tag'&&row.kind!=='smart-list'||row.kind==='smart-list'&&row.archived)return null;
 const detail=row.kind==='list'?'清单':row.kind==='tag'?'标签':'智能清单',name='打开 '+row.name;
 const score=commandScore({name,keywords:detail},tokens);
 return score===null?null:{id:row.kind+':'+row.id,entityId:row.id,kind:row.kind,name,detail,score};
}
export {commandScore,commandTokens,searchRank} from '../command-ranking.ts';
