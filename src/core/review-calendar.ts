import {shiftDay} from './civil-date.ts';

// A calendar month can end on a civil label skipped by the local time zone.
// Stay in Gregorian date arithmetic until an actual instant is needed.
export const monthStart=(day:string)=>day.slice(0,7)+'-01';
export function monthEnd(day:string){
 const next=monthStart(shiftDay(monthStart(day),31));
 return shiftDay(next,-1);
}
export function previousReviewMonth(since:string,until:string){
 const end=shiftDay(monthStart(since),-1),start=monthStart(end);
 const comparable=shiftDay(start,Number(until.slice(8))-1);
 return {since:start,until:comparable<end?comparable:end};
}
export function reviewMonthEnds(until:string){
 const ends=[until];
 while(ends.length<6)ends.unshift(shiftDay(monthStart(ends[0]),-1));
 return ends;
}
