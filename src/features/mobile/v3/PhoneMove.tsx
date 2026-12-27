import {useEffect,useRef,useState} from 'react';
import {ChevronRight} from 'lucide-react';
import type {Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readMoveCatalog} from '../../tasks/v3/move-catalog.ts';
import {bulkPropertyPlan} from '../../tasks/v3/task-intents.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import {PhoneListChoices} from './PhoneListChoices.tsx';
import './phone-move.css';

type Selection=Pick<TaskRow,'listId'|'sectionId'>;
type Catalog=Awaited<ReturnType<typeof readMoveCatalog>>;
type Source={version:Cursor;task:TaskRow;catalog:Catalog};
type Props={app:V3Application;id:EntityId;guard:LeaveGuard;back:()=>void;saved:()=>void};
const changed='任务或清单已变化，请重新读取后核对目标。';

export default function PhoneMove({app,id,guard,back,saved}:Props){
 const [source,load]=useState<Source>(),[selection,select]=useState<Selection>();
 const [attempt,retry]=useState(0),[issue,warn]=useState(''),[busy,lock]=useState(false);
 useEffect(()=>{
  const controller=new AbortController(),{signal}=controller;
  const read=async()=>{
   const version=await app.catalogVersion();
   if(signal.aborted)return;
   const task=await app.find(id);
   if(signal.aborted)return;
   if(task?.kind!=='task'||task.status!=='pending'){warn('任务已完成或移除，无法移动。');return}
   const catalog=await readMoveCatalog(app,version,signal);
   if(!signal.aborted)load({task,version,catalog});
  };
  read().catch(error=>{
   if(!signal.aborted)warn(error instanceof Error&&error.message==='view-changed'?changed:'读取任务或清单失败，请重试。');
  });
  return ()=>controller.abort();
 },[app,id,attempt]);
 const preview=useRef<HTMLDivElement>(null);
 const task=source?.task;
 const listId=selection?.listId??task?.listId;
 const sectionId=selection?selection.sectionId:task?.sectionId??null;
 const list=source?.catalog.lists.find(l=>l.id===listId);
 const sections=source?.catalog.sections.filter(s=>s.listId===listId)??[];
 const valid=!!list&&(!sectionId||sections.some(s=>s.id===sectionId));
 const plan=source&&listId&&valid?bulkPropertyPlan([source.task],{listId,sectionId},source.catalog.lists,source.catalog.sections):null;
 guard.current.dirty=!!selection&&(!source||!valid||!!plan?.command);
 const reload=()=>{warn('');load(undefined);retry(n=>n+1)};
 const move=async()=>{
  if(!source||!plan?.command||issue||guard.current.busy)return;
  guard.current.busy=true;lock(true);
  try{
   try{await app.executeFromView(plan.command,source.version)}
   catch(error){
    if(error instanceof Error&&error.message==='batch participant locked'){
     warn('任务参与了待确认的批量操作，暂时不能移动。');return;
    }
    if(error instanceof Error&&error.message==='view-changed'){warn(changed);return}
    const current=await app.find(id);
    if(current?.kind!=='task'||current.listId!==listId||current.sectionId!==sectionId||current.status==='deleted'){
     warn('尚未确认移动结果，请重新读取后核对位置。');return;
    }
   }
   guard.current.dirty=false;saved();
  }catch{warn('未能核对保存结果，请重新读取任务。')}
  finally{guard.current.busy=false;lock(false)}
 };
 return <PhoneDialog title="移动任务" back={back}>
  <section className="phone-detail phone-move">
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy}>取消</button>
    <h2 data-initial-focus tabIndex={-1}>移动任务</h2>
    <button type="button" onClick={()=>void move()} disabled={busy||!!issue||!plan?.command}>{busy?'移动中':'移动'}</button>
   </header>
   {issue&&<div role="alert" className="phone-write-error">{issue}<button disabled={busy} onClick={reload}>重新读取</button></div>}
   <div className="phone-editor">
    {!source&&!issue&&<p role="status" className="phone-wait">正在读取可用清单…</p>}
    {source&&listId&&<>
     <h3 className="phone-move-title">{source.task.title}</h3>
     <div ref={preview} className="phone-move-preview" role="status">
      {plan?.rows[0]?<>
       <span>{plan.rows[0].beforeLabel}</span><ChevronRight size={16}/><strong>{plan.rows[0].afterLabel}</strong>
      </>:valid?<span>当前位于 {list?.name} · {sections.find(s=>s.id===sectionId)?.name??'未分组'}</span>:<span>原目标已不可用，请重新选择。</span>}
     </div>
     {plan?.rows[0]?.warning&&<p className="phone-meta">{plan.rows[0].warning}</p>}
     {!!sections.length&&<label className="phone-move-section">目标分组
      <select aria-label="目标分组" value={sectionId??''} disabled={busy||!!issue}
       onChange={e=>select({listId,sectionId:sections.find(s=>s.id===e.target.value)?.id??null})}>
       {!valid&&sectionId&&<option disabled value={sectionId}>请重新选择</option>}
       <option value="">未分组</option>
       {sections.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
     </label>}
     <PhoneListChoices lists={source.catalog.lists} selected={listId} disabled={busy||!!issue}
      choose={row=>{
       select({listId:row.id,sectionId:row.id===source.task.listId?source.task.sectionId:null});
       preview.current?.scrollIntoView({block:'nearest'});
      }}/>
    </>}
   </div>
  </section>
 </PhoneDialog>;
}
