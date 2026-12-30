import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {PhoneChecklistEdit} from './PhoneChecklistEdit.tsx';
import {ArrowUp,Check,ChevronDown,Pencil,Plus} from 'lucide-react';
import {validText,type ChecklistRow,type Command,type EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {checklistCapture} from '../../tasks/v3/checklist-capture.ts';

type Page=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type Props={app:V3Application;stepDirty:(value:boolean)=>void;initial:Page;pending:boolean;onPending:(value:boolean)=>void;text:string;onText:(value:string)=>void};

// Checklist commands have their own revisions. Refreshing them never replaces
// an unsaved title, note or date in the surrounding task editor.
export function PhoneChecklist({app,stepDirty,initial,pending,onPending,text,onText}:Props){
 const [page,setPage]=useState(initial);
 const [anchors,setAnchors]=useState<(EntityId|undefined)[]>([undefined]);
 const [expanded,expand]=useState(initial.checklist.length>0);
 const [editing,edit]=useState<EntityId>(),restore=useRef<EntityId|null>(null);
 const editorButton=useRef<HTMLButtonElement|null>(null);
 const [message,announce]=useState(''),[problem,warn]=useState('');
 const lock=useRef(false),composing=useRef(false),focus=useRef<HTMLInputElement>(null);
 const top=useRef<HTMLButtonElement>(null);
 // Wait for React to publish the new rows and re-enable the target.
 // A frame callback can run earlier when the browser is under load.
 const destination=useRef<'page'|'error'|'append'|null>(null);
 useLayoutEffect(()=>{
  if(pending||!destination.current)return;
  const next=destination.current;
  destination.current=null;
  if(next==='append'){
   if(document.activeElement===document.body||document.activeElement===focus.current)focus.current?.focus({preventScroll:true});
   return;
  }
  top.current?.scrollIntoView({block:'start'});
  if(next==='page')top.current?.focus({preventScroll:true});
 },[pending,page,problem,message]);
 useLayoutEffect(()=>{
  if(editing||pending||!restore.current)return;
  const target=editorButton.current??top.current;
  restore.current=null;target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest'});
 },[editing,pending,page]);
 const task=initial.task.id,summary=page.checklistSummary;
 const capture=useMemo(()=>checklistCapture(app,task),[app,task]);
 const disabled=pending||!!problem||!!editing,valid=validText(text.trim(),1000,true);
 const fail=(text:string)=>{
  destination.current='error';
  warn(text);
 };
 const run=async(work:()=>Promise<void>)=>{
  if(lock.current||pending)return;
  lock.current=true;onPending(true);warn('');announce('');
  try{await work()}finally{lock.current=false;onPending(false)}
 };
 const read=async(next:(EntityId|undefined)[],afterWrite=false)=>{
  try{
   const updated=await app.taskDetail(task,next.at(-1));
   if(!updated||updated.task.status==='deleted')throw Error('missing task');
   if(!afterWrite&&next.length>1&&updated.viewVersion!==page.viewVersion){
    fail('检查清单已变化，请重新读取。');return;
   }
   if(!afterWrite)destination.current='page';
   setPage(updated);setAnchors(next);
  }catch{
   fail(afterWrite?'检查项已保存，重新读取后可查看最新内容。':'读取检查清单失败，请重试。');
  }
 };
 const reread=()=>run(async()=>{
  try{
   const applied=await capture.reconcile();
   if(applied&&applied===text.trim())onText('');
  }catch{fail('无法核对上次添加的检查项，请重新读取。');return}
  await read([undefined]);
 });
 const write=(command?:Command)=>run(async()=>{
  try{
   if(command)await app.executeFromView(command,page.viewVersion);
   else await capture.append(text.trim(),page.viewVersion);
  }catch(error){
   const reason=error instanceof Error?error.message:'';
   if(reason==='batch participant locked')fail('该检查项属于尚未同步确认的批量操作。请在确认后重新读取。');
   else if(reason==='检查清单超出10000项安全读取预算')fail('检查清单超过 10000 项，暂时无法添加。请先精简清单。');
   else if(reason.startsWith('检查项排序空间已耗尽'))fail('无法在末尾添加检查项，请先在桌面端调整顺序。');
   else fail('检查清单可能已变化。请重新读取后核对，输入仍保留。');
   return;
  }
  if(!command)onText('');
  await read(anchors,true);
  if(!command&&destination.current!=='error'){
   destination.current='append';
   announce('已添加到清单末尾');
  }
 });
 const close=()=>{stepDirty(false);restore.current=editing??null;edit(undefined)};
 const saved=async()=>{
  close();
  await read(anchors,true);
  if(destination.current!=='error')announce('已更新检查项');
 };
 const toggle=(row:ChecklistRow)=>write({
  type:'checklist.edit',id:row.id,baseRevision:row.revision,text:row.text,sortKey:row.sortKey,done:!row.done
 });
 const add=()=>{
  if(!valid||disabled||composing.current)return;
  void write();
 };
 const next=page.nextChecklist;
 return <section className="phone-card phone-checklist" aria-label="检查清单" aria-busy={pending}>
  <button type="button" ref={top} className="phone-section-title" aria-expanded={expanded} onClick={()=>expand(!expanded)} disabled={pending||!!editing}>
   <strong>检查清单</strong>
   <span>{summary?summary.done+' / '+summary.total:'第 '+anchors.length+' 页'}</span>
   {!expanded&&text&&<span>尚未添加</span>}
   {expanded?<ChevronDown size={18}/>:<Plus size={18}/>}
  </button>
  {expanded&&<>
   {problem&&<div role="alert">{problem}<button type="button" disabled={pending}
    onClick={()=>void reread()}>重新读取</button></div>}
   <ul>
    {page.checklist.map(row=><li key={row.id}>
     {editing===row.id?<PhoneChecklistEdit row={row} app={app} anchor={anchors.at(-1)} version={page.viewVersion}
      updated={setPage} dirty={stepDirty} busy={pending} lock={onPending} done={saved} close={close}/>:<>
     <button type="button" role="checkbox" aria-checked={row.done}
     disabled={disabled} onClick={()=>void toggle(row)}>
     <span>{row.done&&<Check size={15} strokeWidth={3}/>}</span><span>{row.text}</span>
     </button>
     <button type="button" className="phone-step-open" aria-label={'编辑检查项 '+row.text}
      ref={restore.current===row.id?editorButton:undefined} disabled={disabled} onClick={()=>{announce('');edit(row.id)}}>
      <Pencil size={16}/>
     </button>
     </>}
    </li>)}
   </ul>
   {(next||anchors.length>1)&&<div className="phone-pages">
    {anchors.length>1&&<button type="button" disabled={disabled} onClick={()=>void run(()=>read(anchors.slice(0,-1)))}>上一页检查项</button>}
    {next&&<button type="button" disabled={disabled} onClick={()=>void run(()=>read([...anchors,next]))}>下一页检查项</button>}
   </div>}
   <form onSubmit={event=>{event.preventDefault();add()}}>
    <input ref={focus} aria-label="新检查项" placeholder="添加检查项" value={text} maxLength={2000} readOnly={pending||!!editing}
     enterKeyHint="done" autoComplete="off" onChange={e=>{onText(e.target.value);announce('')}}
     onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
     onKeyDown={e=>{if(e.key==='Enter'&&(e.nativeEvent.isComposing||composing.current||e.keyCode===229))e.preventDefault()}}/>
    <button type="submit" aria-label="添加检查项" disabled={disabled||!valid}><ArrowUp size={20}/></button>
   </form>
   {text.trim()&&!valid&&<p role="alert">检查项最多 1000 个字符，请检查内容。</p>}
   {message&&<p className="phone-meta" role="status">{message}</p>}
  </>}
 </section>;
}
