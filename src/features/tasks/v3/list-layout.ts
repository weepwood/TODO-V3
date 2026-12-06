import {dayProjector} from '../../../core/v3/planning.ts';
import type {TaskRow,ListRow,CatalogRow,EntityId} from '../../../core/v3/contracts.ts';
import type {TaskPageQuery} from '../../../core/v3/task-query.ts';
import type {TemporalValue} from '../../../core/v3/temporal.ts';
import type {UiPreferences} from './ui-preferences.ts';
export const LIST_LAYOUT_KEY='todo-v3-list-layout-v1';
const sorts=['manual','title','date','priority','created','progress'] as const,groups=['section','list','date','none'] as const,fields=['points','tags','list','date','deadline','duration','progress'] as const;
export type ListLayout={sort:typeof sorts[number];group:typeof groups[number];order:'asc'|'desc';fields:string[];completed:'show'|'hide'};
export const defaultListLayout=():ListLayout=>({sort:'manual',group:'section',order:'asc',fields:fields.filter(k=>k!=='duration'),completed:'show'});
export function normalizeListLayout(value:unknown):ListLayout{
 const d=defaultListLayout(),v=value&&typeof value==='object'?value as Partial<ListLayout>:{};
 return {sort:sorts.includes(v.sort!)?v.sort!:d.sort,group:groups.includes(v.group!)?v.group!:d.group,order:v.order==='desc'?'desc':'asc',fields:Array.isArray(v.fields)?fields.filter(f=>v.fields!.includes(f)):d.fields,completed:v.completed==='hide'?'hide':'show'};
}
export type ListLayouts=Record<string,ListLayout>;
export function listLayoutScope(query:TaskPageQuery|null){
 return !query?'default':query.kind==='list'?'list:'+query.listId:query.kind==='smart'?'smart:'+query.id:query.kind==='browse'?(query.tagId?'tag:'+query.tagId:query.listId?'list:'+query.listId:'browse:'+query.view):query.kind;
}
export function readListLayouts(storage:UiPreferences):ListLayouts{
 try{const v=JSON.parse(storage.getItem(LIST_LAYOUT_KEY)??'null');if(!v||typeof v!=='object'||Array.isArray(v))return {};
  return Object.fromEntries(Object.entries(v).filter(([k])=>/^(default|trash|search|browse:[a-z]+|(?:list|tag|smart):[0-9a-f-]{36})$/.test(k)).slice(-300).map(([k,value])=>[k,normalizeListLayout(value)]));
 }catch{return {}}
}
export function saveListLayout(layouts:ListLayouts,scope:string,value:ListLayout):ListLayouts{
 return Object.fromEntries([...Object.entries(layouts).filter(([k])=>k!==scope),[scope,normalizeListLayout(value)]].slice(-300));
}
export const TASK_PINS_KEY='todo-v3-task-pins-v1';
export function readTaskPins(storage:UiPreferences):EntityId[]{try{const v=JSON.parse(storage.getItem(TASK_PINS_KEY)??'[]');return Array.isArray(v)?[...new Set<EntityId>(v.filter((id:unknown)=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id)))].slice(-300):[]}catch{return []}}
export function toggleTaskPin(pins:EntityId[],id:EntityId):EntityId[]{return pins.includes(id)?pins.filter(x=>x!==id):[...pins,id].slice(-300)}
type Summary={done:number;total:number}|null;
export type TaskBucket={id:string;name:string;items:TaskRow[];completed?:boolean;section?:boolean};
export function layoutRows(rows:readonly TaskRow[],lists:readonly ListRow[],sections:readonly CatalogRow[],checklist:Record<string,Summary>,layout:ListLayout,complete:boolean,selectedList:ListRow|null,zone:string,pins:readonly EntityId[]=[]):TaskBucket[]{
 const day=dayProjector(zone),visible=rows.filter(r=>layout.completed!=='hide'||!selectedList||r.status!=='completed'),progress=(r:TaskRow)=>r.status==='completed'?100:r.manualProgress??(checklist[r.id]?.total?Math.floor(100*checklist[r.id]!.done/checklist[r.id]!.total):null);
 const sort=complete?layout.sort:'manual',group=complete?layout.group:'none',dir=layout.order==='desc'?-1:1;
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const time=(v:TemporalValue|null)=>v?.kind==='floating'?v.dateTime.slice(11):v&&(v.kind==='instant'||v.kind==='zoned')?fmt.format(new Date(v.timestamp)):'';
 const ordered=sort==='manual'?visible:[...visible].sort((a,b)=>{
  if(sort==='progress'){const x=progress(a),y=progress(b);return x===null?y===null?0:1:y===null?-1:dir*(x-y)}
  if(sort==='date'){const x=day(a.start),y=day(b.start);if(!x||!y)return x?-1:y?1:b.priority-a.priority;return dir*(x.localeCompare(y)||time(a.start).localeCompare(time(b.start)))||b.priority-a.priority}
  return dir*(sort==='title'?a.title.localeCompare(b.title,'zh-CN',{numeric:true}):sort==='priority'?a.priority-b.priority:a.createdAt.localeCompare(b.createdAt));
 });
 const owner=new Map(lists.map(l=>[l.id,l.name])),names=new Map(sections.map(s=>[s.id,s.name])),map=new Map<string,TaskBucket>();
 const add=(id:string,name:string,row:TaskRow,completed=false)=>{let b=map.get(id);if(!b){b={id,name,items:[],completed};map.set(id,b)}b.items.push(row)};
 for(const r of ordered){
  if(selectedList&&r.status==='completed'){add('history:completed','已完成',r,true);continue}
  if(group==='section'&&selectedList)add(r.sectionId??'unassigned',r.sectionId?names.get(r.sectionId)??'未归属分组':'未分组',r);
  else if(group==='list')add('list:'+r.listId,owner.get(r.listId)??'未归属清单',r);
  else if(group==='date'){const d=day(r.start);add('date:'+(d??'none'),d??'未安排',r)}
  else add('all',complete?'任务列表':'当前批次',r);
 }
 const pinSet=new Set(pins);for(const b of map.values())b.items.sort((a,b)=>Number(b.status==='pending'&&pinSet.has(b.id))-Number(a.status==='pending'&&pinSet.has(a.id)));
 const buckets=[...map.values()],active=buckets.filter(b=>!b.completed),history=buckets.filter(b=>b.completed);
 if(group==='section'&&selectedList&&complete){
  const owned=sections.filter(s=>s.kind==='section'&&s.listId===selectedList.id);
  const known=new Set(owned.map(s=>s.id));
  for(const b of active)if(known.has(b.id as EntityId))b.section=true;
  for(const s of owned)if(!map.has(s.id))active.push({id:s.id,name:s.name,items:[],section:true});
  if(owned.length&&!map.has('unassigned'))active.unshift({id:'unassigned',name:'未分组',items:[]});
  if(owned.length){const order=new Map<string,number>([['unassigned',-1],...owned.map((s,i)=>[s.id,i] as [string,number])]);active.sort((a,b)=>(order.get(a.id)??Number.MAX_SAFE_INTEGER)-(order.get(b.id)??Number.MAX_SAFE_INTEGER))}
 }
 if(group==='date')active.sort((a,b)=>a.id==='date:none'?1:b.id==='date:none'?-1:a.id.localeCompare(b.id));
 return [...active,...history];
}

export const LIST_PRESETS_KEY='todo-v3-list-presets-v1';
export type ListPreset={name:string;layout:ListLayout};
export function readListPresets(storage:UiPreferences):ListPreset[]{
 try{
  const input:unknown=JSON.parse(storage.getItem(LIST_PRESETS_KEY)??'[]');
  if(!Array.isArray(input))return [];
  const byName=new Map<string,ListPreset>();
  for(const item of input.slice(0,300)){
   if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.trim().length>60||!item.layout||typeof item.layout!=='object'||Array.isArray(item.layout))continue;
   const name=item.name.trim();byName.set(name,{name,layout:normalizeListLayout(item.layout)});
  }
  return [...byName.values()].slice(0,30);
 }catch{return []}
}
export function saveListPreset(presets:readonly ListPreset[],name:string,layout:ListLayout):ListPreset[]{
 name=name.trim();if(!name||name.length>60)throw Error('布局预设名称须为1至60字符');
 if(!presets.some(p=>p.name===name)&&presets.length>=30)throw Error('最多保存30个布局预设');
 return [...presets.filter(p=>p.name!==name),{name,layout:normalizeListLayout(layout)}];
}
