import {validDate,validTime,shiftDay,civilWeekday} from '../civil-date.ts';
import {exact} from './primitives.ts';
export type FixedFrequency='daily'|'weekly'|'monthly'|'completion'|'workdays'|'weekdays'|'monthly-rule';
export type MonthlyPattern={mode:'last-day';ordinal:number}|{mode:'weekday';ordinal:number;weekday:number};
export type RecurrenceOptions={weekdays:number[];monthlyRule:MonthlyPattern|null;automatic:boolean;miss:'keep'|'skip';timeZone:string;reset:string;excludedDays:string[]};
export type FixedRule={frequency:FixedFrequency;interval:number;startsOn:string;endsOn:string|null;options?:RecurrenceOptions};
export const civilDay=(v:unknown):v is string=>validDate(v);
export const defaultRecurrenceOptions=(timeZone='UTC'):RecurrenceOptions=>({weekdays:[],monthlyRule:null,automatic:false,miss:'keep',timeZone,reset:'00:00',excludedDays:[]});
function integer(v:unknown,min:number,max:number):v is number{return typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max}
export function validRecurrenceOptions(freq:FixedFrequency,v:unknown):v is RecurrenceOptions{
 if(!exact(v,['weekdays','monthlyRule','automatic','miss','timeZone','reset','excludedDays']))return false;
 if(typeof v.automatic!=='boolean'||!['keep','skip'].includes(v.miss as string)||typeof v.timeZone!=='string'||v.timeZone.length>100||!(v.timeZone==='UTC'||/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+$/.test(v.timeZone))||!validTime(v.reset))return false;
 try{new Intl.DateTimeFormat('en',{timeZone:v.timeZone})}catch{return false}
 if(!Array.isArray(v.weekdays)||v.weekdays.some(n=>!integer(n,0,6))||new Set(v.weekdays).size!==v.weekdays.length||(freq==='weekdays'?v.weekdays.length===0:v.weekdays.length!==0))return false;
 if(!Array.isArray(v.excludedDays)||v.excludedDays.length>100||!v.excludedDays.every(civilDay)||new Set(v.excludedDays).size!==v.excludedDays.length)return false;
 if(freq==='completion'&&(v.excludedDays.length!==0||v.miss!=='keep'))return false;
 const m=v.monthlyRule;
 if(freq!=='monthly-rule')return m===null;
 return exact(m,['mode','ordinal'])&&m.mode==='last-day'&&integer(m.ordinal,1,31)||exact(m,['mode','ordinal','weekday'])&&m.mode==='weekday'&&integer(m.ordinal,1,5)&&integer(m.weekday,0,6);
}
export function validRule(v:FixedRule):boolean{
 return ['daily','weekly','monthly','completion','workdays','weekdays','monthly-rule'].includes(v.frequency)&&integer(v.interval,1,365)&&civilDay(v.startsOn)&&(v.endsOn===null||civilDay(v.endsOn)&&v.endsOn>=v.startsOn)&&(Object.hasOwn(v,'options')?validRecurrenceOptions(v.frequency,v.options):!['weekdays','monthly-rule'].includes(v.frequency));
}
/** Calendar rules use a civil-date lattice anchored to the original start,
 * with Monday-based week intervals for selected weekdays. Invalid ordinal
 * dates skip that month, never silently clamp a complex monthly rule. */
export function occursOn(rule:FixedRule,day:string):boolean{
 return validRule(rule)&&occursOnValidated(rule,day);
}
// Read-only range projections can validate a rule once instead of rebuilding
// its time-zone validator for every day. The snapshot is isolated from callers.
export function occurrenceMatcher(rule:FixedRule):(day:string)=>boolean{
 const snapshot=structuredClone(rule),valid=validRule(snapshot);
 return day=>valid&&occursOnValidated(snapshot,day);
}
function occursOnValidated(rule:FixedRule,day:string):boolean{
 if(!civilDay(day)||day<rule.startsOn||rule.endsOn!==null&&day>rule.endsOn||rule.options?.excludedDays.includes(day))return false;
 const [y,m,d]=day.split('-').map(Number),[sy,sm,sd]=rule.startsOn.split('-').map(Number);
 if(rule.frequency==='completion')return day===rule.startsOn;
 if(rule.frequency==='monthly'||rule.frequency==='monthly-rule'){
  const months=(y-sy)*12+m-sm,last=new Date(Date.UTC(y,m,0)).getUTCDate();
  if(months%rule.interval!==0)return false;
  if(rule.frequency==='monthly')return d===Math.min(sd,last);
  const p=rule.options!.monthlyRule!;
  const wanted=p.mode==='last-day'?last-p.ordinal+1:1+(p.weekday-new Date(Date.UTC(y,m-1,1)).getUTCDay()+7)%7+(p.ordinal-1)*7;
  return d===wanted;
 }
 const days=(Date.parse(day+'T00:00:00Z')-Date.parse(rule.startsOn+'T00:00:00Z'))/86400000;
 if(rule.frequency==='workdays'||rule.frequency==='weekdays'){
  const week=Math.floor((days+(civilWeekday(rule.startsOn)+6)%7)/7),wd=civilWeekday(day);
  return week%rule.interval===0&&(rule.frequency==='workdays'?wd>=1&&wd<=5:rule.options!.weekdays.includes(wd));
 }
 return days%(rule.interval*(rule.frequency==='weekly'?7:1))===0;
}
// Compare wall-clock labels, not elapsed UTC hours: DST gaps and folds
// must not shift the configured civil reset time.
export function effectiveRecurrenceDay(now:Date,options:Pick<RecurrenceOptions,'timeZone'|'reset'>):string{
 if(!validTime(options.reset)||!Number.isFinite(now.getTime()))throw Error('invalid recurrence clock');
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:options.timeZone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 const p=Object.fromEntries(fmt.formatToParts(now).map(x=>[x.type,x.value]));
 const day=p.year+'-'+p.month+'-'+p.day;
 return p.hour+':'+p.minute<options.reset?shiftDay(day,-1):day;
}
export function nextCompletionDay(rule:FixedRule,completedOn:string):string|null{
 if(rule.frequency!=='completion'||!validRule(rule)||!civilDay(completedOn))throw Error('invalid completion rule');
 const day=shiftDay(completedOn,rule.interval);
 return civilDay(day)&&(rule.endsOn===null||day<=rule.endsOn)?day:null;
}
