import {useEffect,useState} from 'react';
import {browseMatcher,BROWSE_BUDGET,type BrowseQuery} from '../../../core/v3/task-query.ts';
import type {Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {localDay} from './workspace-metadata.ts';
import {browseQuery} from './browse-query.ts';

// One bounded read per workspace version and scope. A continuation can
// mean unexamined rows, not necessarily more matches (including with no index).
export function sidebarCounts(rows:TaskRow[],today:BrowseQuery,partial:boolean,lateDay=today.day){
 const matches=browseMatcher(today),late=browseMatcher({...today,day:lateDay,view:'overdue'});
 const counts=new Map<string,number>();
 let all=0,due=0,minutes=0,overdue=0;
 for(const task of rows){
  if(task.status!=='pending')continue;
  all++;
  if(matches(task)){
   due++;
   minutes+=Number.isSafeInteger(task.durationMinutes)&&task.durationMinutes>0?task.durationMinutes:NaN;
   if(late(task))overdue++;
  }
  counts.set(task.listId,(counts.get(task.listId)??0)+1);
 }
 counts.set('all',all);
 counts.set('today',due);
 // Valid task durations are strictly positive. The same lower bound applies
 // to their sum and the overdue subset, including a page with no matches.
 counts.set('todayMinutes',minutes);
 counts.set('overdue',overdue);
 return (key:string)=>{
  const n=counts.get(key)??0;
  if(!Number.isSafeInteger(n)||n<0)return undefined;
  return partial?(n?'≥'+n:undefined):String(n);
 };
}

type Badges={app:V3Application;version:Cursor;day:string;zone:string;listId:EntityId|null;lateDay:string;count:ReturnType<typeof sidebarCounts>};
export function useSidebarCounts(app:V3Application,version:Cursor|undefined,zone:string,day=localDay(),listId:EntityId|null=null){
 const [badges,setBadges]=useState<Badges>();
 // A future planning date must not turn today's tasks into overdue ones.
 const lateDay=localDay();
 useEffect(()=>{
  if(!version)return;
  const controller=new AbortController();
  const query={...browseQuery(),day,timeZone:zone,listId};
  void app.taskPage(query,BROWSE_BUDGET,null,controller.signal).then(page=>{
   if(controller.signal.aborted||page.status!=='ok'||page.viewVersion!==version)return;
   const count=sidebarCounts(page.rows,{...query,view:'today'},!!page.next,lateDay);
   setBadges({app,version,day,zone,listId,lateDay,count});
  }).catch(()=>{/* Optional badges never block navigation or publish stale results. */});
  return ()=>controller.abort();
 },[app,version,day,zone,listId,lateDay]);
 return badges?.app===app&&badges.version===version&&badges.day===day&&badges.zone===zone&&badges.listId===listId&&badges.lateDay===lateDay?badges.count:undefined;
}
