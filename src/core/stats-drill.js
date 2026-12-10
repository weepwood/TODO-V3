import {dayKey,shiftDay,validDate} from './domain.js';
// Local-calendar boundaries, same number of days in each period.
export function activityComparison(today,range,counts){
 if(!validDate(today)||![7,14,30,90].includes(range))return [];
 return Array.from({length:range},(_,i)=>{const date=shiftDay(today,i-range+1),previousDate=shiftDay(date,-range);return {date,previousDate,current:counts[date]||0,previous:counts[previousDate]||0}});
}
export function activityDay(data,date,list='all'){
 if(!validDate(date))return {tasks:[],sessions:[],focusMinutes:0};
 const tasks=data.tasks.filter(t=>!t.deletedAt),byId=new Map(tasks.map(t=>[t.id,t]));
 const dateOf=v=>Number.isFinite(Date.parse(v))?dayKey(new Date(v)):'';
 const completed=tasks.filter(t=>t.status==='completed'&&dateOf(t.completedAt)===date&&(list==='all'||t.listId===list));
 const sessions=data.sessions.filter(s=>s.mode!=='break'&&dateOf(s.startedAt)===date&&(list==='all'||byId.get(s.taskId)?.listId===list));
 return {tasks:completed,sessions:sessions.map(s=>({...s,title:byId.get(s.taskId)?.title||'未绑定或已移除任务',availableTask:byId.has(s.taskId)})),focusMinutes:Math.round(sessions.reduce((n,s)=>n+s.seconds,0)/60)};
}

// Keep exact elapsed seconds for totals; daily rounded values are display only.
export function focusDistribution(data,since,until,list='all'){
 const tasks=new Map(data.tasks.filter(t=>!t.deletedAt).map(t=>[t.id,t.listId]));
 const lists=new Map(data.lists.map(l=>[l.id,{id:l.id,name:l.name,seconds:0,count:0}]));
 const unknown={id:'unknown',name:'未绑定或已移除任务',seconds:0,count:0},daily={};
 let seconds=0,count=0;
 for(const s of data.sessions){
  if(s.mode==='break'||!Number.isFinite(s.seconds)||s.seconds<0||!Number.isFinite(Date.parse(s.startedAt)))continue;
  const date=dayKey(new Date(s.startedAt)),id=tasks.get(s.taskId);
  if(list!=='all'&&id!==list)continue;
  daily[date]=(daily[date]||0)+s.seconds;
  if(date<since||date>until)continue;
  const row=lists.get(id)??unknown;
  row.seconds+=s.seconds;row.count++;seconds+=s.seconds;count++;
 }
 const rows=[...lists.values(),unknown].filter(r=>r.count>0).sort((a,b)=>b.seconds-a.seconds||a.id.localeCompare(b.id));
 return {seconds,count,daily,rows};
}
export function exactFocusComparison(rows,daily,exactMillis=false){
 let current=0,previous=0;const units=s=>exactMillis?Math.round(s*1000):s,minute=exactMillis?60000:60;
 for(const r of rows){current+=units(daily[r.date]||0);previous+=units(daily[r.previousDate]||0)}
 return {current:Math.round(current/minute),previous:Math.round(previous/minute)};
}


// One immutable, list-scoped activity view per published statistics snapshot.
// Keep references to existing rows, never copy full records into each bucket.
// Range and date selection reuse the buckets without reading the source arrays.
export function prepareActivity(data,list='all',exactMillis=false){
 const byId=new Map(),byDay=new Map(),sessionDays=new Map(),counts={},daily={},focusCounts={};
 const labels=new Map(data.lists.map(l=>[l.id,l.name]));
 let pending=0;
 const dateOf=v=>Number.isFinite(Date.parse(v))?dayKey(new Date(v)):'';
 const bucket=(map,date)=>{let b=map.get(date);if(!b){b=[];map.set(date,b)}return b};
 const units=s=>exactMillis?Math.round(s*1000):s,seconds=v=>exactMillis?v/1000:v;
 for(const t of data.tasks){
  if(t.deletedAt)continue;
  byId.set(t.id,t);
  if(list!=='all'&&t.listId!==list)continue;
  if(t.status==='pending')pending++;
  if(t.status==='completed'&&t.completedAt){
   const date=dateOf(t.completedAt);if(!date)continue;
   bucket(byDay,date).push(t);counts[date]=(counts[date]||0)+1;
  }
 }
 // Drill retains the source record order. Valid elapsed facts alone feed
 // charts and totals (same guard as focusDistribution/focusHeatmapCounts).
 const valid=s=>Number.isFinite(s.seconds)&&s.seconds>=0;
 for(const s of data.sessions){
  if(s.mode==='break'||list!=='all'&&byId.get(s.taskId)?.listId!==list)continue;
  const date=dateOf(s.startedAt);if(!date)continue;
  bucket(sessionDays,date).push(s);
  if(valid(s))daily[date]=(daily[date]||0)+units(s.seconds);
 }
 for(const date of Object.keys(daily)){daily[date]=seconds(daily[date]);focusCounts[date]=Math.round(daily[date]/60)}
 return {
  pending,counts,focusCounts,daily,
  day(date){
   if(!validDate(date))return {tasks:[],sessions:[],focusMinutes:0};
   const records=sessionDays.get(date)??[];
   return {tasks:byDay.get(date)??[],sessions:records.map(s=>({...s,title:byId.get(s.taskId)?.title||'未绑定或已移除任务',availableTask:byId.has(s.taskId)})),focusMinutes:Math.round(seconds(records.reduce((n,s)=>n+units(s.seconds),0))/60)};
  },
  range(since,until){
   if(!validDate(since)||!validDate(until)||since>until||Math.round((Date.parse(until)-Date.parse(since))/86400000)>363)throw Error('invalid activity range');
   const completion=new Map(),groups=new Map();let count=0,completed=0,total=0;
   for(let d=since;d<=until;d=shiftDay(d,1)){
    for(const t of byDay.get(d)??[]){completed++;completion.set(t.listId,(completion.get(t.listId)||0)+1)}
    for(const s of sessionDays.get(d)??[]){
     if(!valid(s))continue;
     const id=byId.get(s.taskId)?.listId,key=labels.has(id)?id:'unknown',value=units(s.seconds);
     let r=groups.get(key);if(!r){r={id:key,name:labels.get(key)??'未绑定或已移除任务',seconds:0,count:0};groups.set(key,r)}
     r.seconds+=value;r.count++;total+=value;count++;
    }
    if(d===until)break;
   }
   const rows=[...groups.values()].map(r=>({...r,seconds:seconds(r.seconds)})).sort((a,b)=>b.seconds-a.seconds||a.id.localeCompare(b.id));
   return {completed,completion,investment:{seconds:seconds(total),count,daily,rows}};
  }
 };
}
