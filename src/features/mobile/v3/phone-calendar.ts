import type {CalendarFact} from '../../../core/v3/calendar-view.ts';
import {calendarDateProjector,calendarFactLayer} from '../../../core/v3/calendar-view.ts';
import {dayProjector,planningDays,shiftDay} from '../../../core/v3/planning.ts';
import {civilWeekday,validDate} from '../../../core/civil-date.ts';

export function monthDay(selected:string,direction:1|-1){
 const first=selected.slice(0,7)+'-01';
 const anchor=shiftDay(first,direction<0?-1:32);
 if(!validDate(anchor))return null;
 const target=anchor.slice(0,8)+selected.slice(8);
 if(validDate(target))return target;
 const after=shiftDay(anchor.slice(0,8)+'01',32);
 return shiftDay(after.slice(0,8)+'01',-1);
}

export function rangeAnchor(selected:string,weekly:boolean){
 return weekly?shiftDay(selected,-((civilWeekday(selected)+6)%7)):selected.slice(0,7)+'-01';
}

export function calendarGrid(day:string,zone:string,mode:'month'|'week'){
 const query={mode,day,timeZone:zone,listId:null};
 try{return {query,days:planningDays(query)}}catch{return null}
}

export type AgendaItem={fact:CalendarFact;label:string;layer:ReturnType<typeof calendarFactLayer>;from:string;to:string};
// Calendar ends are exclusive. Only project into the current grid, even
// for periods spanning multiple years. Do not assume 24-hour civil days.
export function agendaByDay(days:readonly string[],facts:readonly CalendarFact[],zone:string){
 const startDay=calendarDateProjector(zone),day=dayProjector(zone);
 const formatter=new Intl.DateTimeFormat('zh-CN',{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
 const items=new Map<string,AgendaItem[]>(days.map(d=>[d,[]]));
 for(const fact of facts){
  const from=startDay(fact);
  const to=fact.end?(fact.allDay?shiftDay(fact.end.slice(0,10),-1):day({kind:'instant',timestamp:new Date(Date.parse(fact.end)-1).toISOString()})!):from;
  const time=fact.allDay?'全天':formatter.format(new Date(fact.start));
  const layer=calendarFactLayer(fact);
  for(const key of days){
   if(key<from||key>to)continue;
   const label=key>from?'跨日':time;
   items.get(key)!.push({fact,from,to,layer,label});
  }
 }
 for(const [key,list] of items){
  const rank=(item:AgendaItem)=>item.fact.allDay?0:item.from<key?1:2;
  list.sort((a,b)=>rank(a)-rank(b)||a.fact.start.localeCompare(b.fact.start)||a.fact.id.localeCompare(b.fact.id));
 }
 return items;
}
