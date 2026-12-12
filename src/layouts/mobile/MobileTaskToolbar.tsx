import type {ReactNode} from 'react';
import {Menu,Search} from 'lucide-react';
import './mobile-task-toolbar.css';

type MobileCommands={
 toggleMobileNav:()=>void;
 openSearch:()=>void;
 searchDisabled?:boolean;
 title?:string;
 extras?:ReactNode;
};

export function MobileTaskToolbar({toggleMobileNav,openSearch,searchDisabled,title,extras}:MobileCommands){
 return <>
  <button type="button" className="icon-button mobile-menu" aria-label="打开导航" title={title?'当前视图：'+title:undefined} onClick={toggleMobileNav}>
   <Menu size={20} aria-hidden="true"/><span>清单</span>
  </button>
  <button type="button" className="icon-button global-search-trigger" aria-label="全局搜索" aria-description="搜索任务与命令" aria-haspopup="dialog" disabled={searchDisabled} onClick={event=>{
   // Touch WebKit does not focus a button before opening its dialog.
   event.currentTarget.focus({preventScroll:true});
   openSearch();
  }}>
   <Search size={18} aria-hidden="true"/><span>搜索任务与命令</span>
  </button>
  {extras}
 </>;
}
