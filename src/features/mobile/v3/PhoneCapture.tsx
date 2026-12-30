import {useRef,useState} from 'react';
import {CapturePlanChoice,CapturePlanDetails,useCapturePlan,type CaptureTag} from './PhoneCapturePlan.tsx';
import {ArrowUp,Flag,List} from 'lucide-react';
import type {Cursor,EntityId,ListRow,Priority} from '../../../core/v3/contracts.ts';
import {validText} from '../../../core/v3/contracts.ts';
import {dayKey} from '../../../core/civil-date.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from '../../tasks/v3/ui-preferences.ts';
import {captureIntent,captureDefaultFields} from '../../tasks/v3/task-defaults.ts';
import {submitCaptureRequest,type CaptureIssue,type CaptureSubmission} from '../../tasks/v3/capture-result.ts';
import {priorityFromInput} from '../../tasks/v3/task-intents.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {useGrowingInput} from './useGrowingInput.ts';
import {PhoneCaptureList} from './PhoneCaptureList.tsx';
import {PhoneDialog} from './PhoneDialog.tsx';
import {priorityNames} from './PhoneRows.tsx';

type Props={
 tag?:CaptureTag;initialPriority?:Priority;searchable:boolean;picking:boolean;pick:()=>void;refresh:()=>void;
 app:V3Application;preferences:UiPreferences;lists:ListRow[];initialList:ListRow;today:boolean;date?:string;
 version:Cursor;guard:LeaveGuard;back:()=>void;saved:(id:EntityId)=>void;
};

export default function PhoneCapture({app,preferences,lists,initialList,today,date,tag,initialPriority,version,guard,back,saved,searchable,picking,pick,refresh}:Props){
 const [title,setTitle]=useState(''),[choice,setList]=useState(initialList);
 const plan=useCapturePlan(today,date,tag);
 const [priority,setPriority]=useState<Priority|undefined>(initialPriority),[literal,setLiteral]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [retry,setRetry]=useState<CaptureIssue>();
 const composing=useRef(false),[composingText,setComposingText]=useState(false);
 const list=choice.id;
 const input=useGrowingInput(picking?undefined:title);
 const locked=!!retry||busy,conflict=retry?.kind==='conflict';
 const valid=validText(title.trim(),1000,true);
 const readIntent=()=>{
  const day=dayKey();
  return captureIntent(preferences,list,day,title,literal,Date.now(),{...plan.context(day),priority});
 };
 const intent=valid&&!composingText?readIntent():undefined,preview=intent?.preview;
 const defaults=captureDefaultFields(preferences,list,dayKey());
 const parsed=!literal&&preview?.parsed;
 const explicitDay=!!parsed&&!!parsed.date&&!preview?.usesClockDay;
 const invalidDay=plan.invalid&&!explicitDay;
 const parsedPriority=parsed&&parsed.priority;
 guard.current.dirty=!!title.trim()||!!retry;
 const submit=async()=>{
  if(guard.current.busy||composing.current||conflict||(!retry&&(invalidDay||!intent||intent.error)))return;
  guard.current.busy=true;setBusy(true);setError('');
  try{
   let source:CaptureSubmission|undefined=retry;
   if(!source){
    const latest=readIntent();
    if(intent?.fingerprint!==latest.fingerprint){setError('日期或清单默认值已变化，请核对后再添加。');return}
    source=latest;
   }
   const result=await submitCaptureRequest(app,{
    title,listId:list,literal,priority,tagId:plan.tagged?tag?.id:undefined,
    date:plan.choice==='custom'?plan.custom:plan.choice==='selected'?date:plan.choice
   },source,version);
   if(result.kind==='saved'){guard.current.dirty=false;saved(result.id);return}
   if(result.kind==='retryable'){setRetry(undefined);refresh()}
   else setRetry(result);
   setError(result.message);
  }catch{
   setError('还没有确认添加结果。请重试，同一笔请求只会添加一次。');
  }finally{guard.current.busy=false;setBusy(false)}
 };
 if(picking)return <PhoneCaptureList app={app} version={version} selected={list} back={back}
  refresh={refresh} choose={row=>{setList(row);setError('');back()}}/>;
 return <PhoneDialog title="添加任务" sheet back={back}>
  <form className="phone-compose" onSubmit={event=>{event.preventDefault();void submit()}}>
   <header className="phone-bar">
    <button type="button" onClick={back} disabled={busy}>取消</button>
    <h2>添加任务</h2>
    <button type="submit" aria-label={conflict?'添加冲突':retry?'重试添加':'确认添加'} className="phone-send"
     disabled={busy||conflict||(!retry&&(invalidDay||!intent||!!intent.error))}>{conflict?'冲突':retry?'重试':<ArrowUp size={22}/>}</button>
   </header>
   <div className="phone-card phone-entry">
    <textarea ref={input} rows={1} data-initial-focus aria-label="任务名称" enterKeyHint="done" placeholder="准备做什么？" value={title} maxLength={2000}
     disabled={locked} autoComplete="off"
     onCompositionStart={()=>{composing.current=true;setComposingText(true)}}
     onCompositionEnd={()=>{composing.current=false;setComposingText(false)}}
     onKeyDown={e=>{
      if(e.key!=='Enter')return;
      if(e.nativeEvent.isComposing||e.keyCode===229||composing.current)return;
      e.preventDefault();void submit();
     }}
     onChange={event=>{setTitle(event.target.value.replace(/[\r\n]+/g,' '));setLiteral(false);setError('')}}/>
    {title.trim()&&!valid&&<p role="alert">请检查任务名称，最多 1000 个字符。</p>}
    {preview&&<div className="phone-recognized">
     <div role="status">{literal?'按原文添加':invalidDay?'请选择日期后核对识别结果':preview.error||[preview.parsed.title,preview.parsed.date,preview.parsed.time,
      preview.parsed.priority?priorityNames[preview.parsed.priority]:'',preview.parsed.points===undefined?'':preview.parsed.points+' 积分',
      preview.reminder?'含默认提醒':''].filter(Boolean).join(' · ')}</div>
     <button type="button" disabled={locked} onClick={()=>setLiteral(!literal)}>{literal?'恢复识别':'保留原文'}</button>
    </div>}
   </div>
   <div className="phone-card">
    <div className="phone-choices">
     {searchable?<button type="button" aria-label="选择所在清单" aria-description={choice.name}
      disabled={locked||composingText} onClick={pick}>
      <List size={18}/><span>{choice.name}</span>
     </button>:<label><List size={18}/><select aria-label="所在清单" value={list} disabled={locked}
      onChange={e=>{const next=lists.find(l=>l.id===e.target.value);if(next)setList(next)}}>
      {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
     </select></label>}
     <CapturePlanChoice plan={plan} preview={preview} literal={literal} locked={locked} defaultDate={defaults.initial?.startDate}/>
     <label><Flag size={17}/><select aria-label="优先级" value={parsedPriority||(priority??'')} disabled={locked||!!parsedPriority}
      onChange={e=>setPriority(e.target.value===''?undefined:priorityFromInput(e.target.value))}>
      <option value="">{defaults.priority?priorityNames[defaults.priority]:'优先级'}</option>{priorityNames.map((name,i)=><option key={i} value={i}>{name}</option>)}
     </select></label>
    </div>
    <CapturePlanDetails plan={plan} locked={locked} explicit={explicitDay}/>
   </div>
   {error&&<p role="alert">{error}</p>}
  </form>
 </PhoneDialog>;
}
