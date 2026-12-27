import {useLayoutEffect,useRef,useState} from 'react';
import {validText,type ChecklistRow,type Cursor,type EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import './phone-checklist.css';

type Page=NonNullable<Awaited<ReturnType<V3Application['taskDetail']>>>;
type Props={updated:(page:Page)=>void;app:V3Application;row:ChecklistRow;version:Cursor;anchor?:EntityId;
 busy:boolean;lock:(value:boolean)=>void;dirty:(value:boolean)=>void;close:()=>void;done:()=>Promise<void>};

// Keep the text draft separate from task edits. A refresh may update a
// checkmark or position but must never silently replace a concurrent rename.
export function PhoneChecklistEdit({updated,app,row,version,anchor,busy,lock,dirty,close,done}:Props){
 const [base,adopt]=useState({row,version}),[text,type]=useState(row.text);
 const [issue,warn]=useState(''),[changed,offer]=useState<typeof base>();
 const field=useRef<HTMLTextAreaElement>(null),block=useRef(false);
 const valid=validText(text.trim(),1000,true),different=text.trim()!==base.row.text;
 const update=(value:string)=>{type(value);dirty(value!==base.row.text)};
 useLayoutEffect(()=>{
  field.current?.focus({preventScroll:true});
  field.current?.scrollIntoView({block:'center'});
 },[]);
 const run=async(work:()=>Promise<void>)=>{
  if(block.current||busy)return;
  block.current=true;lock(true);
  try{await work()}finally{block.current=false;lock(false)}
 };
 const refresh=()=>run(async()=>{
  try{
   const page=await app.taskDetail(row.taskId,anchor);
   const current=page?.checklist.find(r=>r.id===row.id);
   if(!page||page.task.id!==row.taskId||page.task.status==='deleted'||current?.taskId!==row.taskId){
    warn('当前页找不到这项，已保留输入。请复制内容后返回清单核对。');return;
   }
   updated(page);
   if(current.text===text.trim()){await done();return}
   const latest={row:current,version:page.viewVersion};
   if(current.text===base.row.text)adopt(latest);
   else offer(latest);
   warn('');
  }catch{warn('读取检查项失败，修改仍在这里。')}
 });
 const accept=(mine:boolean)=>{
  if(!changed)return;
  adopt(changed);offer(undefined);
  if(!mine)type(changed.row.text);
  dirty(mine&&text!==changed.row.text);
  field.current?.focus();
 };
 const submit=()=>run(async()=>{
  if(!valid||!different||changed||issue)return;
  const before=base.row;
  try{
   await app.executeFromView({type:'checklist.edit',id:before.id,baseRevision:before.revision,
    done:before.done,sortKey:before.sortKey,text:text.trim()},base.version);
  }catch(error){
   if(error instanceof Error&&error.message==='view-changed'){
    warn('检查清单已变化，请重新读取后核对。');return;
   }
   if(error instanceof Error&&error.message==='batch participant locked'){
    warn('这项修改还在等待确认，请稍后重新读取。');return;
   }
   warn('无法确认保存结果，请重新读取。');return;
  }
  await done();
 });
 return <div className="phone-step-editor" role="group" aria-label="编辑检查项">
  <label>检查项内容
   <textarea rows={2} ref={field} maxLength={2000} value={text} readOnly={busy}
    onChange={event=>update(event.target.value)} aria-invalid={!valid} aria-label="检查项内容"/>
  </label>
  {!valid&&<p role="alert">请输入 1 至 1000 个有效字符。</p>}
  {issue&&<div role="alert">{issue}<button type="button" disabled={busy} onClick={()=>void refresh()}>重新读取</button></div>}
  {changed&&<div className="phone-step-compare">
   <span role="status">这项内容已在其他地方修改</span><p>{changed.row.text}</p>
   <button type="button" disabled={busy} onClick={()=>accept(false)}>使用最新版</button>
   <button type="button" disabled={busy} onClick={()=>accept(true)}>保留我的修改</button>
  </div>}
  <div className="phone-step-actions">
   <button type="button" disabled={busy} onClick={close}>取消修改</button>
   <button type="button" disabled={busy||!different||!valid||!!issue||!!changed} onClick={()=>void submit()}>保存检查项</button>
  </div>
 </div>;
}
