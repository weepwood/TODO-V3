import {useMemo,useState} from 'react';
import {ChevronDown,ChevronRight} from 'lucide-react';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {usePhoneCatalog} from './usePhoneCatalog.ts';

type Props={app:V3Application;id:EntityId;version:Cursor;refresh:()=>void};

// Only scan while expanded. A continuation can follow a page with no matches.
function SubtaskPage({app,id,version,refresh}:Props){
 const [after,move]=useState<EntityId>();
 const read=useMemo(()=>async(app:V3Application,version:Cursor)=>{
  const page=await app.taskChildrenPage(id,version,after);
  if(page.status!=='ok'||page.viewVersion!==version)throw Error('view-changed');
  return page;
 },[id,after]);
 const {data,issue,reload}=usePhoneCatalog(app,version,read,'子任务',refresh);
 if(issue)return <p role="alert">{issue}<button type="button" onClick={reload}>重新读取</button></p>;
 if(!data)return <p role="status">正在查找子任务…</p>;
 return <>
  {data.children.map(child=><p className="phone-child" key={child.id}>
   <span>{child.title}</span><small>{child.status==='completed'?'已完成':'待办'}</small>
  </p>)}
  {!data.children.length&&<p className="phone-meta">{data.next?'这页没有子任务，可继续查找。':after?'没有更多子任务':'暂无子任务'}</p>}
  <div className="phone-pages">
   {after&&<button type="button" onClick={()=>move(undefined)}>回到首页</button>}
   {data.next&&<button type="button" onClick={()=>move(data.next!)}>继续查找子任务</button>}
  </div>
 </>;
}

export function PhoneSubtasks(props:Props){
 const [open,show]=useState(false);
 return <section className="phone-card" aria-label="独立子任务">
  <button type="button" className="phone-section-title" aria-expanded={open} onClick={()=>show(!open)}>
   <strong>子任务</strong>{open?<ChevronDown size={18}/>:<ChevronRight size={18}/>}
  </button>
  {open&&<SubtaskPage key={props.version} {...props}/>}
 </section>;
}
