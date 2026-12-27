import {previewCapture} from '../professional-workflow.ts';
export {previewCapture};
export type {CaptureRow} from '../professional-workflow.ts';

import {quickParse} from '../advanced.ts';
// Only accept clock numerals inside the bounded day + period prefix.
// A partial match must never strip the hour from a range or invalid minute.
function clockNumber(token:string){
 if(/^\d{1,2}$/.test(token))return Number(token);
 const digit=(s:string)=>'零一二三四五六七八九'.indexOf(s);
 if(token==='两')return 2;
 if(/^零?[一二三四五六七八九]$/.test(token))return digit(token.slice(-1));
 const tens=token.match(/^([二三四五]?)十([一二三四五六七八九]?)$/);
 return tens?(tens[1]?digit(tens[1]):1)*10+(tens[2]?digit(tens[2]):0):NaN;
}
// Keep legacy token parsing, with a narrowly scoped Chinese prefix adapter.
// Do not guess time from arbitrary prose or reinterpret words like 明天的计划.
export function parseCaptureParts(text:string,today:string,clockDay=today){
 const raw=text.trim();
 const prefix=raw.match(/^(今天|明天|后天)\s*(上午|下午|晚上|中午|凌晨)\s*(\d{1,2}|[一二两三四五六七八九十]{1,2})点(半|(?:[0-5]?\d|[零一二三四五六七八九十]{1,3})分)?(?:钟)?/);
 let input=raw;
 if(prefix){
  const [,day,period,hour,minute]=prefix,h=clockNumber(hour);
  const m=minute==='半'?30:minute?clockNumber(minute.slice(0,-1)):0;
  const rest=raw.slice(prefix[0].length).trimStart();
  if(h>=1&&h<=12&&m>=0&&m<60&&!(h===12&&['上午','晚上'].includes(period))&&(period!=='中午'||[11,12,1,2].includes(h))&&!/^(?:[0-9零一二两三四五六七八九十半分刻]|到|至|—|～|~)/.test(rest)){
   const adjusted=period==='凌晨'||period==='上午'?h%12:period==='中午'&&h>=11?h:h%12+12;
   input=day+' '+String(adjusted).padStart(2,'0')+':'+String(m).padStart(2,'0')+' '+rest;
  }
 }
 // Let the existing parser extract an explicit date first. A bare time
 // can then follow the chosen day, including when that day changes later.
 const tokens=quickParse(input,today,'');
 const usesClockDay=!!tokens.time&&!tokens.date;
 return {parsed:usesClockDay?{...tokens,date:clockDay}:tokens,usesClockDay};
}
export function parseSingleCapture(text:string,today:string,clockDay=today){
 return parseCaptureParts(text,today,clockDay).parsed;
}
