import {previewCapture} from '../professional-workflow.ts';
export {previewCapture};
export type {CaptureRow} from '../professional-workflow.ts';

import {quickParse} from '../advanced.ts';
// Keep legacy token parsing, with a narrowly scoped Chinese prefix adapter.
// Do not guess time from arbitrary prose or reinterpret words like 明天的计划.
export function parseSingleCapture(text:string,today:string){
 const raw=text.trim();
 const prefix=raw.match(/^(今天|明天|后天)\s*(上午|下午|晚上|中午|凌晨)\s*(\d{1,2})点(半|[0-5]?\d分)?(?:钟)?/);
 let input=raw;
 if(prefix){
  const [,day,period,hour,minute]=prefix,h=Number(hour);
  const m=minute==='半'?30:minute?Number(minute.slice(0,-1)):0;
  const rest=raw.slice(prefix[0].length).trimStart();
  if(h>=1&&h<=12&&!(h===12&&['上午','晚上'].includes(period))&&(period!=='中午'||[11,12,1,2].includes(h))&&!/^(?:[0-9半分]|到|至|—|～|~)/.test(rest)){
   const adjusted=period==='凌晨'||period==='上午'?h%12:period==='中午'&&h>=11?h:h%12+12;
   input=day+' '+String(adjusted).padStart(2,'0')+':'+String(m).padStart(2,'0')+' '+rest;
  }
 }
 return quickParse(input,today);
}
