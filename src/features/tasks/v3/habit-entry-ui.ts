import {HABIT_JOURNAL_LIMIT,habitManualEntries} from '../../../core/v3/contracts.ts';
import type {CheckinRow,Revision,HabitRow,Command} from '../../../core/v3/contracts.ts';
import {newEntityId} from './task-intents.ts';

export const habitLabels={active:'进行中',paused:'已暂停',archived:'已归档'} as const;
export function checkinCommand(row:HabitRow,checkin:CheckinRow|undefined,day:string,amount:number):Command{
 return checkin
  ? {type:'habit.correct',id:checkin.id,baseRevision:checkin.revision,amount}
  : {type:'habit.checkin',id:newEntityId(),habitId:row.id,day,amount,habitRevision:row.revision};
}

export const HABIT_AMOUNT_MAX=1000000000;
export const habitJournalFull=(r?:CheckinRow|null)=>(r?.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT;
// Build once for the visible journal. Keep deleted entries visible and
// distinguish a zero balance from a non-manual entry.
export function habitEntryIndex(row:CheckinRow){
 const manual=row.journal?habitManualEntries(row.journal):null;
 const full=habitJournalFull(row),total=row.amount;
 return (entry:Revision)=>{
  const previous=manual?.get(entry);
  if(previous===undefined)return null;
  const bounds=previous===0||full?null:{
   min:Math.max(0,previous-total),max:Math.min(HABIT_AMOUNT_MAX,previous+HABIT_AMOUNT_MAX-total),previous
  };
  return {amount:previous,bounds};
 };
}
export function habitEntryBounds(row:CheckinRow,entry:Revision){
 return habitEntryIndex(row)(entry)?.bounds??null;
}
export function habitCreditIssue(row:CheckinRow|null|undefined,minutes:number){
 if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return '有效专注须为1至1440分钟';
 if(habitJournalFull(row))return '当日流水已达上限，可仅保存专注';
 if(minutes>HABIT_AMOUNT_MAX-(row?.amount??0))return '当日数量将超过上限，可仅保存专注';
 return '';
}
