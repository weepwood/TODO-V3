import {civilWeekday,shiftDay} from '../civil-date.ts';
import {civilDay} from './recurrence.ts';
import {habitRhythmAt,habitStatus} from './contracts.ts';
import type {HabitRow,CheckinRow} from './contracts.ts';
export const HABIT_HISTORY_DAYS=36600;
export type HabitCheckinFact=Pick<CheckinRow,'habitId'|'day'|'amount'|'targetAtRecord'>;
export function habitCycleStats(habit:HabitRow,today:string,records:HabitCheckinFact[]){
 if(!civilDay(today))throw Error('invalid habit statistics day');
 const first=habit.rhythm?.[0]?.from,current=habitRhythmAt(habit,today);
 if(!first||!current)return null;
 if((Date.parse(today)-Date.parse(first))/86400000>=HABIT_HISTORY_DAYS)throw Error('习惯周期历史超过100年读取预算');
 const checked=new Set(records.filter(r=>r.habitId===habit.id&&r.day>=first&&r.day<=today&&r.amount>=(r.targetAtRecord??habit.target)).map(r=>r.day));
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


// The longest comparable statistics range is 90 + 90 civil days.
// Only explicit historical rhythms provide a defensible denominator.
export function habitTrendAccumulator(today:string){
 if(!civilDay(today))throw Error('invalid habit trend day');
 const days=Array.from({length:180},(_,i)=>({date:shiftDay(today,i-179),planned:0,achieved:0}));
 const indices=new Map(days.map((d,i)=>[d.date,i])),masks=new Map<string,Uint8Array>();
 let configured=0,unconfigured=0,unavailable=false;
 return {
  habit(row:HabitRow){
   if(!row.rhythm?.length){unconfigured++;return}
   configured++;
   if(configured*days.length>100000){unavailable=true;masks.clear()}
   if(unavailable)return;
   const mask=new Uint8Array(days.length);
   for(const [i,d] of days.entries()){
    const rhythm=habitRhythmAt(row,d.date);
    if(habitStatus(row,d.date)==='active'&&rhythm?.days.includes(civilWeekday(d.date))){
     mask[i]=1;d.planned++;
    }
   }
   masks.set(row.id,mask);
  },
  achieved(id:string,date:string){
   if(unavailable)return;
   const i=indices.get(date),mask=masks.get(id);
   if(i===undefined||!mask||mask[i]!==1)return;
   mask[i]=2;days[i].achieved++;
  },
  result(){return {configured,unconfigured,days:unavailable?[]:days,unavailable}}
 };
}
