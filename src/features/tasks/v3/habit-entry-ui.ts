import {HABIT_JOURNAL_LIMIT,habitManualEntries} from '../../../core/v3/contracts.ts';
import type {CheckinRow,Revision} from '../../../core/v3/contracts.ts';
export const HABIT_AMOUNT_MAX=1000000000;
export const habitJournalFull=(r?:CheckinRow|null)=>(r?.journal?.entries.length??0)>=HABIT_JOURNAL_LIMIT;
export function habitEntryBounds(row:CheckinRow,entry:Revision){
 const previous=row.journal?habitManualEntries(row.journal).get(entry):undefined;
 if(!previous||habitJournalFull(row))return null;
 return {min:Math.max(0,previous-row.amount),max:Math.min(HABIT_AMOUNT_MAX,previous+HABIT_AMOUNT_MAX-row.amount),previous};
}
export function habitCreditIssue(row:CheckinRow|null|undefined,minutes:number){
 if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return '有效专注须为1至1440分钟';
 if(habitJournalFull(row))return '当日流水已达上限，可仅保存专注';
 if(minutes>HABIT_AMOUNT_MAX-(row?.amount??0))return '当日数量将超过上限，可仅保存专注';
 return '';
}
