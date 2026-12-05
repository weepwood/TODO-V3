import {commandScore,commandTokens} from '../command-ranking.ts';
import {validText} from './contracts.ts';
import type {EntityId,TaskRow,EntityRow,Cursor} from './contracts.ts';
export type SearchScope='all'|'task'|'list'|'command';
export type SearchHit={id:string;entityId:EntityId;kind:'task'|'list'|'tag'|'smart-list';name:string;detail:string;score:number};
export type SearchResult={viewVersion:Cursor;hits:SearchHit[];matched:number;examined:number};
export const SEARCH_LIMIT=60;
export function validateSearchText(text:unknown):asserts text is string{if(!validText(text,200))throw Error('invalid search text')}
export function validateSearchScope(scope:unknown):asserts scope is SearchScope{if(!['all','task','list','command'].includes(String(scope))||typeof scope!=='string')throw Error('invalid search scope')}
export function taskSearchHit(row:TaskRow,listName:string,tags:string[],tokens:readonly string[]):SearchHit|null{
 if(row.status==='deleted')return null;
 const day=row.start===null?'':row.start.kind==='date'?row.start.date:row.start.kind==='instant'?row.start.timestamp.slice(0,10):row.start.dateTime.slice(0,10);
 const score=!tokens.length?0:commandScore({name:row.title,keywords:['任务',listName,day,row.notes,...tags].join(' ')},tokens);
 return score===null?null:{id:'task:'+row.id,entityId:row.id,kind:'task',name:row.title,detail:listName+(day?' · '+day:'')+(row.status==='completed'?' · 已完成':''),score};
}
export function catalogSearchHit(row:EntityRow,tokens:readonly string[]):SearchHit|null{
 if(row.kind!=='list'&&row.kind!=='tag'&&row.kind!=='smart-list'||row.kind==='smart-list'&&row.archived)return null;
 const detail=row.kind==='list'?'清单':row.kind==='tag'?'标签':'智能清单',name='打开 '+row.name;
 const score=commandScore({name,keywords:detail},tokens);
 return score===null?null:{id:row.kind+':'+row.id,entityId:row.id,kind:row.kind,name,detail,score};
}
export {commandScore,commandTokens,searchRank} from '../command-ranking.ts';
