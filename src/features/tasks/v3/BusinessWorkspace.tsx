import {useEffect,useState,useCallback} from 'react';
import type {ComponentType} from 'react';
import {Clock,Play,Square,RotateCcw,ChevronLeft,ChevronRight} from 'lucide-react';
import {FocusCard,FocusHistory,HabitCard,HabitDayButton,HabitQuantityProgress} from '../../workspaces/LifeSurfaces.jsx';
import {WorkspaceMetrics} from '../../workspaces/WorkspaceMetrics.jsx';
import {HabitMonthGrid} from '../../../components/HabitMonthGrid.jsx';
import {useFocusClock} from '../../../components/useFocusClock.js';
import {Modal} from '../../../ui.jsx';
import {SmartSelect,SelectOption} from '../../../components/SmartSelect.jsx';
import {shiftDay} from '../../../core/v3/planning.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import {groupFocusRecords} from '../../../core/workspace-visual.js';
import type {ReactNode} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Command,EntityId,Cursor,SeriesRow,EntityRow,HabitRow,CheckinRow,ListRow,Priority,FocusRow,TemplateRow} from '../../../core/v3/contracts.ts';
import {inheritedPeriod} from '../../../core/v3/period-inheritance.ts';
import {canonical,validPeriodDays} from '../../../core/v3/contracts.ts';
import {occursOn,defaultRecurrenceOptions,validRule} from '../../../core/v3/recurrence.ts';
import {RecurrenceControls,changeFrequency,frequencyNames} from './RecurrenceControls.tsx';
import {newEntityId,priorityFromInput,temporalLabel} from './task-intents.ts';
import type {Run} from './TaskOrganization.tsx';
import type {FixedFrequency,FixedRule} from '../../../core/v3/recurrence.ts';

