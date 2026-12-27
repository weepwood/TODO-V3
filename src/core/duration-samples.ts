import {dayKey,shiftDay} from './civil-date.ts';

export type DurationSample<Id extends string=string>={
 id:Id;date:string;completedAt:number;estimate:number;actual:number;firstFocus:number;
};
type Session<Id>={taskId:Id|null;mode:string;startedAt:string;endedAt?:string|null;seconds:number};
type Interval=[start:number,end:number,active:number];
type Candidate<Id>={id:Id;date:string;completedAt:number;estimate:number;intervals:Interval[]};

// Both full statistics and project delivery visit tasks before sessions.
// Keep only the timing facts needed for the last 180 civil dates.
export function durationSampleAccumulator<Id extends string>(today:string){
 const since=shiftDay(today,-179),eligible=new Map<Id,Candidate<Id>>();
 function completed(id:Id,completedAt:number,estimate:number){
  if(!Number.isFinite(completedAt)||!Number.isFinite(estimate)||estimate<=0)return;
  const date=dayKey(new Date(completedAt));
  if(date>=since&&date<=today)eligible.set(id,{id,date,completedAt,estimate,intervals:[]});
 }
 function session(s:Session<Id>){
  const t=s.taskId===null?undefined:eligible.get(s.taskId);
  if(!t||s.mode!=='focus'&&s.mode!=='stopwatch'||!Number.isFinite(s.seconds)||s.seconds<=0)return;
  const start=Date.parse(s.startedAt);
  if(!Number.isFinite(start))return;
  // A paused session's active time cannot tell us its wall-clock end.
  // Older records without an end retain their original inferred interval.
  const explicit=Object.hasOwn(s,'endedAt'),active=explicit?Math.round(s.seconds*1000):s.seconds*1000;
  const end=explicit?Date.parse(s.endedAt??''):start+active;
  if(!Number.isFinite(end)||end<=start||active<=0||active>end-start||end>t.completedAt)return;
  t.intervals.push([start,end,active]);
 }
 function result(){
  const samples:DurationSample<Id>[]=[];
  for(const {id,date,completedAt,estimate,intervals} of eligible.values()){
   if(!intervals.length)continue;
   intervals.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
   let end=-Infinity,actual=0;
   for(const [a,b,active] of intervals){
    // Overlapping intervals make the whole task's elapsed effort ambiguous.
    if(a<end){actual=0;break}
    end=b;actual+=active/60000;
   }
   if(actual>0&&Number.isFinite(actual))samples.push({id,date,completedAt,estimate,actual,firstFocus:intervals[0][0]});
  }
  return samples.sort((a,b)=>a.completedAt-b.completedAt||a.id.localeCompare(b.id));
 }
 return {completed,session,hasTask:(id:Id)=>eligible.has(id),result};
}
