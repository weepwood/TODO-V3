export const CALENDAR_LAYERS_KEY='todo-calendar-layers-v1';
export const CALENDAR_LAYERS=[
 ['task','任务安排',true],['period','任务周期',true],['deadline','截止日期',true],['external','外部日程',true],['forecast','重复预测',false],['completed','完成记录',false],['habit','习惯达标',false],['focus','专注记录',false]
];
export function normalizeCalendarLayers(raw){
 return Object.fromEntries(CALENDAR_LAYERS.map(([k,,defaultValue])=>[k,typeof raw?.[k]==='boolean'?raw[k]:defaultValue]));
}
export function readCalendarLayers(storage){try{return normalizeCalendarLayers(JSON.parse(storage.getItem(CALENDAR_LAYERS_KEY)||'{}'))}catch{return normalizeCalendarLayers(null)}}
// Only publish a new preference after the account-scoped storage accepts it.
export function saveCalendarLayers(storage,layers,key,value){
 if(!CALENDAR_LAYERS.some(([id])=>id===key)||typeof value!=='boolean')return null;
 const next=normalizeCalendarLayers({...layers,[key]:value});
 try{storage.setItem(CALENDAR_LAYERS_KEY,JSON.stringify(next));return next}catch{return null}
}
