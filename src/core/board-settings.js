// Shared, UI-only board preference normalization and persistence via an injected preference port.
export const BOARD_PREFS_KEY='todo-board-preferences-v1';
export const BOARD_GROUPS=[['status','任务状态'],['priority','优先级'],['list','所属清单'],['tag','标签'],['field','自定义属性']];
export const BOARD_FIELDS=[['date','计划日期'],['list','所属清单'],['points','积分'],['deadline','截止期限'],['duration','预计工时'],['period','任务周期'],['progress','任务进度']];
export function normalizeBoardPreferences(raw){
 return {sort:['deadlineRisk','remainingEffort'].includes(raw?.sort)?raw.sort:'manual',statusList:typeof raw?.statusList==='string'?raw.statusList.slice(0,200):'',customColumns:normalizeBoardColumns(raw?.customColumns),wipLimit:Number.isInteger(raw?.wipLimit)&&raw.wipLimit>=0&&raw.wipLimit<=100?raw.wipLimit:0,fieldList:typeof raw?.fieldList==='string'?raw.fieldList.slice(0,200):'',fieldId:typeof raw?.fieldId==='string'?raw.fieldId.slice(0,100):'',group:BOARD_GROUPS.some(([k])=>k===raw?.group)?raw.group:'status',fields:Array.isArray(raw?.fields)?BOARD_FIELDS.map(([k])=>k).filter(k=>raw.fields.includes(k)):['date','list','points','progress']};
}
export function readBoardPreferences(storage){return readBoardState(storage).prefs}
export const MAX_BOARD_PRESETS=20,MAX_BOARD_COLUMNS=3;
const cleanName=name=>typeof name==='string'?name.trim():'';
const validName=name=>!!name&&name.length<=40;
export const columnKey=c=>JSON.stringify([c.listId,c.fieldId]);
export function normalizeBoardColumns(raw){
 const rows=[],seen=new Set();
 for(const c of Array.isArray(raw)?raw:[]){
  if(!c||typeof c.listId!=='string'||!c.listId||c.listId.length>200||typeof c.fieldId!=='string'||!c.fieldId.startsWith('field:')||c.fieldId.length>100||seen.has(columnKey(c)))continue;
  seen.add(columnKey(c));rows.push({listId:c.listId,fieldId:c.fieldId});if(rows.length>=MAX_BOARD_COLUMNS)break;
 }
 return rows;
}
export function normalizeBoardPresets(raw){
 const rows=[],ids=new Set(),names=new Set();
 for(const p of Array.isArray(raw)?raw:[]){
  const name=cleanName(p?.name);
  if(!p||typeof p.id!=='string'||!p.id||p.id.length>100||!validName(name)||ids.has(p.id)||names.has(name)||!p.prefs||typeof p.prefs!=='object')continue;
  ids.add(p.id);names.add(name);rows.push({id:p.id,name,prefs:normalizeBoardPreferences(p.prefs)});if(rows.length>=MAX_BOARD_PRESETS)break;
 }
 return rows;
}
export function readBoardState(storage){
 try{const raw=JSON.parse(storage.getItem(BOARD_PREFS_KEY)||'{}');return {prefs:normalizeBoardPreferences(raw),presets:normalizeBoardPresets(raw?.presets)}}catch{return {prefs:normalizeBoardPreferences(null),presets:[]}}
}
export function writeBoardState(storage,state){
 storage.setItem(BOARD_PREFS_KEY,JSON.stringify({...normalizeBoardPreferences(state.prefs),presets:normalizeBoardPresets(state.presets)}));
}
export function saveBoardPreset(rows,preset){
 if(!preset||typeof preset.id!=='string'||!preset.id||preset.id.length>100||!preset.prefs||typeof preset.prefs!=='object')return rows;
 const name=cleanName(preset.name),old=rows.find(p=>p.id===preset.id);
 if(!validName(name)||rows.some(p=>p.name===name&&p.id!==preset.id)||!old&&rows.length>=MAX_BOARD_PRESETS)return rows;
 const next=normalizeBoardPresets([...(old?rows.filter(p=>p.id!==old.id):rows),{...preset,name}]);
 if(next.length!==(old?rows.length:rows.length+1))return rows;
 return old?rows.map(p=>p.id===old.id?next.at(-1):p):next;
}
export const matchingBoardPresets=(prefs,rows)=>rows.filter(p=>JSON.stringify(p.prefs)===JSON.stringify(normalizeBoardPreferences(prefs)));
