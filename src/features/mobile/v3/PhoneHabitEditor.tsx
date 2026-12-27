import {useRef,useState} from 'react';
import {canonical,habitCanRecord,habitStatus,habitTargetAt,validText} from '../../../core/v3/contracts.ts';
import type {Command,HabitRow,HabitStatus} from '../../../core/v3/contracts.ts';
import {dayKey,shiftDay} from '../../../core/civil-date.ts';
import {formInteger,integerFeedback} from '../../../core/v3/form-validation.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {HABIT_AMOUNT_MAX,habitLabels} from '../../tasks/v3/habit-entry-ui.ts';
import {newEntityId} from '../../tasks/v3/task-intents.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {PhoneDialog} from './PhoneDialog.tsx';

type Props={app:V3Application;row?:HabitRow;today:string;guard:LeaveGuard;back:()=>void;saved:(row:HabitRow)=>void};
type Change=Extract<Command,{type:'habit.create'|'habit.edit'|'habit.lifecycle'|'habit.target'}>;

function applied(row:HabitRow,change:Change){
 switch(change.type){
  case 'habit.create':return row.id===change.id;
  case 'habit.edit':return row.name===change.name;
  case 'habit.lifecycle':return habitStatus(row,change.day)===change.status&&habitStatus(row)===change.status;
  case 'habit.target':return habitTargetAt(row,shiftDay(change.day,1))===change.target;
 }
}

