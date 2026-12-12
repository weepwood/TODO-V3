import {validateSearchText} from './command-search.ts';
import {exact,uuid,smartViews,validateSmartFilter} from './contracts.ts';
import type {EntityId,TaskRow,Priority} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay} from '../civil-date.ts';
import type {TemporalValue} from './temporal.ts';
export const taskViews=smartViews;
export type TaskView=typeof taskViews[number];
export type BrowseQuery={kind:'browse';view:TaskView;day:string;timeZone:string;text:string;priority:Priority|null;listId:EntityId|null;tagId:EntityId|null};
export type SmartQuery={kind:'smart';id:EntityId;day:string;timeZone:string};
export type TaskPageQuery={kind:'list';listId:EntityId}|{kind:'trash'}|BrowseQuery|SmartQuery|{kind:'search';text:string};
export const BROWSE_BUDGET=200;
export function validateTaskQuery(q:unknown):asserts q is TaskPageQuery{
 if(exact(q,['kind','listId'])&&q.kind==='list'){uuid(q.listId,'entity');return}
 if(exact(q,['kind'])&&q.kind==='trash')return;
 if(exact(q,['kind','text'])&&q.kind==='search'){validateSearchText(q.text);return}
 if(exact(q,['kind','id','day','timeZone'])&&q.kind==='smart'){
  uuid(q.id,'entity');if(!civilDay(q.day)||typeof q.timeZone!=='string'||q.timeZone.length>100)throw Error('invalid smart query');formatter(q.timeZone);return;
 }
 validateBrowseQuery(q);
}
function validateBrowseQuery(q:unknown){
 if(!exact(q,['kind','view','day','timeZone','text','priority','listId','tagId'])||q.kind!=='browse'||!civilDay(q.day)||typeof q.timeZone!=='string'||q.timeZone.length>100)throw Error('invalid task query');
 validateSmartFilter({view:q.view,text:q.text,priority:q.priority,listId:q.listId,tagId:q.tagId});
 return formatter(q.timeZone);
}
function formatter(timeZone:string){
 try{return new Intl.DateTimeFormat('en-CA',{timeZone,calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'})}catch{throw Error('invalid query time zone')}
}
export type BrowseFacts=Pick<TaskRow,'status'|'listId'|'tagIds'|'priority'|'start'>&{recurring:boolean};
export const browseFacts=(r:TaskRow):BrowseFacts=>({status:r.status,listId:r.listId,tagIds:r.tagIds,priority:r.priority,start:r.start,recurring:r.occurrence!==null});
export function browseStructuralMatcher(q:BrowseQuery):(r:BrowseFacts)=>boolean{
 const fmt=validateBrowseQuery(q),lastDay=shiftDay(q.day,7);
 const day=(v:TemporalValue|null)=>{
  if(v===null)return null;
  if(v.kind==='date')return v.date;
  if(v.kind==='floating')return v.dateTime.slice(0,10);
  const p=Object.fromEntries(fmt.formatToParts(new Date(v.timestamp)).map(p=>[p.type,p.value]));
  return p.year+'-'+p.month+'-'+p.day;
 };
 return r=>{
  if(r.status!==(q.view==='completed'?'completed':'pending')||q.listId!==null&&r.listId!==q.listId||q.tagId!==null&&!r.tagIds.includes(q.tagId)||q.priority!==null&&r.priority!==q.priority)return false;
  if(q.view==='all'||q.view==='completed')return true;
  if(q.view==='someday')return r.start===null;
  if(q.view==='recurring')return r.recurring;
  const start=day(r.start);
  if(q.view==='today'&&!(start!==null&&start<=q.day)||q.view==='overdue'&&!(start!==null&&start<q.day)||q.view==='upcoming'&&!(start!==null&&start>q.day&&start<=lastDay))return false;
  return true;
 };
}

// Keep compilation page-local: stale facts, notes and labels must never survive
// into a different view version. Text is evaluated only on the source row.
export function compileBrowsePlan(q:BrowseQuery){
 const structural=browseStructuralMatcher(q),needle=q.text.normalize('NFC').trim().toLowerCase();
 const textMatches=(r:TaskRow)=>!needle||r.title.normalize('NFC').toLowerCase().includes(needle)||r.notes.normalize('NFC').toLowerCase().includes(needle);
 const matches=(r:TaskRow)=>structural(browseFacts(r))&&textMatches(r);
 return {structural,textMatches,matches};
}

export function browseMatcher(q:BrowseQuery):(r:TaskRow)=>boolean{
 return compileBrowsePlan(q).matches;
}
