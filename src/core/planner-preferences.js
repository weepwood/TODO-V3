// Pure preference helpers. Storage is explicitly injected by the workspace.
export function validWorkHours(start,end){return /^([01]\d|2[0-3]):[0-5]\d$/.test(start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(end)&&start<end}
export const PLANNER_PREFS_KEY='todo-planner-preferences-v1';
export function normalizePlannerPreferences(value){
 const start=value?.workStart,end=value?.workEnd;
 return {workStart:validWorkHours(start,end)?start:'09:00',workEnd:validWorkHours(start,end)?end:'18:00',allHours:value?.allHours===true,visual:value?.visual!==false,hourHeight:[56,80,112].includes(value?.hourHeight)?value.hourHeight:56};
}
export function readPlannerPreferences(storage){try{return normalizePlannerPreferences(JSON.parse(storage?.getItem(PLANNER_PREFS_KEY)||'{}'))}catch{return normalizePlannerPreferences({})}}
export const WORK_HOURS_KEY='todo-work-hours-presets-v1';
export function readWorkHours(storage){
 const raw=storage.getItem(WORK_HOURS_KEY);if(raw===null)return [];
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>20||new Set(rows.map(r=>r.name)).size!==rows.length||!rows.every(r=>typeof r.name==='string'&&r.name.trim()&&r.name.length<=40&&validWorkHours(r.start,r.end)))throw Error('工作时段模板损坏，原数据保留');
 return rows;
}
export function saveWorkHours(storage,name,start,end){
 name=name.trim();if(!name||name.length>40||!validWorkHours(start,end))throw Error('模板名称或时段无效');
 const rows=readWorkHours(storage);if(rows.some(r=>r.name===name))throw Error('模板名称已存在');if(rows.length>=20)throw Error('最多20份模板');
 const next=[...rows,{name,start,end}];storage.setItem(WORK_HOURS_KEY,JSON.stringify(next));return next;
}
export function deleteWorkHours(storage,name){const next=readWorkHours(storage).filter(r=>r.name!==name);storage.setItem(WORK_HOURS_KEY,JSON.stringify(next));return next}

// Preserve the previous preference when a save fails; hosts publish the
// returned normalized value only after the injected storage accepts it.
export function writePlannerPreferences(storage,value){
 if(!validWorkHours(value.workStart,value.workEnd))throw Error('工作结束时间须晚于开始时间');
 const next=normalizePlannerPreferences(value);
 storage.setItem(PLANNER_PREFS_KEY,JSON.stringify(next));return next;
}
/** @param {ReturnType<typeof readPlannerPreferences>} prefs
 * @param {readonly {time:string,endTime:string}[]} segments */
export function plannerVisibleHours(prefs,segments){
 if(prefs.allHours)return {start:0,end:24};
 const hour=s=>Number(s.slice(0,2)),endHour=s=>hour(s)+(s.endsWith(':00')?0:1);
 return {start:segments.reduce((n,t)=>Math.min(n,hour(t.time)),Math.min(8,hour(prefs.workStart))),end:Math.min(24,segments.reduce((n,t)=>Math.max(n,endHour(t.endTime)),Math.max(20,endHour(prefs.workEnd))))};
}
