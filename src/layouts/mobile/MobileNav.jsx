import {useGlisse} from '../../design-system/glisse-runtime.jsx';
import {GlisseNavigationLens} from '../../design-system/GlisseNavigationLens.jsx';
import React,{useRef,useState} from 'react';
import {Ellipsis,Settings,Bell,Command} from 'lucide-react';
import {Modal} from '../../ui.jsx';
const shortLabels={timeline:'时间线',planner:'每日规划',workflow:'自动化',goals:'目标',report:'回顾'};
export function MobileNav({modules,pinned,module,onModule,onDialog,tools=true,commandAvailable=tools,directSettings=false}){
 const runtime=useGlisse(),Glass=runtime.library?.Glass;
 const [more,setMore]=useState(false),trigger=useRef(null);const primary=pinned.filter(key=>modules.some(m=>m[0]===key)),secondary=modules.filter(([key])=>!primary.includes(key)),activeMore=secondary.some(([key])=>key===module);
 return <nav className="rail mobile-nav" aria-label="移动端主导航" style={{"--nav-index":(directSettings?1:0)+Math.max(0,primary.includes(module)?primary.indexOf(module):primary.length),"--nav-count":primary.length+1+(directSettings?1:0)}}>{Glass&&<Glass className="todo-glass-layer" data-glisse-refraction="off" variant="regular" aria-hidden="true"/>}{Glass&&!runtime.flat&&<GlisseNavigationLens activeKey={module}/>}<span className="mobile-nav-indicator" aria-hidden="true"/>
 {directSettings&&<button type="button" className="v3-settings-entry" aria-label="设置" onClick={()=>onDialog('settings')}><Settings size={21} aria-hidden="true"/><span>设置</span></button>}
 {primary.map(key=>{const [,label,Icon]=modules.find(m=>m[0]===key);return <button key={key} type="button" className={module===key?'active':''} aria-label={label} aria-pressed={module===key} onClick={()=>onModule(key)}><Icon size={21}/><span>{shortLabels[key]||label}</span></button>})}
 <button ref={trigger} type="button" aria-label="更多" aria-haspopup="dialog" aria-expanded={more} aria-pressed={activeMore} className={activeMore?'active':''} onClick={()=>setMore(true)}><Ellipsis size={21}/><span>更多</span></button>
 <Modal open={more} title="工作空间" sheet className="mobile-more-sheet" onClose={()=>setMore(false)} onCloseAutoFocus={e=>{e.preventDefault();trigger.current?.focus()}}><div className="mobile-more-grid">{secondary.map(([key,label,Icon])=><button className="secondary" key={key} aria-label={label} aria-pressed={module===key} onClick={()=>{setMore(false);onModule(key)}}><Icon size={21}/>{label}</button>)}{[...(tools?[...(!directSettings?[['settings','设置',Settings]]:[]),['notifications','提醒',Bell]]:[]),...(commandAvailable?[['command','命令面板',Command]]:[])].map(([key,label,Icon])=><button className="secondary" key={key} aria-label={label} onClick={()=>{setMore(false);onDialog(key)}}><Icon size={21}/>{label}</button>)}</div></Modal>
 </nav>
}
