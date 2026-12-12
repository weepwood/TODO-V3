import './desktop-workbench.css';
import {useStudioProfile} from '../design-system/useStudioProfile.js';
import {MobileTaskToolbar} from './mobile/MobileTaskToolbar';
import {useRef} from 'react';
import type {CSSProperties,ComponentType,ReactNode,ButtonHTMLAttributes} from 'react';
import {ChevronRight,Menu as MenuIcon,PanelLeftOpen,PanelLeftClose,Plus,MoreHorizontal,Undo2,Redo2,Search,PanelRightOpen,PanelRightClose} from 'lucide-react';
import {ActionButton,Menu} from '../ui.jsx';
import {useGlisse} from '../design-system/glisse-runtime.jsx';

type FrameProps={rootClass:string;style:CSSProperties;compact:boolean;sidebarHidden:boolean;detailVisible:boolean;selectionMode?:'true'|'false';mobileNav:boolean;closeNav:()=>void;backdrop?:ReactNode;navigation:ReactNode;sidebarContent:ReactNode;workspace:ReactNode;children?:ReactNode};
// Original V2 shell DOM, without account or persistence logic.
export function WorkspaceFrame({rootClass,style,compact,sidebarHidden,detailVisible,selectionMode,mobileNav,closeNav,backdrop,navigation,sidebarContent,workspace,children}:FrameProps){
 return <div className={rootClass} style={style} data-sidebar-hidden={!compact&&sidebarHidden||undefined} data-detail-visible={!compact&&detailVisible||undefined} data-selection-mode={selectionMode}>
  {backdrop}{navigation}
  {compact&&mobileNav&&<button type="button" className="mobile-sidebar-scrim" aria-label="收起导航" onClick={closeNav}/>}
  {sidebarContent}<main className="workspace">{workspace}</main>{children}
 </div>;
}

type HistoryActions={undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean};
type ToolbarProps={surface?:'v3'|'legacy';quiet?:boolean;compact:boolean;sidebarHidden:boolean;toggleSidebar:()=>void;toggleMobileNav:()=>void;title:string;module:string;quickAdd?:()=>void;history?:HistoryActions;detailVisible:boolean;detailClosing?:boolean;toggleDetail?:()=>void;openSearch:()=>void;searchDisabled?:boolean;batchCapture?:()=>void;recoveryLink?:ReactNode;extras?:ReactNode};
type MenuItem={label:string;run?:()=>void;disabled?:boolean};
const ToolbarMenu=Menu as ComponentType<{items:MenuItem[];trigger:ReactNode;onCloseAutoFocus:(e:Event)=>void}>;
const Button=ActionButton as ComponentType<ButtonHTMLAttributes<HTMLButtonElement>&{variant?:string;compact?:boolean;icon?:typeof Plus}>;
// Original V2 toolbar and interaction order. Unsupported data commands are
// disabled, never routed to a legacy writer or implemented as fake actions.
export function WorkspaceToolbar({surface='legacy',quiet=false,compact,sidebarHidden,toggleSidebar,toggleMobileNav,title,module,quickAdd,history,detailVisible,detailClosing=false,toggleDetail,openSearch,searchDisabled=false,batchCapture,recoveryLink,extras}:ToolbarProps){
 const runtime=useGlisse(),Glass=(runtime.library as {Glass?:ComponentType<{className:string;variant:string;'aria-hidden':boolean;'data-glisse-refraction':string}>}|null)?.Glass;
 const captureMenuHandoff=useRef(false);
 const mobile=surface==='v3'&&compact;
 const desktop=useStudioProfile(surface==='v3'&&!compact);
 const search=<button className="icon-button global-search-trigger" title="全局搜索" aria-label="全局搜索" disabled={searchDisabled} onClick={openSearch}><Search size={18}/>{desktop&&<span aria-hidden="true">全局搜索</span>}</button>;
 return <header className="toolbar"  data-surface={mobile?'mobile':undefined}>
  {recoveryLink}{Glass&&<Glass className="todo-glass-layer" data-glisse-refraction="off" variant="regular" aria-hidden={true}/>}
  {mobile?<MobileTaskToolbar {...{toggleMobileNav,openSearch,searchDisabled,title,extras}}/>:<>
  <button className="icon-button mobile-menu" aria-label="打开导航" onClick={toggleMobileNav}><MenuIcon size={20}/></button>
  {!compact&&<button type="button" className="icon-button sidebar-toggle" aria-label={sidebarHidden?"显示清单栏":"隐藏清单栏"} aria-expanded={!sidebarHidden} onClick={toggleSidebar}>{sidebarHidden?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}</button>}
  {!quiet&&<span className="breadcrumb"><span>工作空间</span><ChevronRight size={13}/><strong>{title}</strong></span>}{compact&&!quiet&&<span className="mobile-toolbar-title" aria-hidden="true">{title}</span>}
  {desktop&&search}<div className="grow"/>
  {module!=='tasks'&&quickAdd&&<Button variant="ghost" compact className="toolbar-add" icon={Plus} onClick={quickAdd}>新建任务</Button>}
  {compact?<ToolbarMenu onCloseAutoFocus={e=>{if(captureMenuHandoff.current){captureMenuHandoff.current=false;e.preventDefault();quickAdd?.()}}} trigger={<button type="button" className="icon-button" aria-label="工作台操作"><MoreHorizontal size={20}/></button>} items={[
   ...(quickAdd?[{label:'快速新建任务',run:()=>{captureMenuHandoff.current=true}}]:[]),
   ...(!quiet||history?[{label:'撤销',run:history?.undo,disabled:!history?.canUndo},{label:'重做',run:history?.redo,disabled:!history?.canRedo}]:[]),
   {label:detailVisible?'隐藏详情':'显示详情',run:toggleDetail,disabled:!toggleDetail},
   {label:'批量创建任务',run:batchCapture,disabled:!batchCapture}
  ]}/>:<>{(!quiet||history)&&<><button className="icon-button" title="撤销" aria-label="撤销" disabled={!history?.canUndo} onClick={history?.undo}><Undo2 size={17}/></button><button className="icon-button" title="重做" aria-label="重做" disabled={!history?.canRedo} onClick={history?.redo}><Redo2 size={17}/></button></>}</>}
  {!desktop&&search}
  {!compact&&<button className="icon-button detail-toggle" aria-label="切换详情面板" aria-expanded={detailVisible&&!detailClosing} title={detailVisible?"隐藏详情面板":"打开详情面板"} disabled={!toggleDetail} onClick={toggleDetail}>{detailVisible?<PanelRightClose size={19}/>:<PanelRightOpen size={19}/>}</button>}
  {extras}
  </>}
 </header>;
}
