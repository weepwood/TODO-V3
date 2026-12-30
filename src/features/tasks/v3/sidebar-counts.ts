import {useEffect,useState} from 'react';
import {browseMatcher,BROWSE_BUDGET,type BrowseQuery} from '../../../core/v3/task-query.ts';
import type {Cursor,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {localDay} from './workspace-metadata.ts';
import {browseQuery} from './browse-query.ts';

// One bounded, unfiltered read per workspace version. A continuation can
// mean unexamined rows, not necessarily more matches (including with no index).
export function sidebarCounts(rows:TaskRow[],today:BrowseQuery,partial:boolean){
 const matches=browseMatcher(today),counts=new Map<string,number>();
 let due=0;
 for(const task of rows){
  if(matches(task))due++;
  counts.set(task.listId,(counts.get(task.listId)??0)+1);
 }
 counts.set('all',rows.length);
 counts.set('today',due);
 return (key:string)=>{
  const n=counts.get(key)??0;
  return partial?(n?'≥'+n:undefined):String(n);
 };
}

type Badges={app:V3Application;version:Cursor;day:string;count:ReturnType<typeof sidebarCounts>};
export function useSidebarCounts(app:V3Application,version:Cursor|undefined){
 const [badges,setBadges]=useState<Badges>();
 const day=localDay();
 useEffect(()=>{
  if(!version)return;
  const controller=new AbortController();
  const query={...browseQuery(),day};
  void app.taskPage(query,BROWSE_BUDGET,null,controller.signal).then(page=>{
   if(controller.signal.aborted||page.status!=='ok'||page.viewVersion!==version)return;
   const count=sidebarCounts(page.rows,{...query,view:'today'},!!page.next);
   setBadges({app,version,day,count});
  }).catch(()=>{/* Optional badges never block navigation or publish stale results. */});
  return ()=>controller.abort();
 },[app,version,day]);
 return badges?.app===app&&badges.version===version&&badges.day===day?badges.count:undefined;
}
