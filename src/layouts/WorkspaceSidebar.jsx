import {moveDesktopFocus} from './desktop-nav-focus.js';
import {useStudioProfile} from '../design-system/useStudioProfile.js';
import {NavigationIndicator} from '../design-system/NavigationIndicator.jsx';
import React,{useState} from 'react';
import {useGlisse} from '../design-system/glisse-runtime.jsx';
import {GlisseNavigationLens} from '../design-system/GlisseNavigationLens.jsx';
import {CalendarDays,History,Layers,ListFilter,PanelsTopLeft,Star,Inbox,Plus,X,Folder,Tag,Copy,ChevronRight,Filter,Workflow,FileText,Target,Activity} from 'lucide-react';
import {Disclosure} from '../design-system/Disclosure.jsx';
import {SidebarRow} from '../components/SidebarRow.jsx';
import {SidebarSortable} from './SidebarSortable.jsx';
import {Menu} from '../ui.jsx';
import {PanelHandle} from '../panel-layout.jsx';
import pkg from '../../package.json';
import './sidebar-sort.css';

const sectionIcons={smart:Filter,favorites:Star,'more-filters':ListFilter,tags:Tag,history:History,planning:CalendarDays,business:PanelsTopLeft,tools:Layers};
export function SidebarSection({sectionIcon:Icon=undefined,id,title,open,toggle,bindings={},actions=null,empty=false,children}){
 const contentId='sidebar-section-'+id;
 return <><div className="section-label sidebar-section-heading" data-empty-section={empty||undefined}>
  <button type="button" className="sidebar-section-toggle" {...bindings} aria-expanded={open} aria-controls={contentId} onClick={toggle} title={bindings.onKeyDown?'点击展开或收起，长按拖动排序；Alt+方向键移动':'点击展开或收起'}>{Icon&&<Icon className="sidebar-section-symbol" size={15} aria-hidden="true"/>}<ChevronRight className="disclosure-chevron" size={13}/><span>{title}</span></button>{actions}
 </div><Disclosure open={open} id={contentId}><div className="sidebar-section-content">{children}</div></Disclosure></>;
}
export function SidebarFrame({hiddenDesktop=false,sidebar=false,setSidebar,layout,children,footer,continuous=false,header=null,dismissMore}){
 const glass=useGlisse();
 const Frame=header?'nav':'aside';
 return <Frame onKeyDown={header?e=>e.key==='Escape'?dismissMore(e):moveDesktopFocus(e):undefined} inert={hiddenDesktop||undefined} className={'sidebar '+(sidebar?'mobile-open':'')}
  aria-label={header?'桌面主导航':undefined}>
 {header&&glass.library&&!glass.flat?<GlisseNavigationLens sidebar/>:continuous&&<NavigationIndicator kind="sidebar"/>}
 {header?(!hiddenDesktop&&<div className="sidebar-head">{header}</div>):<div className="brand"><div><strong>我的工作空间</strong><small>TODO · 个人计划</small></div><button className="icon-button mobile-menu" onClick={()=>setSidebar(false)} aria-label="关闭导航"><X size={18}/></button></div>}
 {children}
 {(!header||!hiddenDesktop)&&<div className="sidebar-bottom">{footer}</div>}<PanelHandle kind="sidebar" value={layout.size.sidebar} onChange={v=>layout.change('sidebar',v)}/></Frame>;
}
export function WorkspaceSidebar({canOpenModule=()=>true,showWorkspaceTool=canOpenModule,sidebarOrder,setSidebarOrder,hiddenDesktop,favorites=[],archivedIds=[],changeView,collapsed,data,deleteEntity,editEntity,history,layout,legacySmartLists,listRow,nav,saveSmart,setCollapsed,setDialog,setSidebar,setSmartEditor,setToast,sidebar,smartLists,uid,view,views,module,onOpenWorkspace,source=null}){
 const toggle=id=>setCollapsed(c=>c.includes(id)?c.filter(x=>x!==id):[...c,id]);
 const listItems=lists=>lists.map(l=>({id:'list:'+l.id,label:l.name,render:()=>listRow(l)}));
 const rows=(scope,items,label)=> <SidebarSortable scope={scope} items={items} order={sidebarOrder} onOrder={setSidebarOrder} label={label}/>;
 const viewItems=items=>items.map(v=>({id:'view:'+v[0],label:v[1],render:()=>nav(...v)}));
 const inboxId=source?source.inboxId:'inbox';
 const available=l=>l.id!==inboxId&&!favorites.some(x=>x.id===l.id)&&!archivedIds.includes(l.id);
 const inbox=data.lists.find(l=>l.id===inboxId),inboxPrimary=!!source?.inboxPrimary;
 const mine=[
  ...(!source?[{id:'list:inbox',label:inbox?.name||'收集箱',render:()=>nav('inbox',inbox?.name||'收集箱',Inbox,undefined,inbox,[{label:'编辑清单',run:()=>editEntity('list',inbox)}],'收集箱操作')}]:inbox&&!inboxPrimary?listItems([inbox]):[]),
  ...data.folders.map(f=>({id:'folder:'+f.id,label:f.name,render:()=> <>
   <SidebarRow label={f.name} icon={Folder} color={f.color} expanded={!collapsed.includes(f.id)} controls={'folder-content-'+f.id} leading={<ChevronRight className="disclosure-chevron" size={14}/>} onClick={()=>toggle(f.id)} items={source?source.folderActions(f):[{label:'在此新建清单',run:()=>editEntity('list',null,f.id)},{label:'编辑文件夹',run:()=>editEntity('folder',f)},{label:'删除文件夹',run:()=>deleteEntity('folder',f),danger:true}]} actionLabel={source?'文件夹操作 '+f.name:undefined}/>
   <Disclosure open={!collapsed.includes(f.id)} id={'folder-content-'+f.id}><div className="nested">{rows('folder:'+f.id,listItems(data.lists.filter(l=>available(l)&&l.folderId===f.id)))}</div></Disclosure>
  </>})),
  ...listItems(data.lists.filter(l=>available(l)&&!l.folderId))
 ];
 const archived=data.lists.filter(l=>archivedIds.includes(l.id));
 const desktop=source?.desktop;
 const studio=useStudioProfile(inboxPrimary);
 const listsFirst=desktop||studio;
 const [moreOpen,setMoreOpen]=useState(false);
 const dismissMore=event=>{
  if(!moreOpen||event.key!=='Escape'||event.defaultPrevented||event.isComposing||!event.currentTarget.contains(event.target))return;
  const trigger=event.currentTarget.querySelector('[aria-controls="sidebar-section-more"]');
  if(!trigger?.closest('.sidebar-sort-section')?.contains(event.target))return;
  event.preventDefault();
  setMoreOpen(false);
  trigger.focus();
 };
 const sections=[],secondary=[];
 const section=(id,title,children,actions=null,empty=false)=>({id,label:title,render:bindings=><SidebarSection sectionIcon={listsFirst?sectionIcons[id]:undefined} id={id} title={title} open={!collapsed.includes('sidebar-section:'+id)} toggle={()=>toggle('sidebar-section:'+id)} bindings={bindings} actions={actions} empty={empty}>{children}</SidebarSection>});
 const add=(...args)=>sections.push(section(...args));
 const low=(...args)=>(desktop?secondary:sections).push(section(...args));
 add('filters',inboxPrimary?'常用':'任务筛选',rows('filters',[...(inboxPrimary&&inbox?[{id:'list:'+inbox.id,label:inbox.name,render:()=>listRow(inbox)}]:[]),...(source?.coreItems??viewItems(views))]));
 const moreFilters=()=>{if(source?.moreFilters?.length)low('more-filters','更多筛选',rows('more-filters',viewItems(source.moreFilters)))};
 if(!listsFirst)moreFilters();
 const smart=source?section('smart','智能清单',<>{rows('smart',source.smartItems)}{source.smartFooter}</>,source.smartActions,!source.smartItems.length):null;
 if(smart){if(!desktop)sections.push(smart)}
 else add('smart','智能清单',<>{rows('smart',smartLists.map(f=>({id:'smart:'+f.id,label:f.name,render:()=>nav('smart:'+f.id,f.name,Filter,undefined,undefined,[{label:'编辑智能清单',run:()=>setSmartEditor(f)},{label:'删除智能清单',run:()=>{if(saveSmart(smartLists.filter(x=>x.id!==f.id))&&view==='smart:'+f.id)changeView('today')},danger:true}])})))}{legacySmartLists.some(f=>!data.smartLists?.some(x=>x.id===f.id))&&<button className="text-link save-search" onClick={()=>{const merged=[...smartLists,...legacySmartLists.filter(f=>!smartLists.some(x=>x.id===f.id))];if(saveSmart(merged,true))setToast('旧智能清单已纳入工作空间，原本机副本保留')}}>迁移本机智能清单</button>}</>,<><button className="icon-button" title="高级任务筛选" aria-label="高级任务筛选" onClick={()=>setSmartEditor({temporary:true,status:'all'})}><Filter size={15}/></button><button className="icon-button" aria-label="新建智能清单" onClick={()=>setSmartEditor({})}><Plus size={16}/></button></>,!smartLists.length);
 if(favorites.length)add('favorites','收藏清单',rows('favorites',listItems(favorites)));
 add('lists','我的清单',<>{rows('lists',mine,'我的清单')}{source?.listFooter}{archived.length>0&&<><button className="nav-row archive-toggle" aria-expanded={!collapsed.includes('local-archive')} aria-controls="archive-content" onClick={()=>toggle('local-archive')}><ChevronRight className="disclosure-chevron" size={14}/><span>本机归档</span></button><Disclosure open={!collapsed.includes('local-archive')} id="archive-content"><div className="nested">{rows('archive',listItems(archived))}<small className="muted">仅收纳导航，任务仍参与计划与提醒。</small></div></Disclosure></>}</>,<Menu trigger={<button className="icon-button" aria-label="新建分类" disabled={source?.catalogDisabled}><Plus size={16}/></button>} items={source?source.createActions:[{label:'新建清单',run:()=>editEntity('list')},{label:'新建文件夹',run:()=>editEntity('folder')}]}/>);
 if(desktop){
  add('views','视图',<>{source.views}<div className="sidebar-sort-section">{smart.render()}</div></>);
 }
 if(listsFirst)moreFilters();
 low('tags','标签',<>{rows('tags',data.tags.map(t=>({id:'tag:'+t.id,label:t.name,render:()=>nav('tag:'+t.id,t.name,Tag,t.color,undefined,source?source.tagActions(t):[{label:'编辑标签',run:()=>editEntity('tag',t)},{label:'删除标签',run:()=>deleteEntity('tag',t),danger:true}],source?'标签操作 '+t.name:undefined)})))}{source?.tagFooter}</>,<button className="icon-button" aria-label="新建标签" disabled={source?.catalogDisabled} onClick={()=>editEntity('tag')}><Plus size={16}/></button>,!data.tags.length);
 low('history','历史记录',<nav className="history-nav" aria-label="历史记录">{rows('history',viewItems(history))}</nav>);
 if(inboxPrimary){const i=sections.findIndex(r=>r.id==='smart'),j=sections.findIndex(r=>r.id==='lists');if(i>=0&&i<j){const [item]=sections.splice(i,1);sections.splice(j,0,item)}}
 if(source){for(const part of source.extraSections)low(part.id,part.title,part.content,part.actions)}
 else if(['workflow','report','goals','activity'].some(showWorkspaceTool))add('tools','工作台工具',<nav aria-label="工作台工具">{rows('tools',[['workflow','自动化工作台',Workflow],['report','回顾报告',FileText],['goals','目标管理',Target],['activity','活动分析',Activity]].filter(([key])=>showWorkspaceTool(key)).map(([key,label,Icon])=>({id:key,label,render:()=> <button type="button" aria-label={'打开'+label} aria-current={module===key?'page':undefined} className={'nav-row '+(module===key?'active':'')} onClick={()=>onOpenWorkspace(key)}><Icon size={16}/><span>{label}</span></button>})))}</nav>);
 if(desktop){
  sections.push({id:'more',label:'更多',render:bindings=>
   <SidebarSection id="more" title="更多" bindings={bindings} open={moreOpen} toggle={()=>setMoreOpen(!moreOpen)}>
    <SidebarSortable items={secondary} scope="more" order={{more:sidebarOrder.more??sidebarOrder.sections}} onOrder={setSidebarOrder} section/>
    {source.template}
   </SidebarSection>});
 }
 return <SidebarFrame dismissMore={dismissMore} header={desktop?source.header:null} continuous={!!source} hiddenDesktop={hiddenDesktop} sidebar={sidebar} setSidebar={setSidebar} layout={layout} footer={source?source.footer:<><SidebarRow label="任务模板" icon={Copy} count={data.templates.length} onClick={()=>setDialog('templates')}/><small>{uid?'云端账号空间':'本地访客空间'} · v{pkg.version}</small></>}>
 {source?.loading?<p className="muted small" role="status">正在读取导航…</p>:
  <SidebarSortable items={sections} scope="sections" order={sidebarOrder} onOrder={setSidebarOrder} section className="sidebar-sections"/>}
 </SidebarFrame>;
}
