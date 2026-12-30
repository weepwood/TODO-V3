import {CALENDAR_LAYERS,calendarLayerKind} from './calendar-layers.js';
import {sidebarColor} from './list-appearance.ts';
export const CALENDAR_DISPLAY_KEY='todo-calendar-display-v1';
export const CALENDAR_LAYER_COLORS={task:'#5276d6',period:'#5276d6',deadline:'#5276d6',external:'#8d93a4',forecast:'#5276d6',completed:'#38866b',habit:'#977049',focus:'#7966b4'};
export const CALENDAR_LIST_COLORS=new Set(['task','period','deadline','forecast']);
export const CALENDAR_EVENT_LIMITS=[2,4,6,8];
export const validCalendarColor=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export function normalizeCalendarDisplay(raw){
 const colors={};
 for(const [key] of CALENDAR_LAYERS)if(validCalendarColor(raw?.colors?.[key]))colors[key]=raw.colors[key].toLowerCase();
 return {density:['compact','standard','comfortable'].includes(raw?.density)?raw.density:'standard',dayMaxEvents:CALENDAR_EVENT_LIMITS.includes(raw?.dayMaxEvents)?raw.dayMaxEvents:4,titleMode:raw?.titleMode==='wrap'?'wrap':'single',legend:raw?.legend===true,colors};
}
export function readCalendarDisplay(storage){
 try{return normalizeCalendarDisplay(JSON.parse(storage.getItem(CALENDAR_DISPLAY_KEY)||'{}'))}catch{return normalizeCalendarDisplay(null)}
}
// Use the owning list from the same planning page, including read-only tasks
// and supplementary time blocks which need not have a drag snapshot.
export function calendarTaskColors(tasks,lists){
 const colors=new Map(lists.map(list=>[list.id,sidebarColor(list)]));
 return new Map(tasks.map(({id,listId})=>[id,colors.get(listId)??sidebarColor({id:listId})]));
}
export function applyCalendarDisplay(event,display,taskColors){
 const layer=calendarLayerKind(event);
 const color=display.colors[layer]??(layer==='task'&&taskColors?.get(event.extendedProps.ownerId));
 return color?{...event,color}:event;
}
export function calendarLegendItems(available,layers,filter,display,listColors=CALENDAR_LIST_COLORS){
 return available.filter(([key])=>layers[key]&&(!filter.kind||filter.kind==='all'||filter.kind===key)).map(([key,label])=>({key,label,color:display.colors[key]||CALENDAR_LAYER_COLORS[key],followsList:!display.colors[key]&&listColors.has(key)}));
}
