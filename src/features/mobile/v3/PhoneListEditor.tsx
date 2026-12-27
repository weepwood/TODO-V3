import {useRef,useState} from 'react';
import {validText,type EntityId,type ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {planCatalogEdit} from '../../tasks/v3/catalog-edit.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneDialog} from './PhoneDialog.tsx';

type Props={app:V3Application;row?:ListRow;guard:LeaveGuard;back:()=>void;saved:(list:ListRow)=>void};
type Receipt={id:EntityId;name:string;accepted:boolean};

export default function PhoneListEditor({app,row,guard,back,saved}:Props){
 const [base,update]=useState(row),[text,type]=useState(row?.name??''),[first,add]=useState('');
 const [pending,check]=useState<Receipt>(),[busy,lock]=useState(false),[message,warn]=useState('');
 const composing=useRef(false);
 const name=text.trim(),task=first.trim();
 const title=row?'重命名清单':'新建清单';
 const dirty=name!==(base?.name??'')||!!task;
 const validName=validText(name,200,true),validTask=!task||validText(task,1000,true);
 guard.current.dirty=dirty||!!pending;
 const finish=(list:ListRow)=>{guard.current.dirty=false;saved(list)};
 const changed=(list:ListRow)=>{
  update(list);
  warn('当前名称已变为「'+list.name+'」。已保留你的输入，请核对后再保存。');
 };
 // A readback failure must not turn a successfully created list into a
 // second creation. Only read the ID returned by the original plan.
 const verify=async(receipt:Receipt)=>{
  const result=await app.find(receipt.id);
  if(result?.kind==='list'){
   if(!row||result.name===receipt.name){finish(result);return}
   check(undefined);
   if(result.revision===base?.revision)warn('名称未更新，已保留输入，请重试。');
   else changed(result);
   return;
  }
  if(receipt.accepted||row){warn('暂时找不到这份清单。请重新核对，或返回查看最新内容。');return}
  check(undefined);warn('未找到新清单，输入已保留，请重试。');
 };
 const save=async()=>{
  if(guard.current.busy||composing.current||!pending&&(!validName||!validTask||!dirty))return;
  guard.current.busy=true;lock(true);warn('');
  let seen=pending;
  try{
   if(seen){await verify(seen);return}
   const version=await app.catalogVersion();
   if(base){
    const current=await app.find(base.id);
    if(current?.kind!=='list'){warn('清单已不可用，输入已保留。');return}
    if(current.name===name){finish(current);return}
    if(current.revision!==base.revision){changed(current);return}
   }
   const edit=planCatalogEdit({kind:'list',mode:base?'rename':'create',row:base,version},
    {name,firstTask:task,folder:null});
   const id=edit.destination?.listId??base?.id;
   if(!id)throw Error('missing list');
   seen={id,name,accepted:false};
   try{
    if(edit.commands.length===2)await app.executeTransaction(edit.commands,version);
    else await app.executeFromView(edit.commands[0],version);
    seen={...seen,accepted:true};
   }catch(error){
    if(error instanceof Error&&error.message==='batch participant locked'){
     warn('清单参与了尚未同步确认的批量操作，暂时不能改名。');return;
    }
    if(error instanceof Error&&['view-changed','revision-conflict'].includes(error.message)){
     warn('内容已更新，输入已保留。请再核对一次。');return;
    }
   }
   check(seen);await verify(seen);
  }catch{
   warn(seen?'暂时无法核对保存结果。重新核对不会再写入。':'清单读取失败，请重试。');
  }finally{guard.current.busy=false;lock(false)}
 };
 const frozen=busy||!!pending;
 return <PhoneDialog title={title} sheet back={back}>
  <form className="phone-compose phone-list-editor"
   onSubmit={event=>{event.preventDefault();void save()}}
   onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
   onKeyDown={event=>{
    if(event.key==='Enter'&&(event.nativeEvent.isComposing||event.keyCode===229||composing.current))event.preventDefault();
   }}>
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy}>取消</button>
    <h2>{title}</h2>
    <button type="submit" disabled={busy||!pending&&(!validName||!validTask||!dirty)}>
     {pending?'重新核对':row?'保存':'创建'}
    </button>
   </header>
   <label>清单名称<input aria-label="清单名称" placeholder="例如，个人学习" data-initial-focus disabled={frozen}
    value={text} onChange={e=>{type(e.target.value);warn('')}} maxLength={400} autoComplete="off"/></label>
   {text&&!validName&&<p role="alert">名称不能为空，最多 200 个字符。</p>}
   {!row&&<label>第一条任务（可选）<input aria-label="第一条任务" placeholder="记下一件要做的事" disabled={frozen}
    value={first} onChange={e=>{add(e.target.value);warn('')}} maxLength={2000} autoComplete="off"/></label>}
   {!validTask&&<p role="alert">任务名称最多 1000 个字符。</p>}
   {task&&<p className="phone-meta">一起创建后，需等待同步确认才能修改这两项。</p>}
   {message&&<p role="alert">{message}</p>}
  </form>
 </PhoneDialog>;
}
