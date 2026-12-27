import {dayKey,shiftDay,validDate,civilWeekday} from './civil-date.ts';
import {deadlineEnd,validDeadline} from './deadline.ts';
const q=(sorted,p)=>{const i=(sorted.length-1)*p,lo=Math.floor(i);return sorted[lo]+(sorted[Math.ceil(i)]-sorted[lo])*(i-lo)};
const round=n=>Math.round(n*10)/10;
export function durationSamples(data,today,list='all'){
 if(!validDate(today))return [];
 const since=shiftDay(today,-179),eligible=new Map();
 for(const t of data.tasks){
  if(t.deletedAt||t.status!=='completed'||list!=='all'&&t.listId!==list||!Number.isFinite(t.duration)||t.duration<=0)continue;
  const completedAt=Date.parse(t.completedAt);
  if(!Number.isFinite(completedAt))continue;
  const date=dayKey(new Date(t.completedAt));
  if(date>=since&&date<=today)eligible.set(t.id,{id:t.id,date,completedAt,estimate:t.duration,actual:0,intervals:[]});
 }
 // V3 provides the true wall-clock end and effective active seconds. Do not
 // infer pause placement or treat start + active seconds as the real end.
 for(const s of data.forecastSessions??data.sessions){
  const t=eligible.get(s.taskId);
  if(!t||!['focus','stopwatch'].includes(s.mode)||!Number.isFinite(s.seconds)||s.seconds<=0)continue;
  const start=Date.parse(s.startedAt);
  if(!Number.isFinite(start))continue;
  const explicit=Object.hasOwn(s,'endedAt'),active=explicit?Math.round(s.seconds*1000):s.seconds*1000,end=explicit?Date.parse(s.endedAt):start+active;
  if(!Number.isFinite(end)||end<=start||active<=0||active>end-start||end>t.completedAt)continue;
  t.intervals.push([start,end,active]);
 }
 return [...eligible.values()].flatMap(({intervals,...t})=>{
  intervals.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let end=-Infinity;
  // Overlapping session records cannot safely identify elapsed focus time.
  for(const [a,b,active] of intervals){if(a<end)return [];end=b;t.actual+=active/60000}
  return t.actual>0&&Number.isFinite(t.actual)?[{...t,firstFocus:intervals[0][0]}]:[];
 }).sort((a,b)=>a.completedAt-b.completedAt||a.id.localeCompare(b.id));
}
export function frozenDurationSamples(data,samples){
 const byTaskDay=new Map((data.frozenEstimates??[]).map(b=>[b.id+':'+b.date,b]));
 return samples.flatMap(s=>{
  const b=byTaskDay.get(s.id+':'+s.date),at=b?Date.parse(b.capturedAt):NaN;
  return b&&Number.isFinite(at)&&at<=s.firstFocus&&Number.isFinite(b.estimate)&&b.estimate>0?[{...s,estimate:b.estimate}]:[];
 });
}
const historyLimit=500,backtestLimit=200,minSamples=10;
function ratioDistribution(samples,end){
 if(end<minSamples)return null;
 // Apply the history cap before excluding unusable ratios.
 const ratios=samples.slice(Math.max(0,end-historyLimit),end).map(s=>s.actual/s.estimate)
  .filter(v=>Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
 if(ratios.length<minSamples)return null;
 return {count:ratios.length,median:q(ratios,.5),low:q(ratios,.1),high:q(ratios,.9)};
}
function predict(ratios,estimate){
 if(!ratios)return null;
 return {count:ratios.count,median:round(estimate*ratios.median),low:round(estimate*ratios.low),high:round(estimate*ratios.high)};
}
export function durationForecast(samples,estimate){
 if(!Number.isFinite(estimate)||estimate<=0)return null;
 return predict(ratioDistribution(samples,samples.length),estimate);
}
function priorDayEnd(samples,i){
 const date=samples[i].date;
 let lo=0,hi=i;
 while(lo<hi){
  const mid=(lo+hi)>>1;
  if(samples[mid].date<date)lo=mid+1;
  else hi=mid;
 }
 return lo;
}
export function durationDiagnostics(samples){
 const errors=[],weeks=[];
 let lastDate,monday;
 for(const s of samples){
  const {actual,estimate}=s;
  errors.push(Math.abs(actual-estimate));
  if(lastDate!==s.date){
   monday=shiftDay(s.date,-((civilWeekday(s.date)+6)%7));
   lastDate=s.date;
  }
  let row=weeks.at(-1);
  if(!row||row.week!==monday){
   row={week:monday,count:0,estimated:0,actual:0};
   weeks.push(row);
  }
  row.count++;
  row.estimated+=estimate;
  row.actual+=actual;
 }
 errors.sort((a,b)=>a-b);
 // Use only earlier completion days. Rows with the same cutoff share
 // unrounded quantiles, but each prediction uses its own estimate.
 let evaluated=0,covered=0,modelError=0,baselineError=0;
 let cutoff=-1,ratios=null;
 for(let i=Math.max(0,samples.length-backtestLimit);i<samples.length;i++){
  const s=samples[i];
  if(!Number.isFinite(s.estimate)||s.estimate<=0)continue;
  const end=priorDayEnd(samples,i);
  if(end!==cutoff){
   cutoff=end;
   ratios=ratioDistribution(samples,end);
  }
  const f=predict(ratios,s.estimate);
  if(!f)continue;
  evaluated++;
  covered+=Number(s.actual>=f.low&&s.actual<=f.high);
  modelError+=Math.abs(s.actual-f.median);
  baselineError+=Math.abs(s.actual-s.estimate);
 }
 return {
  count:samples.length,medianError:errors.length?round(q(errors,.5)):null,
  weeks:weeks.map(w=>({...w,estimated:round(w.estimated),actual:round(w.actual)})),
  evaluated,coverage:evaluated?round(100*covered/evaluated):null,
  mae:evaluated?round(modelError/evaluated):null,baselineMae:evaluated?round(baselineError/evaluated):null
 };
}

// Reconstruct pre-first-recorded-focus estimates only from retained, coherent
// task-owned activity. This does not certify absence of unrecorded work or edits.
export function planningEvidence(data,today,list='all',samples=durationSamples(data,today,list)){
 const byId=new Map(data.tasks.map(t=>[t.id,t])),traced=[];let deadlineTotal=0,deadlineMet=0,adjustmentRecords=0,adjustmentTasks=0;
 const normalize=(field,value)=>field==='duration'&&typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):field==='deadline'&&value==='未设置'?'':value;
 for(const s of samples){
  const t=byId.get(s.id),logs=(t?.activity||[]).filter(e=>e.taskId===undefined||e.taskId===s.id).slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||b.id.localeCompare(a.id));
  if(!logs.some(e=>e.kind==='created'&&e.at===t.createdAt&&Date.parse(e.at)<=s.firstFocus)||!logs.some(e=>e.kind==='completed'&&Date.parse(e.at)===s.completedAt)||logs.some(e=>['restored','reopened','generated'].includes(e.kind)))continue;
  let estimate=t.duration,deadline=t.deadline||'',valid=true;
  const edits=new Set();
  for(const e of logs){
   const at=Date.parse(e.at);if(!Number.isFinite(at)){valid=false;break}
   if(at===s.firstFocus&&e.changes?.some(c=>['duration','deadline'].includes(c.field))){valid=false;break}
   if(at<=s.firstFocus)continue;
   for(const c of e.changes||[]){
    if(c.field==='duration'){const before=normalize(c.field,c.before),after=normalize(c.field,c.after);if(after!==estimate||!Number.isFinite(before)||before<=0||before>1440){valid=false;break}estimate=before}
    if(c.field==='deadline'){const before=normalize(c.field,c.before),after=normalize(c.field,c.after);if(after!==deadline||!validDeadline(before)||typeof before!=='string'){valid=false;break}deadline=before}
    if(at<=s.completedAt&&['manual','bulk'].includes(e.source)&&['date','time','planMinutes','planSegments'].includes(c.field))edits.add(e.operation||e.id);
   }
   if(!valid)break;
  }
  if(!valid)continue;
  traced.push({...s,estimate});const end=deadlineEnd(deadline);if(end!==null){deadlineTotal++;deadlineMet+=Number(s.completedAt<=end)}
  adjustmentRecords+=edits.size;adjustmentTasks+=Number(edits.size>0);
 }
 return {samples:traced,count:traced.length,deadlineTotal,deadlineMet,adjustmentRecords,adjustmentTasks};
}
