import {useEffect,useState} from 'react';
import {ArrowUpRight,Check,ChevronRight,Monitor,Moon,Sun,Timer} from 'lucide-react';
import type {UiPreferences} from '../../tasks/v3/ui-preferences.ts';
import {FOCUS_CYCLE_KEY,focusCycleSnapshot,saveFocusMinutes,type FocusSnapshot} from '../../tasks/v3/focus-preferences.ts';
import {formInteger,integerFeedback} from '../../../core/v3/form-validation.ts';
import {PhoneDialog} from './PhoneDialog.tsx';
import type {LeaveGuard} from './usePhoneNavigation.ts';
import './phone-settings.css';

const themes=[['system','跟随系统',Monitor],['light','浅色',Sun],['dark','深色',Moon]] as const;
type Theme=typeof themes[number][0];
export type PhoneTheme={theme:string;onTheme:(choice:Theme)=>void;error?:string};
type Props={editing:boolean;preferences:UiPreferences;appearance?:PhoneTheme;editTime:(snapshot:FocusSnapshot)=>void;desktop:string};

export function PhoneSettings({editing,appearance,preferences,editTime,desktop}:Props){
 const [warning,warn]=useState(''),[saved,update]=useState<FocusSnapshot>();
 useEffect(()=>{
  const read=()=>{try{update(focusCycleSnapshot(preferences))}catch{update(undefined)}};
  read();
  const off=preferences.subscribe?.(FOCUS_CYCLE_KEY,read);
  window.addEventListener('pageshow',read);
  return ()=>{off?.();window.removeEventListener('pageshow',read)};
 },[preferences,editing]);
 const theme=(next:Theme)=>{
  try{warn('');appearance?.onTheme(next)}
  catch{warn('外观未保存，请检查本机存储后再试。')}
 };
 const open=()=>{
  try{const snapshot=focusCycleSnapshot(preferences);warn('');update(snapshot);editTime(snapshot)}
  catch{warn('专注设置无法读取，原设置未更改。请检查本机存储。')}
 };
 return <div className="phone-settings">
  {appearance&&<section className="phone-menu" aria-label="外观">
   <h2>外观</h2>
   {themes.map(([key,label,Icon])=><button key={key} type="button" aria-pressed={key===appearance.theme}
    onClick={()=>theme(key)}><Icon/><span>{label}</span>{key===appearance.theme&&<Check/>}</button>)}
   {appearance.error&&<p role="alert">{appearance.error}</p>}
  </section>}
  <section className="phone-menu">
   <h2>专注</h2>
   <button type="button" aria-label="默认专注时长" onClick={open}>
    <Timer/><span>默认专注时长</span><small>{saved?saved.value.focusMinutes+' 分钟':'重新读取'}</small><ChevronRight/>
   </button>
   <p className="phone-meta">下次打开专注计时时使用，进行中的计时保持不变。</p>
  </section>
  {warning&&<p role="alert">{warning}</p>}
  <section className="phone-menu">
   <h2>更多设置</h2>
   <a href={desktop}><Monitor/><span>打开桌面设置与数据管理</span><ArrowUpRight/></a>
   <p className="phone-meta">将在当前标签页切换到桌面工作区。</p>
  </section>
 </div>;
}

type DurationProps={initial:FocusSnapshot;preferences:UiPreferences;guard:LeaveGuard;back:()=>void;saved:()=>void};
export function PhoneFocusDuration({initial,preferences,guard,back,saved}:DurationProps){
 const [snapshot,update]=useState(initial),[text,type]=useState(String(initial.value.focusMinutes));
 const [message,warn]=useState(''),[busy,lock]=useState(false);
 const error=integerFeedback(text,1,180);
 const dirty=text!==String(snapshot.value.focusMinutes);
 guard.current.dirty=dirty;
 const change=(next:string)=>{type(next);warn('')};
 const submit=async()=>{
  if(guard.current.busy||!dirty||error)return;
  guard.current.busy=true;lock(true);
  try{
   const minutes=formInteger(text,1,180);
   if(!await saveFocusMinutes(preferences,snapshot,minutes)){
    const latest=focusCycleSnapshot(preferences);
    if(latest.value.focusMinutes!==minutes){
     update(latest);warn('设置有变化，当前为 '+latest.value.focusMinutes+' 分钟。已保留输入，请核对后再保存。');return;
    }
   }
   guard.current.dirty=false;saved();
  }catch{warn('时长未保存，输入已保留，请重试。')}
  finally{guard.current.busy=false;lock(false)}
 };
 return <PhoneDialog title="默认专注时长" sheet back={back}>
  <form className="phone-compose phone-list-editor" onSubmit={e=>{e.preventDefault();void submit()}}>
   <header className="phone-bar">
    <button type="button" disabled={busy} onClick={back}>取消</button>
    <h2>默认专注时长</h2>
    <button type="submit" disabled={busy||!dirty||!!error}>保存</button>
   </header>
   <label>分钟<input data-initial-focus aria-label="专注分钟数" inputMode="numeric" autoComplete="off"
    value={text} enterKeyHint="done" disabled={busy} onChange={e=>change(e.target.value)} onFocus={e=>e.target.select()}/></label>
   <div className="phone-duration-presets">{[15,25,45].map(n=><button type="button" key={n} aria-pressed={text===String(n)}
    onClick={()=>change(String(n))} disabled={busy}>{n} 分钟</button>)}</div>
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="alert">{message}</p>}
  </form>
 </PhoneDialog>;
}
