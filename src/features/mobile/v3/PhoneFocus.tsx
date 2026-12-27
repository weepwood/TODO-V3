import {useState} from 'react';
import {ChevronRight,ListTodo,Pause,Play,Square,Timer} from 'lucide-react';
import type {Command,Cursor,EntityId,FocusRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {newEntityId} from '../../tasks/v3/task-intents.ts';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import {usePhoneTime,type usePhoneFocus} from './usePhoneFocus.ts';
import {clockText,focusMinutes,timerPresentation} from './phone-focus.ts';
import './phone-focus.css';

type Props={
 app:V3Application;version:Cursor;focus:ReturnType<typeof usePhoneFocus>;selected:EntityId|null;
 pick:()=>void;initialMinutes:number;blocked:boolean;refresh:()=>void;guard:LeaveGuard;
};
type Submit=(command:Command,message?:string)=>void;
const presets=[15,25,45];

export function PhoneActiveFocus({timer,title,visit}:{timer:FocusRow;title?:string;visit:()=>void}){
 const {label,seconds}=timerPresentation(timer,usePhoneTime(timer));
 return <button className="phone-active-focus" aria-label="返回专注计时" onClick={visit}>
  <Timer size={19}/><span>{title||label}</span><span>{title&&timer.clock?.pausedAt?'已暂停 ':''}{clockText(seconds)}</span><ChevronRight size={18}/>
 </button>;
}

function Dial({seconds,status,progress}:{seconds:number;status:string;progress:number|null}){
 const time=clockText(seconds);
 return <div className="phone-dial" data-long={time.length>5}>
  <svg viewBox="0 0 220 220" aria-hidden="true" fill="none" strokeWidth={5}>
   <circle cx="110" cy="110" r="104" stroke="var(--line)"/>
   {progress!==null&&<circle cx="110" cy="110" r="104" stroke="var(--accent)" pathLength={1}
    strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset={progress} transform="rotate(-90 110 110)"/>}
  </svg>
  <strong role="timer" aria-live="off">{time}</strong>
  <span role="status">{status}</span>
 </div>;
}

function Running({timer,own,blocked,submit}:{timer:FocusRow;own:boolean;blocked:boolean;submit:Submit}){
 const {paused,seconds,label,progress,active,canFinish}=timerPresentation(timer,usePhoneTime(timer));
 const target={id:timer.id,baseRevision:timer.revision};
 const pause=()=>submit({...target,type:paused?'focus.resume':'focus.pause',at:new Date().toISOString()});
 const finish=()=>{
  const now=Date.now();
  if(!timerPresentation(timer,now).canFinish)return;
  if(timer.cycle&&!window.confirm('保存当前阶段并停止本次连续专注？'))return;
  submit({...target,type:'focus.finish',endedAt:new Date(now).toISOString()},'专注已保存到本机');
 };
 const cancel=()=>{
  if(window.confirm('取消这次专注？已计时的部分不会保存。'))
   submit({...target,type:'focus.cancel',endedAt:new Date().toISOString()},'已取消专注');
 };
 return <>
  <Dial seconds={seconds} status={label} progress={progress}/>
  {timer.cycle&&<p className="phone-focus-hint">第 {timer.cycle.round} / {timer.cycle.rounds} 轮 · {timer.cycle.phase==='break'?'休息':'专注'}</p>}
  {own?<><div className="phone-focus-actions">
   <button type="button" disabled={blocked} onClick={pause}>
    {paused?<Play size={17}/>:<Pause size={17}/>}{paused?'继续专注':'暂停专注'}
   </button>
   <button className="phone-primary" type="button" disabled={blocked||!canFinish} onClick={finish}>
    <Square size={16}/>{timer.habitBinding?'仅保存专注':'结束并保存'}
   </button>
  </div>
  <p className="phone-focus-hint">{active<60000?'累计满 1 分钟后可以保存':!canFinish?'本次专注超过 24 小时，无法保存。':
    '已计时 '+clockText(Math.floor(active/1000))+'，不含暂停时间'}</p>
  {timer.habitBinding&&<p className="phone-focus-hint">此处只保存专注。同步记录到习惯请在桌面工作区操作。</p>}
  <button className="phone-focus-cancel" disabled={blocked} onClick={cancel}>取消专注</button></>:
  <><p className="phone-focus-hint">其他设备正在计时</p>
   <button className="phone-primary" disabled={blocked} onClick={()=>{
    if(window.confirm('将进行中的专注转移到此设备？'))submit({...target,type:'focus.takeover'});
   }}>接管专注</button></>}
 </>;
}

export default function PhoneFocus({app,version,focus,selected,pick,initialMinutes,blocked,guard,refresh}:Props){
 const [countdown,chooseMode]=useState(true),[text,setText]=useState(String(initialMinutes));
 const [custom,customize]=useState(!presets.includes(initialMinutes));
 const [submitted,mark]=useState<Cursor>(),[message,say]=useState(''),[error,warn]=useState('');
 const {status,ready,failed}=focus;
 const disabled=blocked||!ready||submitted===version;
 const timer=status?.timer;
 const minutes=focusMinutes(text);
 const submit=async(command:Command,success='')=>{
  if(guard.current.busy||disabled)return;
  guard.current.busy=true;mark(version);warn('');say('');
  try{
   await app.executeFromView(command,version);
   say(success);
  }catch{
   warn('无法确认这次操作，请核对最新的计时状态。');
   mark(undefined);focus.retry();refresh();
  }finally{guard.current.busy=false}
 };
 const start=()=>{
  if(disabled||timer||countdown&&!minutes||selected&&!status?.task)return;
  void submit({type:'focus.start',id:newEntityId(),taskId:selected,startedAt:new Date().toISOString(),
   ...(countdown&&minutes?{targetMinutes:minutes}:{})});
 };
 return <section className="phone-focus" aria-label="专注计时" aria-busy={!ready&&!failed}>
  {failed&&<div role="alert">计时状态读取失败。<button onClick={()=>{focus.retry();refresh()}}>重新读取</button></div>}
  {error&&<div role="alert">{error}</div>}
  {!status&&!failed&&<p className="phone-wait" role="status">正在读取计时…</p>}
  {status&&<>
   {timer&&status.task&&<p className="phone-focus-task"><ListTodo size={18}/><span>{status.task.title}</span></p>}
   {timer?<Running timer={timer} own={status.own} blocked={disabled} submit={submit}/>:<>
    <div className="phone-focus-mode" role="group" aria-label="计时方式">
     <button disabled={disabled} aria-pressed={countdown} onClick={()=>chooseMode(true)}>倒计时</button>
     <button disabled={disabled} aria-pressed={!countdown} onClick={()=>chooseMode(false)}>正计时</button>
    </div>
    <Dial seconds={countdown&&minutes?minutes*60:0} status="准备开始" progress={countdown&&minutes?0:null}/>
    {countdown&&<>
     <div className="phone-focus-presets">
      {presets.map(n=><button key={n} type="button" aria-label={n+' 分钟'} aria-pressed={!custom&&minutes===n} disabled={disabled}
       onClick={()=>{customize(false);setText(String(n))}}>{n}</button>)}
      <label><input value={custom?text:''} placeholder="自定" disabled={disabled} inputMode="numeric" aria-label="自定义分钟数" aria-invalid={!minutes}
       onChange={event=>{customize(true);setText(event.target.value)}}/> 分钟</label>
     </div>
     {!minutes&&<p role="alert">请输入 1 到 1440 的整数分钟数。</p>}
    </>}
    <button className="phone-focus-binding" type="button" aria-label="关联任务" disabled={disabled} onClick={pick}>
     <ListTodo size={19}/><span>{status.task?.title??(selected?'重新选择任务':'关联任务')}</span><ChevronRight size={18}/>
    </button>
    {selected&&!status.task&&<p role="alert">所选任务已完成或不可用，请重新选择或取消关联。</p>}
    <button className="phone-primary" type="button" onClick={start} disabled={disabled||countdown&&!minutes||!!selected&&!status.task}>
     <Play size={18}/>{selected?'开始任务专注':'开始专注'}
    </button>
    {message&&<p className="phone-focus-hint" role="status">{message}</p>}
   </>}
  </>}
 </section>;
}