export const moduleNames={series:'重复规则',habit:'习惯',focus:'专注',reward:'奖励',redemption:'兑换记录',calendar:'日历事件',template:'模板',stats:'统计'} as const;
export type ModuleKind=keyof typeof moduleNames;
type BusinessKind=Exclude<ModuleKind,'stats'>;
type Page=Awaited<ReturnType<V3Application['modulePage']>>;
export function localDay(now=new Date()){
 return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
const int=(v:string,min:number,max:number)=>{
 if(!/^-?[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw Error('请输入 '+min+' 至 '+max+' 的整数');
 return Number(v);
};
function Form({children,submit,disabled,label}:{children:ReactNode;submit:()=>void;disabled:boolean;label:string}){
 return <form className="v3-form" onSubmit={e=>{e.preventDefault();submit()}}>{children}<button className="primary" disabled={disabled} type="submit">{label}</button></form>;
}
function ListPicker({lists,value,set}:{lists:ListRow[];value:string;set:(v:string)=>void}){
 return <label>目标清单<select aria-label="业务目标清单" value={value} onChange={e=>set(e.target.value)}><option value="">请选择</option>{lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>;
}
const periodInputValid=(v:string)=>v===''||/^\d+$/.test(v)&&validPeriodDays(Number(v));
const periodInputValue=(v:string)=>v===''?null:int(v,1,3660);
function PeriodLength({value,onChange,disabled,label='执行周期天数'}:{value:string;onChange:(v:string)=>void;disabled:boolean;label?:string}){return <><label>{label}（可空）<input type="number" min={1} max={3660} step={1} aria-label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/></label><small>以实例日期或指定基准日为起点，含首尾日期；留空表示无执行周期。</small></>}
function CreateForm({kind,data,day,disabled,execute}:{kind:BusinessKind;data:Page;day:string;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void}){
 const [name,setName]=useState(''),[title,setTitle]=useState(''),[listId,setListId]=useState(''),[frequency,setFrequency]=useState<FixedFrequency>('daily'),[interval,setIntervalValue]=useState('1'),[start,setStart]=useState(day),[end,setEnd]=useState(''),[mode,setMode]=useState<'binary'|'quantity'>('binary'),[amount,setAmount]=useState('1'),[unit,setUnit]=useState(''),[notes,setNotes]=useState(''),[priority,setPriority]=useState<Priority>(0),[minutes,setMinutes]=useState('30'),[points,setPoints]=useState('0');
 const [periodDays,setPeriodDays]=useState('');
 const [options,setOptions]=useState(()=>defaultRecurrenceOptions(Intl.DateTimeFormat().resolvedOptions().timeZone));
 if(kind==='focus'||kind==='redemption')return null;
 const needsList=kind==='series'||kind==='template';
 const submit=()=>execute(()=>{
  const id=newEntityId(),clean=name.trim(),list=data.lists.find(l=>l.id===listId);
  if(needsList&&!list)throw Error('请选择有效清单');
  switch(kind){
   case 'series':return {type:'series.create',id,listId:list!.id,title:clean,notes,priority,frequency,interval:int(interval,1,365),startsOn:start,endsOn:end||null,options,periodDays:periodInputValue(periodDays)};
   case 'habit':return {type:'habit.create',id,name:clean,mode,target:mode==='binary'?1:int(amount,1,1000000000),unit:mode==='binary'?'':unit.trim()};
   case 'reward':return {type:'reward.create',id,name:clean,cost:int(amount,1,99999)};
   case 'calendar':return {type:'calendar.create',id,title:clean,start:{kind:'date',date:start},end:{kind:'date',date:end}};
   case 'template':return {type:'template.create',id,name:clean,listId:list!.id,title:title.trim(),notes,priority,durationMinutes:int(minutes,1,10080),points:int(points,-99999,99999),periodDays:periodInputValue(periodDays)};
  }
 },()=>{setName('');setTitle('');setNotes('');setPeriodDays('')});
 return <Form label={'创建'+moduleNames[kind]} disabled={disabled||!name.trim()||needsList&&(!listId||!periodInputValid(periodDays))||kind==='template'&&!title.trim()||kind==='calendar'&&!end||kind==='series'&&!validRule({frequency,interval:Number(interval),startsOn:start,endsOn:end||null,options})} submit={submit}>
  <label>名称<input aria-label="业务名称" maxLength={kind==='reward'?100:200} value={name} onChange={e=>setName(e.target.value)}/></label>
  {needsList&&<><ListPicker lists={data.lists} value={listId} set={setListId}/>{data.listsTruncated&&<small>创建表单暂显示前 100 个清单。</small>}<label>备注<textarea aria-label="业务备注" value={notes} onChange={e=>setNotes(e.target.value)}/></label><label>优先级<select aria-label="业务优先级" value={priority} onChange={e=>setPriority(priorityFromInput(e.target.value))}>{[0,1,2,3].map(n=><option key={n} value={n}>{n}</option>)}</select></label></>}
  {kind==='series'&&<><label>频率<select aria-label="重复频率" value={frequency} onChange={e=>{const f=e.target.value as FixedFrequency;setFrequency(f);setOptions(o=>changeFrequency(o,f))}}>{(Object.keys(frequencyNames) as FixedFrequency[]).map(f=><option value={f} key={f}>{frequencyNames[f]}</option>)}</select></label><label>间隔<input aria-label="重复间隔" type="number" min="1" max="365" value={interval} onChange={e=>setIntervalValue(e.target.value)}/></label></>}
  {(kind==='series'||kind==='calendar')&&<><label>开始日期<input aria-label="业务开始日期" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>{kind==='calendar'?'结束日期（不含当天）':'结束日期（可空）'}<input aria-label="业务结束日期" type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
  {needsList&&<PeriodLength value={periodDays} onChange={setPeriodDays} disabled={disabled}/>}
  {kind==='series'&&<RecurrenceControls frequency={frequency} value={options} onChange={setOptions} disabled={disabled}/>}
  {kind==='habit'&&<label>模式<select aria-label="习惯模式" value={mode} onChange={e=>setMode(e.target.value as 'binary'|'quantity')}><option value="binary">打卡</option><option value="quantity">数量</option></select></label>}
  {(kind==='reward'||kind==='habit'&&mode==='quantity')&&<label>{kind==='reward'?'积分成本':'目标数量'}<input aria-label="业务数量" type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
  {kind==='habit'&&mode==='quantity'&&<label>单位<input aria-label="习惯单位" maxLength={32} value={unit} onChange={e=>setUnit(e.target.value)}/></label>}
  {kind==='template'&&<><label>任务标题<input aria-label="模板任务标题" value={title} onChange={e=>setTitle(e.target.value)}/></label><label>分钟<input aria-label="模板时长" type="number" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label><label>积分<input aria-label="模板积分" type="number" value={points} onChange={e=>setPoints(e.target.value)}/></label></>}
 </Form>;
}
type Execute=(fn:()=>Command,done?:()=>void)=>void;
const SharedSelect=SmartSelect as unknown as ComponentType<Record<string,unknown>>,SharedOption=SelectOption as unknown as ComponentType<Record<string,unknown>>;
const SharedHabit=HabitCard as unknown as ComponentType<Record<string,unknown>>;
const SharedDay=HabitDayButton as unknown as ComponentType<Record<string,unknown>>;
const SharedQuantity=HabitQuantityProgress as unknown as ComponentType<Record<string,unknown>>;
const SharedMonth=HabitMonthGrid as unknown as ComponentType<Record<string,unknown>>;
const SharedFocus=FocusCard as unknown as ComponentType<Record<string,unknown>>;
const SharedHistory=FocusHistory as unknown as ComponentType<Record<string,unknown>>;
const SharedMetrics=WorkspaceMetrics as unknown as ComponentType<Record<string,unknown>>;
const SharedModal=Modal as unknown as ComponentType<Record<string,unknown>>;
const checkinCommand=(row:HabitRow,checkin:CheckinRow|undefined,day:string,amount:number):Command=>checkin?{type:'habit.correct',id:checkin.id,baseRevision:checkin.revision,amount}:{type:'habit.checkin',id:newEntityId(),habitId:row.id,day,amount};
const achieved=(row:HabitRow,c:CheckinRow|undefined)=>(c?.amount??0)>=row.target;
function monthShift(month:string,delta:number){
 const [y,m]=month.split('-').map(Number),d=new Date(y,m-1+delta,1,12);
 return String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0');
}
function HabitMonth({app,row,day,version,disabled,execute,onDay}:{app:V3Application;row:HabitRow;day:string;version:Cursor;disabled:boolean;execute:Execute;onDay:(date:string)=>void}){
 const [open,setOpen]=useState(false),[month,setMonth]=useState(day.slice(0,7)),[result,setResult]=useState<Extract<Awaited<ReturnType<V3Application['habitMonth']>>,{status:'ok'}>|null>(null),[error,setError]=useState('');
 useEffect(()=>{if(!open)return;let active=true;setResult(null);setError('');
  app.habitMonth(row.id,month,version).then(r=>{if(active){if(r.status==='ok')setResult(r);else setError('记录已变化，请重新打开')}}).catch(e=>{if(active)setError(String(e))});
  return()=>{active=false};
 },[app,open,row.id,month,version]);
 const ready=!!result&&result.viewVersion===version&&result.month===month&&result.habit.revision===row.revision,records=ready?result.records:[],byDay=new Map(records.map(r=>[r.day,r])),today=localDay();
 return <><button type="button" className="text-link" onClick={()=>{setMonth(day.slice(0,7));setOpen(true)}}>月度记录</button>
 <SharedModal open={open} onClose={()=>setOpen(false)} title={row.name+' · 月度记录'}>
 <div className="quantity-month-nav"><button type="button" className="icon-button" aria-label="上一月" disabled={month<='1900-01'} onClick={()=>setMonth(m=>monthShift(m,-1))}><ChevronLeft size={18}/></button><strong>{month}</strong><button type="button" className="icon-button" aria-label="下一月" disabled={month>=today.slice(0,7)} onClick={()=>setMonth(m=>monthShift(m,1))}><ChevronRight size={18}/></button></div>
 {error?<p role="alert">{error}</p>:!ready?<p role="status">正在读取月度记录…</p>:<><SharedMonth month={month} state={(d:string)=>{const c=byDay.get(d),done=achieved(row,c);return {disabled:disabled||d>today||row.archived&&!c,label:d+(row.mode==='binary'?(done?' 已打卡':' 未打卡'):' '+(c?.amount??0)+' '+row.unit),pressed:row.mode==='binary'?done:day===d,level:done?'done':(c?.amount??0)>0?'partial':'empty'}}} onDay={(d:string)=>{if(disabled||!ready||d>today)return;const c=byDay.get(d);if(row.archived&&!c)return;if(row.mode==='binary')execute(()=>checkinCommand(row,c,d,achieved(row,c)?0:1));else{onDay(d);setOpen(false)}}}/>
 <p className="muted small">本月按当前目标达标 {records.filter(c=>achieved(row,c)).length} 天。{row.mode==='quantity'?'点击日期，返回对应日期的数量编辑。':'点击日期补记或取消。'} 当前目标变更会影响历史达标判断。</p></>}
 </SharedModal></>;
}
function HabitRecord({app,row,day,version,checkin,week,disabled,execute,onDay}:{app:V3Application;row:HabitRow;day:string;version:Cursor;checkin:CheckinRow|undefined;week:CheckinRow[];disabled:boolean;execute:Execute;onDay:(date:string)=>void}){
 const byDay=new Map(week.map(c=>[c.day,c])),days=Array.from({length:7},(_,i)=>shiftDay(day,i-6)).filter(civilDay),done=week.filter(c=>achieved(row,c)).length,today=localDay();
 return <SharedHabit name={row.name} summary={row.archived?'已归档':'进行中'} progress={<><progress max={days.length} value={done} aria-label={row.name+'近七天达标进度'}/><small>近七天 {done}/{days.length} 天（按当前目标）</small></>}
 primary={<>{row.mode==='quantity'&&<SharedQuantity name={row.name} total={checkin?.amount??0} target={row.target} unit={row.unit}/>}<HabitActions row={row} checkin={checkin} day={day} disabled={disabled||day>today} execute={execute}/><HabitMonth app={app} row={row} day={day} version={version} disabled={disabled} execute={execute} onDay={onDay}/></>}
 managementLabel={'习惯设置与历史'+(row.archived?' · 已归档':'')} management={<><div className="habit-days" aria-label="最近七天打卡">{days.map(d=>{const c=byDay.get(d);return <SharedDay key={d} today={false} date={d} label={d+' '+row.name+(row.mode==='quantity'?' '+(c?.amount??0)+' '+row.unit:'')} checked={achieved(row,c)} disabled={disabled||d>today||row.archived&&!c} onClick={()=>row.mode==='quantity'?onDay(d):execute(()=>checkinCommand(row,c,d,achieved(row,c)?0:1))}/>})}</div><HabitSettings key={row.id} row={row} disabled={disabled} execute={execute}/></>}/>;
}
function HabitSettings({row,disabled,execute}:{row:HabitRow;disabled:boolean;execute:Execute}){
 const [base,setBase]=useState<HabitRow|null>(null),[name,setName]=useState(''),[target,setTarget]=useState('1');
 const stale=!!base&&canonical(base)!==canonical(row);
 return <div className="habit-lifecycle"><small>{row.archived?'已归档':'进行中'}</small><div className="quantity-habit-actions"><button className="text-link" disabled={disabled||!!base} onClick={()=>{setBase(row);setName(row.name);setTarget(String(row.target))}}>编辑习惯</button><button className="text-link" disabled={disabled||!!base} onClick={()=>execute(()=>({type:'habit.edit',id:row.id,baseRevision:row.revision,name:row.name,target:row.target,archived:!row.archived}))}>{row.archived?'恢复习惯':'归档习惯'}</button></div>
 {base&&<Form label="保存习惯" disabled={disabled||stale||!name.trim()||row.mode==='quantity'&&(!/^\d+$/.test(target)||Number(target)<1||Number(target)>1000000000)} submit={()=>execute(()=>({type:'habit.edit',id:base.id,baseRevision:base.revision,name:name.trim(),target:base.mode==='binary'?1:int(target,1,1000000000),archived:base.archived}),()=>setBase(null))}>
 {stale&&<p role="alert">习惯已变化，请取消并重新编辑。</p>}<label>习惯名称<input aria-label="编辑习惯名称" maxLength={200} value={name} onChange={e=>setName(e.target.value)} disabled={stale||disabled}/></label>{row.mode==='quantity'&&<label>当前目标<input aria-label="编辑习惯目标" type="number" min={1} max={1000000000} value={target} onChange={e=>setTarget(e.target.value)} disabled={stale||disabled}/><small>V3 当前仅保存一个目标值，修改后历史记录按新目标判断。</small></label>}<button type="button" className="secondary" onClick={()=>setBase(null)}>取消编辑</button></Form>}</div>;
}

function SeriesActions({row,day,disabled,execute,onDirty}:{row:SeriesRow;day:string;disabled:boolean;execute:Execute;onDirty:(id:EntityId,dirty:boolean)=>void}){
 const [date,setDate]=useState(row.frequency==='completion'?row.startsOn:day);
 const [base,setBase]=useState<SeriesRow|null>(null),[draft,setDraft]=useState<FixedRule>({frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,...(row.options?{options:row.options}:{})});
 const [title,setTitle]=useState(row.title),[periodDays,setPeriodDays]=useState(String(row.periodDays??''));
 const stale=base!==null&&canonical(base)!==canonical(row);
 const cancel=()=>{setBase(null);onDirty(row.id,false)};
 useEffect(()=>{onDirty(row.id,base!==null);return()=>onDirty(row.id,false)},[row.id,base,onDirty]);
 const begin=()=>{setBase(row);setDraft({frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,options:row.options??defaultRecurrenceOptions(Intl.DateTimeFormat().resolvedOptions().timeZone)});setTitle(row.title);setPeriodDays(String(row.periodDays??''))};
 const opts=draft.options??defaultRecurrenceOptions();
 return <><small>{frequencyNames[row.frequency]} · 每 {row.interval} 周期 · {row.startsOn}{row.endsOn?' 至 '+row.endsOn:''} · {row.options?.automatic?'自动生成':'手动生成'}</small><small>{row.periodDays?'执行周期 '+row.periodDays+' 天（从实例日开始）':'未配置执行周期'}</small>
  {row.options?.automatic?<small>服务端按 {row.options.timeZone} / {row.options.reset} 调度；{row.options.miss==='keep'?'补齐遗漏':'跳过历史'}。</small>:<><label>实例日期<input type="date" aria-label={'实例日期 '+row.title} value={date} onChange={e=>setDate(e.target.value)}/></label><button className="secondary" disabled={disabled||row.archived||!occursOn(row,date)||inheritedPeriod(row.periodDays,date)===undefined} onClick={()=>execute(()=>({type:'series.materialize',id:newEntityId(),seriesId:row.id,seriesRevision:row.revision,day:date}))}>生成实例 {row.title}</button></>}
  {!base?<button className="secondary" disabled={disabled} onClick={begin}>编辑规则 {row.title}</button>:<form className="v3-form" onSubmit={e=>{e.preventDefault();if(!base||stale||!validRule(draft)||!periodInputValid(periodDays))return;execute(()=>({type:'series.edit',id:base.id,baseRevision:base.revision,listId:base.listId,title:title.trim(),notes:base.notes,priority:base.priority,archived:base.archived,...draft,periodDays:periodInputValue(periodDays)}),cancel)}}>
   {stale&&<p role="alert">重复规则已变化，保留草稿。取消后重新编辑。</p>}
   <label>规则标题<input aria-label="编辑规则标题" maxLength={1000} value={title} onChange={e=>setTitle(e.target.value)} disabled={disabled||stale}/></label>
   <label>频率<select aria-label="编辑重复频率" value={draft.frequency} disabled={disabled||stale} onChange={e=>{const f=e.target.value as FixedFrequency;setDraft(d=>({...d,frequency:f,options:changeFrequency(opts,f)}))}}>{(Object.keys(frequencyNames) as FixedFrequency[]).filter(f=>(f==='completion')===(base.frequency==='completion')).map(f=><option key={f} value={f}>{frequencyNames[f]}</option>)}</select></label>
   <label>间隔<input aria-label="编辑重复间隔" type="number" min={1} max={365} value={draft.interval} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,interval:Number(e.target.value)}))}/></label>
   <label>开始日期<input aria-label="编辑重复开始日期" type="date" value={draft.startsOn} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,startsOn:e.target.value}))}/></label>
   <label>结束日期<input aria-label="编辑重复结束日期" type="date" value={draft.endsOn??''} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,endsOn:e.target.value||null}))}/></label>
   <PeriodLength label="编辑规则执行周期天数" value={periodDays} onChange={setPeriodDays} disabled={disabled||stale}/>
   <RecurrenceControls frequency={draft.frequency} value={opts} onChange={options=>setDraft(d=>({...d,options}))} disabled={disabled||stale}/>
   <small>变更周期规则会重新检查开始日期之后缺失的实例，已有实例保留原版本。</small>
   <button className="primary" disabled={disabled||stale||!title.trim()||!validRule(draft)||!periodInputValid(periodDays)}>保存重复规则</button><button type="button" className="secondary" onClick={cancel}>取消规则编辑</button>
  </form>}
 </>
}
function TemplateActions({row,day,disabled,execute,onDirty}:{row:TemplateRow;day:string;disabled:boolean;execute:Execute;onDirty:(id:EntityId,dirty:boolean)=>void}){
 const [anchor,setAnchor]=useState(day),[base,setBase]=useState<TemplateRow|null>(null),[length,setLength]=useState('');
 const stale=!!base&&canonical(base)!==canonical(row),period=inheritedPeriod(row.periodDays,anchor);
 useEffect(()=>{onDirty(row.id,base!==null);return()=>onDirty(row.id,false)},[row.id,base,onDirty]);
 return <><small>{row.title} · {row.durationMinutes} 分钟 · {row.points} 积分</small><small>{row.periodDays?'执行周期 '+row.periodDays+' 天':'未配置执行周期'}</small>
 {row.periodDays!==undefined&&<><label>模板周期基准日<input type="date" aria-label={'模板周期基准日 '+row.name} value={anchor} disabled={disabled} onChange={e=>setAnchor(e.target.value)}/></label><small>{period?period.start+' 至 '+period.end:'请选择有效周期基准日'}</small></>}
 <button className="secondary" disabled={disabled||row.archived||!!base||period===undefined} onClick={()=>execute(()=>({type:'template.instantiate',id:newEntityId(),templateId:row.id,templateRevision:row.revision,...(row.periodDays!==undefined?{anchorDay:anchor}:{})}))}>从模板创建 {row.name}</button>
 {!base?<button className="secondary" disabled={disabled} onClick={()=>{setBase(row);setLength(String(row.periodDays??''))}}>编辑模板周期 {row.name}</button>:<Form label="保存模板周期" disabled={disabled||stale||!periodInputValid(length)} submit={()=>{if(!base||stale||!periodInputValid(length))return;execute(()=>({type:'template.edit',id:base.id,baseRevision:base.revision,name:base.name,listId:base.listId,title:base.title,notes:base.notes,priority:base.priority,durationMinutes:base.durationMinutes,points:base.points,archived:base.archived,periodDays:periodInputValue(length)}),()=>setBase(null))}}>
 {stale&&<p role="alert">模板已变化，请取消后重新编辑。</p>}<PeriodLength label="编辑模板执行周期天数" value={length} onChange={setLength} disabled={disabled||stale}/><button type="button" className="secondary" onClick={()=>setBase(null)}>取消模板编辑</button></Form>}
 </>;
}
function HabitActions({row,checkin,day,disabled,execute}:{row:HabitRow;checkin:CheckinRow|undefined;day:string;disabled:boolean;execute:Execute}){
 const [amount,setAmount]=useState(String(checkin?.amount??0));
 const [base,setBase]=useState(()=>({day,value:String(checkin?.amount??0),identity:canonical(checkin??null)}));
 const value=String(checkin?.amount??0),identity=canonical(checkin??null),stale=base.day!==day||base.identity!==identity;
 useEffect(()=>{
  if(stale&&amount===base.value){setAmount(value);setBase({day,value,identity})}
 },[stale,amount,base,day,value,identity]);
 const make=(n:number):Command=>checkinCommand(row,checkin,day,n);
 const submit=(value:number)=>execute(()=>make(value),()=>{setAmount(String(value));setBase({day,value:String(value),identity})});
 return <><small>{day} · {checkin?.amount??0} / {row.target} {row.unit}</small>{row.mode==='binary'?<SharedDay label={(checkin?.amount===1?'取消打卡 ':'打卡 ')+row.name} checked={checkin?.amount===1} today={day===localDay()} date={day} disabled={disabled||row.archived&&!checkin} onClick={()=>submit(checkin?.amount===1?0:1)}/>:<>
  {stale&&<div role="status">打卡记录已变化。<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('放弃数量草稿并载入当前记录？')){setAmount(value);setBase({day,value,identity})}}}>载入数量 {row.name}</button></div>}
  <Form label={'保存数量 '+row.name} disabled={disabled||stale||row.archived&&!checkin||amount===value} submit={()=>execute(()=>make(int(amount,0,1000000000)),()=>setBase({day,value:amount,identity}))}><input aria-label={'数量 '+row.name} type="number" min="0" disabled={disabled||stale} value={amount} onChange={e=>setAmount(e.target.value)}/></Form>
 </>}</>;
}
function archiveCommand(row:EntityRow):Command|null{
 switch(row.kind){
 case 'series':return {type:'series.edit',id:row.id,baseRevision:row.revision,listId:row.listId,frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,title:row.title,notes:row.notes,priority:row.priority,archived:!row.archived,...(row.options?{options:row.options}:{})};
 case 'habit':return {type:'habit.edit',id:row.id,baseRevision:row.revision,name:row.name,target:row.target,archived:!row.archived};
 case 'reward':return {type:'reward.edit',id:row.id,baseRevision:row.revision,name:row.name,cost:row.cost,archived:!row.archived};
 case 'calendar':return {type:'calendar.edit',id:row.id,baseRevision:row.revision,title:row.title,start:row.start,end:row.end,archived:!row.archived};
 case 'template':return {type:'template.edit',id:row.id,baseRevision:row.revision,name:row.name,listId:row.listId,title:row.title,notes:row.notes,priority:row.priority,durationMinutes:row.durationMinutes,points:row.points,archived:!row.archived};
 default:return null;
 }
}
function FocusControls({data,taskId,disabled,execute}:{data:Page;taskId:EntityId|null;disabled:boolean;execute:Execute}){
 const running=data.running,now=useFocusClock(running);
 const elapsed=running?Math.max(0,Math.floor((now-Date.parse(running.startedAt))/1000)):0;
 const task=data.focusTasks.find(t=>t.id===running?.taskId),own=running?.ownerDeviceId===data.deviceId;
 return <div aria-label="专注计时"><SharedFocus running={!!running} progress="0%" seconds={elapsed} status={running?'专注中':'准备开始'}
 options={<div className="focus-options" data-single><span className="muted">{running?(running.taskId?(task?.title??'关联任务'):'独立专注')+' · '+(own?'本设备':'其他设备'):taskId?'将绑定当前选中任务':'独立专注'}</span><small>正向计时 · 暂不支持暂停与自动番茄钟周期；不足一分钟的专注不计入记录。</small></div>}
 controls={running?own?<><button className="secondary" disabled={disabled} onClick={()=>execute(()=>({type:'focus.cancel',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}))}><RotateCcw size={17}/> 取消专注</button><button className="primary" disabled={disabled||elapsed<60||elapsed>86400} onClick={()=>execute(()=>({type:'focus.finish',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}))}><Square size={16}/> 结束并保存专注</button></>:<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('将进行中的专注转移到此设备？'))execute(()=>({type:'focus.takeover',id:running.id,baseRevision:running.revision}))}}>接管专注</button>:<button className="primary" disabled={disabled} onClick={()=>execute(()=>({type:'focus.start',id:newEntityId(),taskId,startedAt:new Date().toISOString()}))}><Play size={18}/> {taskId?'开始任务专注':'开始专注'}</button>}/></div>;
}
function FocusRecords({data}:{data:Page}){
 const finished=data.rows.filter((r):r is FocusRow=>r.kind==='focus'&&r.status==='finished'&&r.endedAt!==null).map(r=>({...r,seconds:Math.floor((Date.parse(r.endedAt!)-Date.parse(r.startedAt))/1000)})).sort((a,b)=>a.startedAt.localeCompare(b.startedAt)||a.id.localeCompare(b.id));
 const titles=new Map(data.focusTasks.map(t=>[t.id,t.title])),groups=groupFocusRecords(finished,localDay);
 return <><SharedMetrics label="本批专注概览" items={[{label:'本批有效专注',value:finished.length,unit:'项',icon:Clock},{label:'本批时长',value:Math.floor(finished.reduce((n,r)=>n+r.seconds,0)/60),unit:'分钟',icon:Clock}]}/><SharedHistory groups={groups} count={finished.length} label={'本批 '+finished.length+' 项'} taskTitle={(r:FocusRow)=>r.taskId?titles.get(r.taskId)??'关联任务未读取':'自由专注'} description={()=>'正向计时'} emptyHint="当前批次没有已保存的有效专注。"/>{data.rows.some(r=>r.kind==='focus'&&r.status==='cancelled')&&<details className="timeline-unscheduled"><summary>本批取消的专注记录</summary>{data.rows.filter((r):r is FocusRow=>r.kind==='focus'&&r.status==='cancelled').map(r=><div className="record-row" key={r.id}><span>{r.taskId?titles.get(r.taskId)??'关联任务未读取':'自由专注'}</span><small>{new Date(r.startedAt).toLocaleString()} · 已取消</small></div>)}</details>}<p className="muted small">按本批真实记录分组；分页不是全量时间顺序。取消或进行中的专注不计入有效时长。</p></>;
}
export function BusinessWorkspace({app,kind,version,busy,run,taskId,onDirty}:{app:V3Application;kind:BusinessKind;version:Cursor;busy:boolean;run:Run;taskId:EntityId|null;onDirty:(dirty:boolean)=>void}){
 const [day,setDay]=useState(localDay),[anchors,setAnchors]=useState<(EntityId|undefined)[]>([undefined]),[data,setResult]=useState<Page|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;setLoading(true);setError('');app.modulePage(kind,day,anchors.at(-1)).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[app,kind,version,day,anchors]);
 const [seriesDrafts,setSeriesDrafts]=useState<EntityId[]>([]),[habitFilter,setHabitFilter]=useState('active');
 const reportDirty=useCallback((id:EntityId,dirty:boolean)=>setSeriesDrafts(prev=>dirty?(prev.includes(id)?prev:[...prev,id]):(prev.includes(id)?prev.filter(v=>v!==id):prev)),[]);
 useEffect(()=>{onDirty(seriesDrafts.length>0);return()=>onDirty(false)},[seriesDrafts.length,onDirty]);
 const disabled=busy||loading||!!error||data?.viewVersion!==version||data?.day!==day||data?.kind!==kind;
 const execute:Execute=(fn,done)=>{if(!data||disabled)return;void run(()=>app.executeFromView(fn(),data.viewVersion),done)};
 return <section className={kind==='habit'?'habits-view':kind==='focus'?'focus-view':'v3-form'} aria-label={moduleNames[kind]}><h2>{moduleNames[kind]}</h2>
  {kind==='habit'&&<label>打卡日期<input aria-label="打卡日期" type="date" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value)}}/></label>}
  {error&&<div role="alert">{error}<button className="secondary" onClick={()=>setAnchors([undefined])}>重新读取</button></div>}
  {!data&&<p>正在读取…</p>}
  {data&&<>
   {kind==='habit'&&<SharedMetrics variant="summary" label="习惯概览" items={[{label:'本批进行中',value:data.rows.filter(r=>r.kind==='habit'&&!r.archived).length},{label:'所选日达标',value:data.rows.filter(r=>r.kind==='habit'&&!r.archived&&achieved(r,data.checkins.find(c=>c.habitId===r.id))).length}]}/>}
   <CreateForm key={kind} kind={kind} data={data} day={day} disabled={disabled} execute={execute}/>
   {kind==='focus'&&<><FocusControls data={data} taskId={taskId} disabled={disabled} execute={execute}/><FocusRecords data={data}/></>}
   {kind==='habit'&&<><label>习惯状态<SharedSelect aria-label="习惯状态筛选" value={habitFilter} onValueChange={setHabitFilter}><SharedOption value="active">进行中</SharedOption><SharedOption value="archived">已归档</SharedOption><SharedOption value="all">全部习惯</SharedOption></SharedSelect></label>{data.rows.filter((r):r is HabitRow=>r.kind==='habit'&&(habitFilter==='all'||r.archived===(habitFilter==='archived'))).map(row=><HabitRecord key={row.id} app={app} row={row} day={day} version={version} checkin={data.checkins.find(c=>c.habitId===row.id)} week={data.habitWeek.filter(c=>c.habitId===row.id)} disabled={disabled} execute={execute} onDay={setDay}/>)}</>}

   {(kind==='reward'||kind==='redemption')&&<p role="status">可用积分：{data.balance}（含本地待确认操作）</p>}
   {kind!=='habit'&&kind!=='focus'&&data.rows.map(row=>{
    const archive=archiveCommand(row);
    const name='name' in row?row.name:'title' in row?row.title:row.kind==='focus'?'专注 '+row.startedAt:row.id;
    return <article className="v3-form" key={row.id}><strong>{name}</strong>
     {row.kind==='series'&&<SeriesActions row={row} day={day} disabled={disabled} execute={execute} onDirty={reportDirty}/>}
     {row.kind==='reward'&&<><small>{row.cost} 积分</small><button className="secondary" disabled={disabled||row.archived||data.balance<row.cost} onClick={()=>execute(()=>({type:'reward.redeem',id:newEntityId(),rewardId:row.id,rewardRevision:row.revision}))}>兑换 {row.name}</button></>}
     {row.kind==='redemption'&&<><small>{row.cost} 积分 · {row.refundedAt?'已退款':'已兑换'}</small><button className="secondary" disabled={disabled||row.refundedAt!==null} onClick={()=>execute(()=>({type:'reward.refund',id:row.id,baseRevision:row.revision}))}>退回积分 {row.name}</button></>}
     {row.kind==='calendar'&&<small>{temporalLabel(row.start)} → {temporalLabel(row.end)}</small>}
     {row.kind==='template'&&<TemplateActions row={row} day={day} disabled={disabled} execute={execute} onDirty={reportDirty}/>}
     {archive&&'archived' in row&&<button className="secondary" disabled={disabled||seriesDrafts.includes(row.id)} onClick={()=>execute(()=>archive)}>{row.archived?'恢复':'归档'} {name}</button>}
    </article>
   })}
   {data.rows.length===0&&<p className="muted">本页暂无记录</p>}
   <div className="v3-actions"><button className="secondary" disabled={disabled||seriesDrafts.length>0||anchors.length===1} onClick={()=>setAnchors(p=>p.slice(0,-1))}>上一页业务</button><button className="secondary" disabled={disabled||seriesDrafts.length>0||!data.next} onClick={()=>setAnchors(p=>[...p,data.next!])}>下一页业务</button></div>
  </>}
 </section>;
}
