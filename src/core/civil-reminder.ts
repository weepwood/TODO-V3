import {dayKey,validDate,validTime} from './civil-date.ts';
// Shared pure local-civil reminder offset; no workspace or storage dependency.
export function reminderBefore(date:unknown,time:unknown,minutes:unknown):string{
 if(typeof date!=='string'||typeof time!=='string'||typeof minutes!=='number'||!validDate(date)||!validTime(time)||!Number.isInteger(minutes)||minutes<0)return '';
 const d=new Date(date+'T'+time);if(!Number.isFinite(d.getTime()))return '';
 if(dayKey(d)!==date||String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')!==time)return '';
 d.setTime(d.getTime()-minutes*60000);const key=dayKey(d);
 return validDate(key)?key+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):'';
}
