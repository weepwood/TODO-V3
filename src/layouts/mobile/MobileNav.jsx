import React,{useRef,useState} from 'react';
import {Ellipsis,Settings,Bell,Command,Plus,Check} from 'lucide-react';
import {useStudioProfile} from '../../design-system/useStudioProfile.js';
import {moreCaption} from '../navigation-profile.js';
import {useGlisse} from '../../design-system/glisse-runtime.jsx';
import {GlisseNavigationLens} from '../../design-system/GlisseNavigationLens.jsx';
import {Modal} from '../../ui.jsx';
import './phone-dock.css';

const shortLabels={timeline:'时间线',planner:'每日规划',workflow:'自动化',goals:'目标',report:'回顾'};
function PhoneDestinations({items,tools,module,choose}){
 const toolIds=new Set(tools.map(([id])=>id));
 const utilities=[...items.filter(([key])=>key==='workflow'),...tools];
 const sections=[
  ['规划视图',items.filter(([key])=>key.startsWith('planning:'))],
  ['目标与回顾',items.filter(([key])=>!key.startsWith('planning:')&&key!=='workflow')],
  ['工具',utilities]
 ];
 return <div className="mobile-more-grid phone-destinations">
  {sections.map(([name,rows])=>rows.length>0&&<section key={name} aria-label={name}>
   <h3>{name}</h3>
   <div>{rows.map(([key,label,Icon])=><button key={key} type="button" aria-label={label}
    aria-pressed={toolIds.has(key)?undefined:module===key} onClick={()=>choose(key,toolIds.has(key))}>
    <Icon size={18} aria-hidden="true"/><span>{label}</span>{key===module&&<Check size={15} aria-hidden="true"/>}
   </button>)}</div>
  </section>)}
 </div>;
}

export function MobileNav({modules,pinned,module,onModule,onDialog,tools=true,commandAvailable=tools,directSettings=false,quickAdd}){
 const runtime=useGlisse(),Glass=runtime.library?.Glass;
 const [more,setMore]=useState(false),trigger=useRef(null),pendingTool=useRef(null);
 const primary=pinned.filter(key=>modules.some(m=>m[0]===key));
 const secondary=modules.filter(([key])=>!primary.includes(key));
 const activeMore=secondary.some(([key])=>key===module);
 const studio=useStudioProfile(directSettings);
 const settings=directSettings&&<button type="button" className="v3-settings-entry" aria-label="设置" onClick={()=>onDialog('settings')}><Settings size={21} aria-hidden="true"/><span>设置</span></button>;
 const activeLabel=studio&&secondary.find(([key])=>key===module)?.[1];
 const commands=[
  ...(tools&&!directSettings?[['settings','设置',Settings]]:[]),
  ...(tools?[['notifications','提醒',Bell]]:[]),
  // Studio's visible search field opens this same command palette.
  ...(commandAvailable&&!(directSettings&&studio)?[['command','命令面板',Command]]:[])
 ];
 const choose=(key,isTool)=>{
  // Legacy hosts use their own dialog manager and open synchronously.
  if(isTool&&!directSettings){setMore(false);onDialog(key);return}
  pendingTool.current=isTool?key:null;
  setMore(false);
  if(!isTool)onModule(key);
 };
 const destinations=primary.map(key=>{
  const [,label,Icon]=modules.find(m=>m[0]===key);
  return <button key={key} type="button" className={module===key?'active':''} aria-label={label} aria-pressed={module===key} onClick={()=>onModule(key)}>
   <Icon size={21} aria-hidden="true"/><span>{shortLabels[key]||label}</span>
  </button>;
 });
 // Creation is an action, never a destination. Keep the shared indicator
 // aligned with the actual rendered slots in either appearance profile.
 const first=directSettings&&!studio?1:0;
 const selected=first+(primary.includes(module)?primary.indexOf(module):primary.length);
 const count=primary.length+1+Number(directSettings);
 const middle=Math.floor(count/2);
 if(quickAdd)destinations.splice(middle-first,0,
  <div key="capture" className="phone-create">
   <button type="button" aria-label="快速新建任务" aria-haspopup="dialog" onClick={quickAdd}><Plus size={23} aria-hidden="true"/></button>
  </div>);
 const style={'--nav-index':selected+Number(!!quickAdd&&selected>=middle),'--nav-count':count+Number(!!quickAdd)};
 return <nav className="rail mobile-nav" aria-label="移动端主导航" data-capture={quickAdd?'true':undefined} style={style}>
  {Glass&&<Glass className="todo-glass-layer" data-glisse-refraction="off" variant="regular" aria-hidden="true"/>}
  {Glass&&!runtime.flat&&<GlisseNavigationLens activeKey={module}/>}
  <span className="mobile-nav-indicator" aria-hidden="true"/>
  {!studio&&settings}
  {destinations}
  <button ref={trigger} type="button" aria-label="更多" aria-description={activeLabel?('当前：'+activeLabel):undefined} aria-haspopup="dialog" aria-expanded={more} aria-pressed={activeMore} className={activeMore?'active':''} onClick={()=>setMore(true)}>
   <Ellipsis size={21} aria-hidden="true"/><span>{moreCaption(module,activeLabel)}</span>
  </button>
  {studio&&settings}
  <Modal open={more} title="工作空间" sheet className="mobile-more-sheet" onClose={()=>setMore(false)} onCloseAutoFocus={e=>{
   e.preventDefault();
   const next=pendingTool.current;
   pendingTool.current=null;
   if(!trigger.current?.isConnected)return;
   trigger.current.focus({preventScroll:true});
   if(next)onDialog(next);
  }} onExited={()=>{pendingTool.current=null}}>
   {directSettings?<PhoneDestinations items={secondary} tools={commands} module={module} choose={choose}/>:<div className="mobile-more-grid">
    {secondary.map(([key,label,Icon])=><button className="secondary" key={key} aria-label={label} aria-pressed={module===key} onClick={()=>choose(key,false)}><Icon size={21}/>{label}</button>)}
    {commands.map(([key,label,Icon])=><button className="secondary" key={key} aria-label={label} onClick={()=>choose(key,true)}><Icon size={21}/>{label}</button>)}
   </div>}
  </Modal>
 </nav>;
}
