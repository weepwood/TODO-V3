import React from 'react';
import {MoreHorizontal} from 'lucide-react';
import {Menu} from '../ui.jsx';
import {ListIcon} from './ListIcon.jsx';
import {sidebarColor} from '../core/list-appearance.ts';

// Count and menu share one stable trailing slot on pointer-driven layouts.
// Keep separate buttons for navigation and the menu (no nested buttons).
export function SidebarRow({viewKey,label,icon:Icon,listDot=false,iconList=/** @type {{id?:string;icon?:unknown;color?:unknown}|undefined} */(undefined),color=/** @type {string|undefined} */(undefined),count=/** @type {number|string|undefined} */(undefined),active,onClick,items=/** @type {any[]|undefined} */(undefined),actionLabel='更多操作',expanded=/** @type {boolean|undefined} */(undefined),controls=/** @type {string|undefined} */(undefined),leading=/** @type {import("react").ReactNode} */(undefined),disabled=false,pressed=/** @type {boolean|undefined} */ (undefined)}){
 const editable=!!items?.length;
 const dot=iconList&&<i className="sidebar-color-dot" style={{backgroundColor:sidebarColor(iconList)}} title="清单颜色" aria-hidden="true"/>;
 const badge=typeof count==='string';
 return <div className="sidebar-row nav-wrap" data-editable={editable||undefined}>
  <button type="button" data-view-key={viewKey} className={'nav-row '+(active?'active':'')} disabled={disabled} aria-label={badge?label:undefined} aria-description={badge?'待办 '+count+' 项':undefined} aria-pressed={pressed} aria-current={active?'page':undefined} aria-expanded={expanded} aria-controls={controls} onClick={onClick}>
   {leading}{(iconList||Icon)&&<span className="sidebar-row-icon" aria-hidden="true">{listDot?dot:iconList?<ListIcon list={iconList} neutral/>:Icon&&<Icon size={16} style={color?{color}:undefined}/>}</span>}
   <span className="sidebar-row-label">{label}</span>
   <span className="sidebar-row-meta">{!listDot&&dot}<small className="sidebar-row-count">{count||''}</small></span>
  </button>
  {editable&&<Menu trigger={<button type="button" className="icon-button sidebar-row-actions" aria-label={actionLabel}><MoreHorizontal size={16}/></button>} items={items}/>}
 </div>
}
