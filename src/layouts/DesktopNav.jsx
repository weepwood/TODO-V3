import {moveDesktopFocus} from './desktop-nav-focus.js';
import {useStudioProfile} from '../design-system/useStudioProfile.js';
import {moreCaption} from './navigation-profile.js';
import {NavigationIndicator} from '../design-system/NavigationIndicator.jsx';
import {useGlisse} from '../design-system/glisse-runtime.jsx';
import {GlisseNavigationLens} from '../design-system/GlisseNavigationLens.jsx';
import React from 'react';
import {ListTodo,MoreHorizontal,Command,Bell,Settings} from 'lucide-react';
import {Menu} from '../ui.jsx';
export function DesktopNav({modules,pinned,module,onModule,onDialog,tools=true,commandAvailable=tools,continuous=false,directSettings=false}){
 const runtime=useGlisse(),Glass=runtime.library?.Glass;
 const studio=useStudioProfile(continuous);
 const primary=pinned.map(key=>modules.find(m=>m[0]===key)).filter(Boolean);
 const secondary=modules.filter(([key])=>!pinned.includes(key)),activeMore=secondary.some(([key])=>key===module),activeLabel=secondary.find(([key])=>key===module)?.[1];
 return <nav className={continuous?"rail v3-labelled-rail":"rail"} aria-label="桌面主导航" onKeyDown={studio?moveDesktopFocus:undefined}>{Glass&&<Glass className="todo-glass-layer" data-glisse-refraction="off" variant="regular" aria-hidden="true"/>}{Glass&&!runtime.flat?<GlisseNavigationLens activeKey={module}/>:continuous&&<NavigationIndicator kind="rail"/>}<div className="brand-icon"><ListTodo size={22}/></div>
 {primary.map(([key,label,Icon])=><button key={key} type="button" title={label} aria-label={label} aria-pressed={module===key} className={module===key?'active':''} onClick={()=>onModule(key)}><Icon size={20}/>{continuous&&<span className="rail-label">{label}</span>}</button>)}
 {secondary.length>0&&<Menu className={continuous?"v3-workspace-menu":undefined} trigger={<button type="button" title={activeMore?'更多工作台 · '+activeLabel:'更多工作台'} aria-label="更多工作台" aria-description={studio&&activeLabel?("当前："+activeLabel):undefined} aria-pressed={activeMore} className={activeMore?'active':''}><MoreHorizontal size={20}/>{continuous&&<span className="rail-label">{moreCaption(module,studio&&activeLabel)}</span>}</button>} items={secondary.map(([key,label,Icon])=>({label,icon:Icon,checked:module===key,current:module===key,run:()=>onModule(key)}))}/>}
 <div className="grow"/>{commandAvailable&&<button type="button" title="命令面板" aria-label="命令面板" onClick={()=>onDialog('command')}><Command size={19}/>{continuous&&<span className="rail-label">命令</span>}</button>}{tools&&<><button type="button" title="提醒" aria-label="提醒" onClick={()=>onDialog('notifications')}><Bell size={19}/>{continuous&&<span className="rail-label">提醒</span>}</button></>}{(directSettings||tools)&&<button type="button" className={directSettings?"v3-settings-entry":undefined} title="设置" aria-label="设置" onClick={()=>onDialog('settings')}><Settings size={19} aria-hidden="true"/>{continuous&&<span className="rail-label">设置</span>}</button>}</nav>;
}
