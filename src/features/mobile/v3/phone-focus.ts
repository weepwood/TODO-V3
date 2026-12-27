import {focusActiveMs,focusTargetValid,type FocusRow} from '../../../core/v3/contracts.ts';

export function focusMinutes(text:string){
 const n=Number(text);
 return /^\d+$/.test(text)&&focusTargetValid(n)?n:null;
}

export function clockText(seconds:number){
 const part=(n:number)=>String(n).padStart(2,'0');
 return (seconds>=3600?part(Math.floor(seconds/3600))+':':'')+part(Math.floor(seconds/60)%60)+':'+part(seconds%60);
}

export function timerPresentation(timer:FocusRow,now:number){
 const active=focusActiveMs(timer,now);
 const target=timer.targetMinutes?timer.targetMinutes*60000:null;
 const paused=!!timer.clock?.pausedAt;
 const reached=target!==null&&active>=target;
 const seconds=target===null?Math.floor(active/1000):Math.max(0,Math.ceil((target-active)/1000));
 const label=paused?'已暂停':reached?(timer.cycle&&active-target<=60000?'等待周期确认':'已达到目标'):
  timer.cycle?.phase==='break'?'休息中':'专注中';
 return {active,paused,seconds,label,canFinish:active>=60000&&active<=86400000,
  progress:target===null?null:Math.min(1,active/target)};
}
