import type {UiPreferences} from './ui-preferences.ts';

type SidebarPrefs={layoutVersion:2;hidden:boolean;collapsed:string[];order:Record<string,string[]>;favorites:string[];archived:string[]};
const quietSections=['sidebar-section:smart','sidebar-section:tags','sidebar-section:history','sidebar-section:planning','sidebar-section:business','sidebar-section:tools','sidebar-section:more-filters'];
const defaultSidebar=():SidebarPrefs=>({layoutVersion:2,hidden:false,collapsed:[...quietSections],order:{},favorites:[],archived:[]});
export function readSidebar(p:UiPreferences):SidebarPrefs{
 try{const v=JSON.parse(p.getItem('todo-v3-sidebar-v1')??'null');
  if(!v||typeof v!=='object'||typeof v.hidden!=='boolean'||!Array.isArray(v.collapsed)||!v.order||typeof v.order!=='object'||Array.isArray(v.order))return defaultSidebar();
  const order:Record<string,string[]>={};for(const [k,items] of Object.entries(v.order).slice(0,30))if(Array.isArray(items)&&items.every(i=>typeof i==='string'&&i.length<=100))order[k]=[...new Set(items.slice(0,150))];
  const ids=(raw:unknown)=>Array.isArray(raw)?[...new Set<string>(raw.filter((id:unknown)=>typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id)))].slice(-300):[];
  return {layoutVersion:2,favorites:ids(v.favorites),archived:ids(v.archived),hidden:v.hidden,collapsed:[...new Set<string>([...(v.layoutVersion===2?[]:quietSections),...v.collapsed.filter((i:unknown)=>typeof i==='string').map((id:string)=>['filters','smart','lists','tags','history','planning','business','tools'].includes(id)?'sidebar-section:'+id:id)].slice(0,100))],order};
 }catch{return defaultSidebar()}
}
