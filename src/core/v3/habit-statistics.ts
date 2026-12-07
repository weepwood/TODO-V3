import {civilWeekday,shiftDay} from '../civil-date.ts';
import {civilDay} from './recurrence.ts';
import {habitRhythmAt,habitStatus} from './contracts.ts';
import type {HabitRow,CheckinRow} from './contracts.ts';
export const HABIT_HISTORY_DAYS=36600;
export function habitCycleStats(habit:HabitRow,today:string,records:CheckinRow[]){
 if(!civilDay(today))throw Error('invalid habit statistics day');
 const first=habit.rhythm?.[0]?.from,current=habitRhythmAt(habit,today);
 if(!first||!current)return null;
 if((Date.parse(today)-Date.parse(first))/86400000>=HABIT_HISTORY_DAYS)throw Error('习惯周期历史超过100年读取预算');
 const checked=new Set(records.filter(r=>r.habitId===habit.id&&r.amount>=(r.targetAtRecord??habit.target)).map(r=>r.day));
 const planned=(d:string)=>habitStatus(habit,d)==='active'&&!!habitRhythmAt(habit,d)?.days.includes(civilWeekday(d));
 const monday=shiftDay(today,-((civilWeekday(today)+6)%7));
 const dates=(start:string)=>Array.from({length:7},(_,i)=>shiftDay(start,i));
 const count=(start:string)=>dates(start).filter(d=>d<=today&&planned(d)&&checked.has(d)).length;
 const full=(start:string)=>start>=first&&dates(start).every(d=>habitStatus(habit,d)==='active');
 let streak=0;
 for(let d=today;d>=first;d=shiftDay(d,-1)){if(!planned(d))continue;if(checked.has(d))streak++;else if(d!==today)break}
 const completed=count(monday),fullWeek=full(monday);
 let weeks=fullWeek&&completed>=current.goal?1:0;
 for(let start=shiftDay(monday,-7);start>=first;start=shiftDay(start,-7)){
  if(!full(start))continue;
  const rule=habitRhythmAt(habit,start);if(!rule||count(start)<rule.goal)break;weeks++;
 }
 return {streak,weeks,weekCompleted:completed,goal:current.goal,fullWeek};
}
