import {shiftDay,validDate} from './domain.js';
import {validTaskPeriod,changeTaskPeriod} from './task-period.ts';
import {sameRecord} from './record-equality.ts';
export const timelinePeriodEditable=t=>!!t&&t.status==='pending'&&!t.deletedAt&&!t.planLocked;
export const timelinePeriodSnapshot=t=>({period:t.taskPeriod??null,date:t.date,...(t.periodFence?{fence:t.periodFence}:{})});
export function timelinePeriodProposal(period,mode,delta){
 if(!period||!validTaskPeriod(period)||!['move','start','end'].includes(mode)||!Number.isInteger(delta)||Math.abs(delta)>3660)return null;
 const next={start:mode==='end'?period.start:shiftDay(period.start,delta),end:mode==='start'?period.end:shiftDay(period.end,delta)};
 return validTaskPeriod(next)?next:null;
}
export const timelinePeriodDraft=(t,today)=>t.taskPeriod||{start:validDate(t.date)?t.date:today,end:validDate(t.date)?t.date:today};
export function applyTimelinePeriod(s,id,period,expected){
 const t=s.tasks.find(t=>t.id===id);
 if(!timelinePeriodEditable(t)||!period||!validTaskPeriod(period)||!sameRecord(timelinePeriodSnapshot(t),expected))return s;
 return changeTaskPeriod(s,id,{period,expected:expected.period});
}
