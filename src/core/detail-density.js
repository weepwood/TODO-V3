// Device-local display preferences, not task data or activity events.
export const DETAIL_DENSITY_KEY='todo-detail-density-v1';
export const DETAIL_ORDER_KEY='todo-detail-order-v1';
export const DETAIL_SECTION_IDS=['plan','organization','notes','checklist','children','relations','resources','activity'];
export const DENSITY_MODES=['full','title'];
export function normalizeDetailDensity(value){
 // Old summary preference becomes folded rather than silently expanding.
 return Object.fromEntries(DETAIL_SECTION_IDS.filter(id=>['summary','title','full'].includes(value?.[id])).map(id=>[id,value[id]==='full'?'full':'title']));
}
export function readDetailDensity(storage){
 try{const raw=JSON.parse(storage.getItem(DETAIL_DENSITY_KEY)||'null');if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};const normalized=normalizeDetailDensity(raw);return raw.version===2?normalized:Object.fromEntries(DETAIL_SECTION_IDS.map(id=>[id,normalized[id]||'full']))}catch{return {}}
}
export function nextDetailDensity(mode){return mode==='full'?'title':'full'}
export function setDetailDensity(state,id,mode){
 if(!DETAIL_SECTION_IDS.includes(id)||!DENSITY_MODES.includes(mode))return state;
 return normalizeDetailDensity({...state,[id]:mode});
}
export function normalizeDetailOrder(value){
 const known=Array.isArray(value)?[...new Set(value.filter(id=>DETAIL_SECTION_IDS.includes(id)))]:[];
 return [...known,...DETAIL_SECTION_IDS.filter(id=>!known.includes(id))];
}
export function readDetailOrder(storage,fallback=DETAIL_SECTION_IDS){
 try{const raw=JSON.parse(storage.getItem(DETAIL_ORDER_KEY)||'null');return normalizeDetailOrder(Array.isArray(raw)&&raw.length?raw:fallback)}catch{return normalizeDetailOrder(fallback)}
}
export function moveDetailSection(order,active,over){
 const from=order.indexOf(active),to=order.indexOf(over);
 if(from<0||to<0||from===to)return order;
 const next=order.slice();next.splice(to,0,next.splice(from,1)[0]);return next;
}

// Defaults are computed once per selected task; manual preferences always win.
export function suggestedDetailDensity({childCount=0,hasRelations=false,hasLinks=false,hasSeries=false}={}){
 return {children:childCount?'full':'title',relations:hasRelations?'full':'title',resources:hasLinks?'full':'title',activity:hasSeries?'full':'title'};
}
export function advancedPlanSummary(task,{showTaskPeriods=false}={}){
 const rows=[];
 if(showTaskPeriods&&task.taskPeriod)rows.push('已设周期');
 if(task.planMinutes!=null&&task.planMinutes!==task.duration)rows.push('占位 '+task.planMinutes+' 分钟');
 if(task.planLocked)rows.push('时间块已锁定');
 if(task.points)rows.push('积分 '+task.points+' 分');
 if(task.planSegments?.length)rows.push(task.planSegments.length+' 个补充段');
 return rows;
}
