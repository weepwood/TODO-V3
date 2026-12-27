import {canonical,habitCanRecord,habitRecordTarget,nextCounter} from '../../../core/v3/contracts.ts';
import type {CheckinRow,Command,Cursor,HabitRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {checkinCommand,habitJournalFull} from '../../tasks/v3/habit-entry-ui.ts';

export type HabitDay={row:HabitRow;day:string;checkin?:CheckinRow;version:Cursor};
export type HabitChange={base:HabitDay;command:Command;total:number};
type Week=Awaited<ReturnType<V3Application['habitPage']>>;

export function habitRows(page:Week,day:string){
 const entries=new Map(page.habitWeek.filter(e=>e.day===day).map(e=>[e.habitId,e]));
 return page.rows.map(row=>{
  const checkin=entries.get(row.id),amount=checkin?.amount??0,target=habitRecordTarget(row,day,checkin);
  const active=habitCanRecord(row,day);
  return {row,day,checkin,version:page.viewVersion,amount,target,active,done:amount>=target,
   editable:(active||!!checkin)&&!habitJournalFull(checkin)};
 });
}

export function changeHabit(base:HabitDay,value:number,add:boolean):HabitChange{
 const {row,day,checkin}=base;
 const command:Command=add&&checkin
  ? {type:'habit.increment',id:checkin.id,baseRevision:checkin.revision,delta:value}
  : checkinCommand(row,checkin,day,value);
 return {base,command,total:add?(checkin?.amount??0)+value:value};
}

export function sameHabitDay(a:HabitDay,b:HabitDay){
 return canonical([a.day,a.row,a.checkin??null])===canonical([b.day,b.row,b.checkin??null]);
}

// Use the original record ID and expected revision to reconcile interrupted
// saves. Never repeat a relative increment just because a reply is missing.
export async function checkHabitChange(app:V3Application,{base,command,total}:HabitChange){
 const actual=await app.find(command.id);
 if(!actual&&!base.checkin)return 'absent';
 if(actual?.kind!=='checkin'||actual.day!==base.day||actual.habitId!==base.row.id)return 'changed';
 if(base.checkin&&canonical(actual)===canonical(base.checkin))return 'absent';
 const revision=base.checkin?nextCounter(base.checkin.revision,'revision'):'1';
 return actual.amount===total&&actual.revision===revision?'matches':'changed';
}

export async function currentHabitDay(app:V3Application,base:HabitDay){
 const version=await app.catalogVersion();
 if(base.version===version)return base;
 const data=await app.habitMonth(base.row.id,base.day.slice(0,7),version);
 if(data.status!=='ok')throw Error('view-changed');
 return {row:data.habit,day:base.day,checkin:data.records.find(r=>r.day===base.day),version};
}