export default function PhoneHabitEditor({app,row,today,guard,back,saved}:Props){
 const [day]=useState(today),tomorrow=shiftDay(day,1);
 const initialTarget=row?String(habitTargetAt(row,tomorrow)):'';
 const initialStatus=row?habitStatus(row):'active';
 const [field,choose]=useState<'name'|'target'|'status'>('name');
 const [text,type]=useState(row?.name??''),[mode,select]=useState(row?.mode??'binary');
 const [unit,setUnit]=useState(row?.unit??''),[target,setTarget]=useState(initialTarget);
 const [status,setStatus]=useState<HabitStatus>(initialStatus);
 const [busy,lock]=useState(false),[message,warn]=useState(''),[pending,verify]=useState<Change>();
 const composing=useRef(false);
 const name=text.trim(),quantity=mode==='quantity',number=quantity&&(!row||field==='target');
 const validName=validText(name,200,true),validUnit=validText(unit.trim(),32,true);
 const error=number?integerFeedback(target,1,HABIT_AMOUNT_MAX):'';
 const changedDay=!!row&&field!=='name'&&day!==today;
 const dirty=row?(field==='name'?name!==row.name:field==='status'?status!==initialStatus:Number(target)!==Number(initialTarget)):
  !!name||!!unit||!!target;
 const disabled=!dirty||!!error||changedDay||field==='name'&&!validName||!row&&quantity&&!validUnit;
 const frozen=busy||!!pending;
 const title=row?'管理习惯':'新建习惯';
 guard.current.dirty=dirty||!!pending;
 const change=():Change=>{
  if(!row)return {type:'habit.create',id:newEntityId(),name,mode,target:quantity?formInteger(target,1,HABIT_AMOUNT_MAX):1,unit:quantity?unit.trim():''};
  const base={id:row.id,baseRevision:row.revision};
  if(field==='status')return {...base,type:'habit.lifecycle',status,day};
  if(field==='target')return {...base,type:'habit.target',day,target:formInteger(target,1,HABIT_AMOUNT_MAX)};
  return {...base,type:'habit.edit',name,target:row.target,archived:row.archived};
 };
 const reconcile=async(command:Change)=>{
  const actual=await app.find(command.id);
  if(actual?.kind==='habit'&&applied(actual,command)){guard.current.dirty=false;saved(actual);return}
  verify(undefined);
  warn(actual&&row&&canonical(actual)!==canonical(row)?'习惯在别处已修改，请返回核对。':'未确认保存，输入已保留，请重试。');
 };
 const save=async()=>{
  if(guard.current.busy||composing.current||!pending&&disabled)return;
  guard.current.busy=true;lock(true);warn('');
  let receipt=pending;
  try{
   if(receipt){await reconcile(receipt);return}
   const version=await app.catalogVersion();
   if(row){
    const latest=await app.find(row.id);
    if(latest?.kind!=='habit'||canonical(latest)!==canonical(row)){
     warn('习惯在别处已修改。已保留输入，请返回核对。');return;
    }
    if(field!=='name'&&day!==dayKey()){warn('日期已变化，请重新打开后确认生效日期。');return}
   }
   const command=change();
   try{await app.executeFromView(command,version)}
   catch(error){
    if(error instanceof Error&&['view-changed','revision-conflict'].includes(error.message)){
     warn('内容已更新，请核对后重试。');return;
    }
    if(error instanceof Error&&error.message==='batch participant locked'){
     warn('此习惯参与了待确认的批量操作，请稍后再试。');return;
    }
   }
   receipt=command;verify(command);await reconcile(command);
  }catch{warn(receipt?'暂时无法核对结果，重新核对不会再写入。':'读取失败，请重试。')}
  finally{guard.current.busy=false;lock(false)}
 };
 const switchTo=(next:typeof field)=>{
  if(next===field||dirty&&!window.confirm('放弃本项未保存的修改？'))return;
  choose(next);warn('');type(row?.name??'');setStatus(initialStatus);setTarget(initialTarget);
 };
 return <PhoneDialog title={title} sheet back={back}>
  <form className="phone-compose phone-list-editor phone-habit-entry"
   onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
   onKeyDown={e=>{if(e.key==='Enter'&&(e.nativeEvent.isComposing||e.keyCode===229||composing.current))e.preventDefault()}}
   onSubmit={e=>{e.preventDefault();void save()}}>
   <header className="phone-bar">
    <button type="button" disabled={busy} onClick={back}>取消</button>
    <h2>{title}</h2>
    <button type="submit" disabled={busy||!pending&&disabled}>{pending?'重新核对':row?'保存':'创建'}</button>
   </header>
   {row?<div className="phone-habit-method">
    <button type="button" disabled={frozen} aria-pressed={field==='name'} onClick={()=>switchTo('name')}>名称</button>
    {quantity&&habitCanRecord(row,day)&&<button type="button" disabled={frozen} aria-pressed={field==='target'} onClick={()=>switchTo('target')}>目标</button>}
    <button type="button" disabled={frozen} aria-pressed={field==='status'} onClick={()=>switchTo('status')}>状态</button>
   </div>:<div className="phone-habit-method">
    <button type="button" disabled={frozen} aria-pressed={!quantity} onClick={()=>select('binary')}>打卡</button>
    <button type="button" disabled={frozen} aria-pressed={quantity} onClick={()=>select('quantity')}>计量</button>
   </div>}
   {field==='name'&&<>
    <label>习惯名称<input aria-label="习惯名称" data-initial-focus disabled={frozen} autoComplete="off" maxLength={400}
     value={text} onChange={e=>{type(e.target.value);warn('')}} placeholder={quantity?'例如，每日阅读':'例如，睡前拉伸'}/></label>
    {text&&!validName&&<p role="alert">名称不能为空，最多 200 个字符。</p>}
   </>}
   {number&&<>
    {row&&<p className="phone-meta">今天的目标为 {habitTargetAt(row,day)} {unit}。新目标从 {tomorrow} 起生效，已记录的目标不变。</p>}
    <label>{row?'明日起的目标（'+unit+'）':'每日目标'}<input aria-label="每日目标" inputMode="numeric" disabled={frozen} placeholder="例如，30"
     value={target} onChange={e=>{setTarget(e.target.value);warn('')}} autoComplete="off"/></label>
    {target&&error&&<p role="alert">{error}</p>}
    {!row&&<>
     <label>单位<input aria-label="单位" autoComplete="off" disabled={frozen} placeholder="例如，分钟、页、杯" maxLength={64}
      value={unit} onChange={e=>{setUnit(e.target.value);warn('')}}/></label>
     {unit&&!validUnit&&<p role="alert">单位不能为空，最多 32 个字符。</p>}
    </>}
   </>}
   {field==='status'&&<>
    <p className="phone-meta">状态从 {day} 生效。暂停和归档后，已有记录仍可查看和更正。</p>
    <div className="phone-habit-status">
     {(['active','paused','archived'] as const).map(key=><button type="button" key={key} disabled={frozen}
      aria-pressed={status===key} onClick={()=>{setStatus(key);warn('')}}>{habitLabels[key]}</button>)}
    </div>
   </>}
   {changedDay&&<p role="alert">日期已变化，请重新打开后确认生效日期。</p>}
   {message&&<p role="alert">{message}</p>}
  </form>
 </PhoneDialog>;
}
