import {habitEntryBounds,habitJournalFull,HABIT_AMOUNT_MAX} from './habit-entry-ui.ts';
import {BundleTemplates} from './BundleTemplates.tsx';
import {integerFeedback,formInteger as int} from '../../../core/v3/form-validation.ts';
import {SharedDateControl as HabitDate,SharedDraftNumber as SharedNumber,SharedFeedbackField as Feedback} from '../../../components/TypedControls.ts';
import {useRetainedDialog} from './useRetainedDialog.ts';
import {WorkspaceState} from './WorkspaceState.tsx';
import {useDialogPresence} from '../../../design-system/useDialogPresence.js';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import {FocusSessionHistory} from './FocusSessionHistory.tsx';
import {FocusHabitFinish,FocusHabitStart} from './FocusHabitFinish.tsx';
import {HabitScheduleSettings} from './HabitScheduleSettings.tsx';
import {FocusQueueWorkspace} from './FocusQueueWorkspace.tsx';
import {readFocusCycle} from './focus-preferences.ts';
import {FocusCyclePreferences} from './FocusCyclePreferences.tsx';
import {useFocusTaskBinding} from './FocusTaskBinding.tsx';
import type {UiPreferences} from './ui-preferences.ts';
import {useEffect,useState,useCallback} from 'react';
import type {ComponentType} from 'react';
import {Clock,Play,Pause,Square,RotateCcw,Plus} from 'lucide-react';
import {FocusPage,HabitsPage,FocusCard,FocusHistory,HabitCard,HabitDayButton,HabitQuantityProgress,FocusDurationPresets,HabitStatusFilter,FocusModeSwitch,FocusTaskSelect,HabitQuickAdd} from '../../workspaces/LifeSurfaces.jsx';
import {WorkspaceMetrics} from '../../workspaces/WorkspaceMetrics.jsx';
import {HabitLifecycleActions} from '../../../components/HabitLifecycle.jsx';
import {HabitMonthGrid,HabitMonthNavigation} from '../../../components/HabitMonthGrid.jsx';
import {useFocusClock} from '../../../components/useFocusClock.js';
import {TemplateCreate} from '../../../components/TemplateCreate.jsx';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import {shiftDay} from '../../../core/v3/planning.ts';
import {civilDay} from '../../../core/v3/recurrence.ts';
import {groupFocusRecords} from '../../../core/workspace-visual.js';
import type {ReactNode} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Command,EntityId,Cursor,SeriesRow,EntityRow,HabitRow,CheckinRow,ListRow,Priority,FocusRow,HabitStatus,TemplateRow,TemplateContent,CatalogRow,TemplateInstance} from '../../../core/v3/contracts.ts';
import {inheritedPeriod} from '../../../core/v3/period-inheritance.ts';
import {canonical,focusActiveMs,focusTargetValid,habitStatus,habitCanRecord,habitRest,habitRhythmAt,habitRecordTarget,habitManualEntries,HABIT_JOURNAL_LIMIT} from '../../../core/v3/contracts.ts';
import {occursOn,defaultRecurrenceOptions,validRule} from '../../../core/v3/recurrence.ts';
import {RecurrenceControls,changeFrequency,frequencyNames,skipFixedOccurrence} from './RecurrenceControls.tsx';
import {newEntityId,priorityFromInput,temporalLabel} from './task-intents.ts';
import type {Run} from './TaskOrganization.tsx';
import type {FixedFrequency,FixedRule} from '../../../core/v3/recurrence.ts';

import {moduleNames,localDay,type ModuleKind} from './workspace-metadata.ts';
type BusinessKind=Exclude<ModuleKind,'stats'>;
type Page=Awaited<ReturnType<V3Application['modulePage']>>;

function Form({children,submit,disabled,label,className="",onCancel,cancelDisabled=false}:{children:ReactNode;submit:()=>void;disabled:boolean;label:string;className?:string;onCancel?:()=>void;cancelDisabled?:boolean}){
 const action=<button className="primary" disabled={disabled} type="submit">{label}</button>;
 return <form className={"v3-form "+className} onSubmit={e=>{e.preventDefault();if(!disabled)submit()}}>{onCancel?<><div className="dialog-body">{children}</div><div className="dialog-actions"><button type="button" className="secondary" disabled={cancelDisabled} onClick={onCancel}>取消</button>{action}</div></>:<>{children}{action}</>}</form>;
}
function ListPicker({lists,value,set}:{lists:ListRow[];value:string;set:(v:string)=>void}){
 return <label>目标清单<V3Select aria-label="业务目标清单" value={value} onValueChange={value=>set(value)}><V3Option value="">请选择</V3Option>{lists.map(l=><V3Option key={l.id} value={l.id}>{l.name}</V3Option>)}</V3Select></label>;
}
const periodInputValid=(v:string)=>!integerFeedback(v,1,3660,true);
const periodInputValue=(v:string)=>v===''?null:int(v,1,3660);
function PeriodLength({value,onChange,disabled,label='执行周期天数'}:{value:string;onChange:(v:string)=>void;disabled:boolean;label?:string}){return <><Feedback layout="stable" label={label+'（可空）'} error={integerFeedback(value,1,3660,true)}><input type="number" min={1} max={3660} step={1} aria-label={label} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/></Feedback><small>以实例日期或指定基准日为起点，含首尾日期；留空表示无执行周期。</small></>}
const OriginalTemplateCreate=TemplateCreate as unknown as ComponentType<Record<string,unknown>>;
const contentFrom=(tags:EntityId[],text:string):TemplateContent=>({tagIds:tags,checklist:text.split('\n').map(v=>v.trim()).filter(Boolean)});
const emptyContent=(c:TemplateContent)=>!c.tagIds.length&&!c.checklist.length;
function TemplateContentFields({tags,selected,onTags,text,onText,disabled}:{tags:CatalogRow[];selected:EntityId[];onTags:(v:EntityId[])=>void;text:string;onText:(v:string)=>void;disabled:boolean}){
 return <><fieldset disabled={disabled}><legend>模板标签（当前目录批次及已选标签）</legend>{tags.map(t=><label key={t.id}><input type="checkbox" checked={selected.includes(t.id)} disabled={!selected.includes(t.id)&&selected.length>=100} onChange={e=>onTags(e.target.checked?[...selected,t.id]:selected.filter(id=>id!==t.id))}/>{t.name}</label>)}</fieldset><label>检查项（每行一项，最多40项）<textarea aria-label="模板检查项" maxLength={40040} value={text} disabled={disabled} onChange={e=>onText(e.target.value)}/></label><small>实例复制未勾选检查项；支持项目、日期、清单变量。</small></>;
}
function CreateForm({kind,data,day,disabled,execute,onClose,busy=false,open=true,onExited,onPresented}:{kind:BusinessKind;data:Page;day:string;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onClose?:()=>void;busy?:boolean;open?:boolean;onExited?:()=>void;onPresented?:()=>void}){
 const [name,setName]=useState(''),[title,setTitle]=useState(''),[listId,setListId]=useState(''),[frequency,setFrequency]=useState<FixedFrequency>('daily'),[interval,setIntervalValue]=useState('1'),[start,setStart]=useState(day),[end,setEnd]=useState(''),[mode,setMode]=useState<'binary'|'quantity'>('binary'),[amount,setAmount]=useState('1'),[unit,setUnit]=useState(''),[notes,setNotes]=useState(''),[priority,setPriority]=useState<Priority>(0),[minutes,setMinutes]=useState('30'),[points,setPoints]=useState('0');
 const [periodDays,setPeriodDays]=useState(''),[templateTags,setTemplateTags]=useState<EntityId[]>([]),[templateChecks,setTemplateChecks]=useState('');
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
   case 'template':return {type:'template.create',id,name:clean,listId:list!.id,title:title.trim(),notes,priority,durationMinutes:int(minutes,1,10080),points:int(points,-99999,99999),periodDays:periodInputValue(periodDays),...(!emptyContent(contentFrom(templateTags,templateChecks))?{content:contentFrom(templateTags,templateChecks)}:{})};
  }
 },()=>{if(onClose){onClose();return}setName('');setTitle('');setNotes('');setPeriodDays('');setTemplateTags([]);setTemplateChecks('')});
 const dirty=kind==='series'?!!(name||listId||notes||priority||frequency!=='daily'||interval!=='1'||start!==day||end||periodDays||canonical(options)!==canonical(defaultRecurrenceOptions(Intl.DateTimeFormat().resolvedOptions().timeZone))):kind==='reward'?!!(name||amount!=='1'):kind==='template'?!!(name||title||listId||notes||priority||periodDays||templateTags.length||templateChecks||minutes!=='30'||points!=='0'):!!(name.trim()||mode!=='binary'||amount!=='1'||unit);
 const close=()=>{if(!busy&&(!dirty||window.confirm('放弃未保存的'+(kind==='template'?'模板':kind==='series'?'重复规则':kind==='reward'?'奖励':'习惯')+'？')))onClose?.()};
 const amountError=kind==='reward'?integerFeedback(amount,1,99999):kind==='habit'&&mode==='quantity'?integerFeedback(amount,1,1000000000):'';
 const minutesError=kind==='template'?integerFeedback(minutes,1,10080):'',pointsError=kind==='template'?integerFeedback(points,-99999,99999):'';
 const intervalError=kind==='series'?integerFeedback(interval,1,365):'';
 const unitError=kind==='habit'&&mode==='quantity'&&!unit.trim()?'请输入计量单位':'';
 const nameError=name&&!name.trim()?'名称不能为空':'';
 const numericError=!!(amountError||minutesError||pointsError||intervalError||unitError);
 const form=<Form onCancel={onClose?close:undefined} cancelDisabled={busy||!open} label={'创建'+moduleNames[kind]} disabled={disabled||numericError||!name.trim()||needsList&&(!listId||!periodInputValid(periodDays))||kind==='template'&&!title.trim()||kind==='calendar'&&!end||kind==='series'&&!validRule({frequency,interval:Number(interval),startsOn:start,endsOn:end||null,options})} submit={submit}>
  <Feedback layout="stable" label="名称" required error={nameError}><input aria-label="业务名称" maxLength={kind==='reward'?100:200} value={name} disabled={disabled} onChange={e=>setName(e.target.value)}/></Feedback>
  {needsList&&<><ListPicker lists={data.lists} value={listId} set={setListId}/>{data.listsTruncated&&<small>创建表单暂显示前 100 个清单。</small>}<label>备注<textarea aria-label="业务备注" value={notes} onChange={e=>setNotes(e.target.value)}/></label><label>优先级<V3Select aria-label="业务优先级" value={priority} onValueChange={value=>setPriority(priorityFromInput(value))}>{[0,1,2,3].map(n=><V3Option key={n} value={n}>{n}</V3Option>)}</V3Select></label></>}
  {kind==='series'&&<><label>频率<V3Select aria-label="重复频率" value={frequency} onValueChange={value=>{const f=value as FixedFrequency;setFrequency(f);setOptions(o=>changeFrequency(o,f))}}>{(Object.keys(frequencyNames) as FixedFrequency[]).map(f=><V3Option value={f} key={f}>{frequencyNames[f]}</V3Option>)}</V3Select></label><Feedback layout="stable" label="间隔" required error={intervalError}><input aria-label="重复间隔" type="number" min="1" max="365" value={interval} disabled={disabled} onChange={e=>setIntervalValue(e.target.value)}/></Feedback></>}
  {(kind==='series'||kind==='calendar')&&<><label>开始日期<input aria-label="业务开始日期" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>{kind==='calendar'?'结束日期（不含当天）':'结束日期（可空）'}<input aria-label="业务结束日期" type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
  {needsList&&<PeriodLength value={periodDays} onChange={setPeriodDays} disabled={disabled}/>}
  {kind==='series'&&<RecurrenceControls frequency={frequency} value={options} onChange={setOptions} disabled={disabled}/>}
  {kind==='habit'&&<label>模式<V3Select aria-label="习惯模式" value={mode} onValueChange={value=>setMode(value as 'binary'|'quantity')}><V3Option value="binary">打卡</V3Option><V3Option value="quantity">数量</V3Option></V3Select></label>}
  {(kind==='reward'||kind==='habit'&&mode==='quantity')&&<Feedback layout="stable" label={kind==='reward'?'积分成本':'目标数量'} required error={amountError}><input aria-label="业务数量" type="number" min="1" max={kind==='reward'?99999:1000000000} value={amount} disabled={disabled} onChange={e=>setAmount(e.target.value)}/></Feedback>}
  {kind==='habit'&&mode==='quantity'&&<Feedback layout="stable" label="单位" required error={unitError}><input aria-label="习惯单位" maxLength={32} value={unit} disabled={disabled} onChange={e=>setUnit(e.target.value)}/></Feedback>}
  {kind==='template'&&<><TemplateContentFields tags={data.templateTags} selected={templateTags} onTags={setTemplateTags} text={templateChecks} onText={setTemplateChecks} disabled={disabled}/><label>任务标题<input aria-label="模板任务标题" value={title} onChange={e=>setTitle(e.target.value)}/></label><Feedback layout="stable" label="分钟" required error={minutesError}><input aria-label="模板时长" type="number" min={1} max={10080} value={minutes} disabled={disabled} onChange={e=>setMinutes(e.target.value)}/></Feedback><Feedback layout="stable" label="积分" required error={pointsError}><input aria-label="模板积分" type="number" min={-99999} max={99999} value={points} disabled={disabled} onChange={e=>setPoints(e.target.value)}/></Feedback></>}
 </Form>;
 return onClose?<SharedDialog open={open} onExited={onExited} onPresented={onPresented} title={kind==='template'?'新建任务模板':kind==='series'?'新建重复规则':kind==='reward'?'新建奖励':'新建习惯'} onClose={close} className={'form-layout-dialog '+(kind==='template'||kind==='series'||kind==='reward'?'v3-template-create-dialog':'v3-habit-create-dialog')}>{form}</SharedDialog>:form;
}
type Execute=(fn:()=>Command,done?:()=>void)=>void;
const SharedSelect=V3Select,SharedOption=V3Option;
const SharedHabit=HabitCard as unknown as ComponentType<Record<string,unknown>>;
const SharedDay=HabitDayButton as unknown as ComponentType<Record<string,unknown>>;
const SharedQuantity=HabitQuantityProgress as unknown as ComponentType<Record<string,unknown>>;
const SharedLifecycle=HabitLifecycleActions as unknown as ComponentType<Record<string,unknown>>;
const habitLabels={active:'进行中',paused:'已暂停',archived:'已归档'} as const;

const SharedPresets=FocusDurationPresets as unknown as ComponentType<{presets:number[];value:number;onSelect:(n:number)=>void;disabled:boolean}>;
const SharedHabitFilter=HabitStatusFilter as unknown as ComponentType<{value:string;onValueChange:(v:string)=>void;disabled:boolean}>;
const OriginalFocus=FocusPage as unknown as ComponentType<{source:Record<string,unknown>}>;
const OriginalHabits=HabitsPage as unknown as ComponentType<{source:Record<string,unknown>}>;
const ModeSwitch=FocusModeSwitch as unknown as ComponentType<{value:string;options:{value:string;label:string}[];disabled:boolean;onChange:(v:string)=>void}>;
const BoundTask=FocusTaskSelect as unknown as ComponentType<{value:string;options:{id:string;title:string}[];disabled:boolean;onChange:()=>void}>;
const QuickHabit=HabitQuickAdd as unknown as ComponentType<{name:string;onName:(value:string)=>void;onSubmit:()=>void;disabled:boolean;submitDisabled:boolean}>;
function HabitCapture({disabled,execute,onDirty}:{disabled:boolean;execute:Execute;onDirty:(id:string,dirty:boolean)=>void}){
 const [name,setName]=useState('');
 useEffect(()=>{onDirty('habit-quick-capture',!!name.trim());return()=>onDirty('habit-quick-capture',false)},[name,onDirty]);
 return <QuickHabit name={name} onName={setName} disabled={disabled} submitDisabled={!name.trim()||name.trim().length>200} onSubmit={()=>execute(()=>({type:'habit.create',id:newEntityId(),name:name.trim(),mode:'binary',target:1,unit:''}),()=>setName(''))}/>;
}

const SharedFocus=FocusCard as unknown as ComponentType<Record<string,unknown>>;
const SharedHistory=FocusHistory as unknown as ComponentType<Record<string,unknown>>;
const SharedMetrics=WorkspaceMetrics as unknown as ComponentType<Record<string,unknown>>;

const checkinCommand=(row:HabitRow,checkin:CheckinRow|undefined,day:string,amount:number):Command=>checkin?{type:'habit.correct',id:checkin.id,baseRevision:checkin.revision,amount}:{type:'habit.checkin',id:newEntityId(),habitId:row.id,day,amount,habitRevision:row.revision};
const recordTarget=(row:HabitRow,c:CheckinRow|undefined,day=c?.day??localDay())=>habitRecordTarget(row,day,c);
const achieved=(row:HabitRow,c:CheckinRow|undefined)=>(c?.amount??0)>=recordTarget(row,c);
function monthShift(month:string,delta:number){
 const [y,m]=month.split('-').map(Number),d=new Date(y,m-1+delta,1,12);
 return String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0');
}
function HabitMonth({app,row,day,version,disabled,execute,onDay,navigationLocked}:{app:V3Application;row:HabitRow;day:string;version:Cursor;disabled:boolean;execute:Execute;onDay:(date:string)=>void;navigationLocked:boolean}){
 type Month=Extract<Awaited<ReturnType<V3Application['habitMonth']>>,{status:'ok'}>;
 const [open,setOpen]=useState(false),[month,setMonth]=useState(day.slice(0,7)),[result,setResult]=useState<{app:V3Application;key:string;data:Month}|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const presence=useDialogPresence(open,{requireMount:true});
 const requestKey=JSON.stringify([row.id,row.revision,month,version,retry,presence.session]);
 useEffect(()=>{if(!open)return;let active=true;setError('');
  app.habitMonth(row.id,month,version).then(r=>{if(active){if(r.status==='ok')setResult({app,key:requestKey,data:r});else setError('记录已变化，请重新读取')}}).catch(e=>{if(active)setError(String(e))});
  return()=>{active=false};
 },[app,open,requestKey]);
 const displayed=result?.app===app&&result.data.habit.id===row.id&&result.data.month===month?result.data:null;
 const ready=!!displayed&&result?.key===requestKey&&displayed.viewVersion===version&&displayed.habit.revision===row.revision&&!error;
 const records=displayed?.records??[],byDay=new Map(records.map(r=>[r.day,r])),today=localDay(),viewRow=displayed?.habit??row;
 const locked=!open||disabled||!ready;
 return <><button type="button" className="text-link" disabled={disabled} onClick={()=>{setMonth(day.slice(0,7));setError('');setOpen(true)}}>月度记录</button>
 {presence.present&&<SharedDialog key={presence.session} open={open} onExited={presence.onExited} onPresented={presence.onPresented} onClose={()=>setOpen(false)} title={row.name+' · 月度记录'} layout="structured" className="habit-month-dialog">
 <HabitMonthNavigation month={month} maxMonth={today.slice(0,7)} disabled={!open} onMove={(n:number)=>{setError('');setMonth(m=>monthShift(m,n))}}/>
 <HabitMonthGrid month={month} disabled={locked} loading={open&&!ready&&!error} state={(d:string)=>{if(!displayed)return {disabled:true,label:d+' · 记录未读取',pressed:false,level:'unknown'};const c=byDay.get(d),done=achieved(viewRow,c);return {disabled:d>today||!habitCanRecord(row,d)&&!c||row.mode==='quantity'&&navigationLocked&&d!==day,label:d+(habitRest(viewRow,d)?' 休息日':'')+(habitStatus(viewRow,d)==='active'?'':' '+habitLabels[habitStatus(viewRow,d)])+(row.mode==='binary'?(done?' 已打卡':' 未打卡'):' '+(c?.amount??0)+' '+viewRow.unit),pressed:row.mode==='binary'?done:day===d,level:done?'done':(c?.amount??0)>0?'partial':habitRest(viewRow,d)||habitStatus(viewRow,d)!=='active'?'rest':'empty'}}} onDay={(d:string)=>{if(locked||d>today||row.mode==='quantity'&&navigationLocked&&d!==day)return;const c=byDay.get(d);if(!habitCanRecord(row,d)&&!c)return;if(row.mode==='binary')execute(()=>checkinCommand(row,c,d,achieved(row,c)?0:1));else{onDay(d);setOpen(false)}}}/>
 <div className="habit-month-status" aria-live="polite">{error?<p role="alert">{error} <button type="button" className="text-link" disabled={!open} onClick={()=>setRetry(n=>n+1)}>重新读取</button></p>:!ready?<p role="status">{displayed?'正在更新月度记录，暂不可编辑…':'正在读取月度记录…'}</p>:<p className="muted small">本月达标 {records.filter(c=>achieved(viewRow,c)).length} 天。{row.mode==='quantity'?'点击日期，返回对应日期的数量编辑。':'点击日期补记或取消。'} 有目标快照的记录保留首次记录目标；旧记录缺少快照时按基线目标估算。</p>}</div>
 <div className="dialog-actions"><button type="button" className="secondary" disabled={!open} onClick={()=>setOpen(false)}>关闭记录</button></div>
 </SharedDialog>}</>;
}
function HabitRecord({app,row,day,version,checkin,week,disabled,execute,onDay,onDirty,navigationLocked}:{app:V3Application;row:HabitRow;day:string;version:Cursor;checkin:CheckinRow|undefined;week:CheckinRow[];disabled:boolean;execute:Execute;onDay:(date:string)=>void;onDirty:(id:string,dirty:boolean)=>void;navigationLocked:boolean}){
 const byDay=new Map(week.map(c=>[c.day,c])),days=Array.from({length:7},(_,i)=>shiftDay(day,i-6)).filter(civilDay),activeDays=days.filter(d=>habitStatus(row,d)==='active'&&!habitRest(row,d)),done=week.filter(c=>activeDays.includes(c.day)&&achieved(row,c)).length,today=localDay(),status=habitStatus(row);
 return <SharedHabit name={row.name} summary={habitLabels[status]} progress={<>{activeDays.length>0&&<progress max={activeDays.length} value={done} aria-label={row.name+'近七天达标进度'}/>}<small title="暂停、归档和周期休息日不计入分母；旧目标估算">近七天 {done}/{activeDays.length} 个计划日达标</small><div className="habit-days" aria-label="最近七天打卡">{days.map(d=>{const c=byDay.get(d);return <SharedDay key={d} today={false} date={d} label={d+' '+row.name+(row.mode==='quantity'?' '+(c?.amount??0)+' '+row.unit:'')} checked={achieved(row,c)} disabled={disabled||d>today||!habitCanRecord(row,d)&&!c||row.mode==='quantity'&&navigationLocked&&d!==day} onClick={()=>row.mode==='quantity'?onDay(d):execute(()=>checkinCommand(row,c,d,achieved(row,c)?0:1))}/>})}</div></>}
 primary={<>{row.mode==='quantity'&&<SharedQuantity name={row.name} total={checkin?.amount??0} target={recordTarget(row,checkin,day)} unit={row.unit}/>}<HabitActions row={row} checkin={checkin} day={day} disabled={disabled||day>today} execute={execute} onDirty={onDirty} quiet/><HabitMonth app={app} row={row} day={day} version={version} disabled={disabled} execute={execute} onDay={onDay} navigationLocked={navigationLocked}/></>}
 managementLabel={'习惯设置与历史'+(status==='active'?'':' · '+habitLabels[status])} management={<><HabitSettings key={row.id} app={app} version={version} row={row} disabled={disabled} navigationLocked={navigationLocked} execute={execute} onDirty={onDirty}/></>}/>;
}
function HabitSettings({app,version,row,disabled,execute,onDirty,navigationLocked}:{app:V3Application;version:Cursor;row:HabitRow;disabled:boolean;navigationLocked:boolean;execute:Execute;onDirty:(id:string,dirty:boolean)=>void}){
 const [base,setBase]=useState<HabitRow|null>(null),[name,setName]=useState('');
 const stale=!!base&&canonical(base)!==canonical(row);
 useEffect(()=>{const key='habit-settings:'+row.id;onDirty(key,base!==null);return()=>onDirty(key,false)},[row.id,base,onDirty]);
 const status=habitStatus(row),today=localDay(),lifecycleLocked=(row.lifecycle?.changes.at(-1)?.from??'')>today;
 return <div className="habit-lifecycle"><small>{habitLabels[status]}</small><div className="quantity-habit-actions"><button className="text-link" disabled={disabled||!!base} onClick={()=>{setBase(row);setName(row.name)}}>编辑习惯</button></div>
 <HabitScheduleSettings app={app} version={version} row={row} today={today} disabled={disabled||!!base} execute={execute} onDirty={onDirty}/>
 <SharedLifecycle status={status} disabled={disabled||!!base||lifecycleLocked||navigationLocked} onChange={(next:HabitStatus)=>execute(()=>({type:'habit.lifecycle',id:row.id,baseRevision:row.revision,day:today,status:next}))}/>
 {lifecycleLocked&&<p role="status">本机日期早于最近状态变更日期，暂不可变更状态。</p>}
 {row.lifecycle&&<details><summary>状态历史 · {row.lifecycle.changes.length} 次</summary><p className="muted small">首次迁移前按当时已有状态估算，不补造历史。当天多次切换保留最后状态；状态历史不修改已保存打卡。</p>{[...row.lifecycle.changes].reverse().map(c=><div className="record-row" key={c.from}><span>{c.from}</span><small>{habitLabels[c.status]}</small></div>)}</details>}

 {base&&<Form label="保存习惯" disabled={disabled||stale||!name.trim()} submit={()=>execute(()=>({type:'habit.edit',id:base.id,baseRevision:base.revision,name:name.trim(),target:base.target,archived:base.archived}),()=>setBase(null))}>
 {stale&&<p role="alert">习惯已变化，请取消并重新编辑。</p>}<label>习惯名称<input aria-label="编辑习惯名称" maxLength={200} value={name} onChange={e=>setName(e.target.value)} disabled={stale||disabled}/></label><button type="button" className="secondary" onClick={()=>setBase(null)}>取消编辑</button></Form>}</div>;
}

function SeriesActions({row,day,disabled,execute,onDirty}:{row:SeriesRow;day:string;disabled:boolean;execute:Execute;onDirty:(id:string,dirty:boolean)=>void}){
 const [date,setDate]=useState(row.frequency==='completion'?row.startsOn:day);
 const [base,setBase]=useState<SeriesRow|null>(null),[draft,setDraft]=useState<FixedRule>({frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,...(row.options?{options:row.options}:{})});
 const [title,setTitle]=useState(row.title),[periodDays,setPeriodDays]=useState(String(row.periodDays??''));
 const stale=base!==null&&canonical(base)!==canonical(row);
 const cancel=()=>{setBase(null);onDirty(row.id,false)};
 useEffect(()=>{onDirty(row.id,base!==null);return()=>onDirty(row.id,false)},[row.id,base,onDirty]);
 const begin=()=>{setBase(row);setDraft({frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,options:row.options??defaultRecurrenceOptions(Intl.DateTimeFormat().resolvedOptions().timeZone)});setTitle(row.title);setPeriodDays(String(row.periodDays??''))};
 const opts=draft.options??defaultRecurrenceOptions();
 const canSkip=!base&&!disabled&&!row.archived&&row.frequency!=='completion'&&!row.options?.automatic&&occursOn(row,date)&&(row.options?.excludedDays.length??0)<100;

 return <><small>{frequencyNames[row.frequency]} · 每 {row.interval} 周期 · {row.startsOn}{row.endsOn?' 至 '+row.endsOn:''} · {row.options?.automatic?'自动生成':'手动生成'}</small><small>{row.periodDays?'执行周期 '+row.periodDays+' 天（从实例日开始）':'未配置执行周期'}</small>
  {row.options?.automatic?<small>服务端按 {row.options.timeZone} / {row.options.reset} 调度；{row.options.miss==='keep'?'补齐遗漏':'跳过历史'}。</small>:<div className="v3-series-instance"><label>实例日期<input type="date" aria-label={'实例日期 '+row.title} value={date} onChange={e=>setDate(e.target.value)}/></label><button className="primary" aria-label={'生成实例 '+row.title} disabled={disabled||row.archived||!occursOn(row,date)||inheritedPeriod(row.periodDays,date)===undefined} onClick={()=>execute(()=>({type:'series.materialize',id:newEntityId(),seriesId:row.id,seriesRevision:row.revision,day:date}))}>生成实例</button>{row.frequency!=='completion'&&<button type="button" className="secondary" aria-label={'跳过本次 '+row.title} disabled={!canSkip} onClick={()=>{if(canSkip&&window.confirm('排除 '+date+' 的尚未生成实例？已经生成的任务及历史不会删除，其他日期不受影响。'))execute(()=>skipFixedOccurrence(row,date))}}>跳过本次</button>}{row.options?.excludedDays.includes(date)&&<small role="status">该日期已排除；已生成实例保留</small>}</div>}
  {!base?<button className="secondary v3-series-edit" aria-label={'编辑规则 '+row.title} disabled={disabled} onClick={begin}>编辑规则</button>:<form className="v3-form" onSubmit={e=>{e.preventDefault();if(!base||stale||!validRule(draft)||!periodInputValid(periodDays))return;execute(()=>({type:'series.edit',id:base.id,baseRevision:base.revision,listId:base.listId,title:title.trim(),notes:base.notes,priority:base.priority,archived:base.archived,...draft,periodDays:periodInputValue(periodDays)}),cancel)}}>
   {stale&&<p role="alert">重复规则已变化，保留草稿。取消后重新编辑。</p>}
   <label>规则标题<input aria-label="编辑规则标题" maxLength={1000} value={title} onChange={e=>setTitle(e.target.value)} disabled={disabled||stale}/></label>
   <label>频率<V3Select aria-label="编辑重复频率" value={draft.frequency} disabled={disabled||stale} onValueChange={value=>{const f=value as FixedFrequency;setDraft(d=>({...d,frequency:f,options:changeFrequency(opts,f)}))}}>{(Object.keys(frequencyNames) as FixedFrequency[]).filter(f=>(f==='completion')===(base.frequency==='completion')).map(f=><V3Option key={f} value={f}>{frequencyNames[f]}</V3Option>)}</V3Select></label>
   <label>间隔<input aria-label="编辑重复间隔" type="number" min={1} max={365} value={draft.interval} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,interval:Number(e.target.value)}))}/></label>
   <label>开始日期<input aria-label="编辑重复开始日期" type="date" value={draft.startsOn} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,startsOn:e.target.value}))}/></label>
   <label>结束日期<input aria-label="编辑重复结束日期" type="date" value={draft.endsOn??''} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,endsOn:e.target.value||null}))}/></label>
   <PeriodLength label="编辑规则执行周期天数" value={periodDays} onChange={setPeriodDays} disabled={disabled||stale}/>
   <RecurrenceControls frequency={draft.frequency} value={opts} onChange={options=>setDraft(d=>({...d,options}))} disabled={disabled||stale}/>
   <small>变更周期规则会重新检查开始日期之后缺失的实例，已有实例保留生成版本号及自身字段；历史规则全文尚不可查看。</small>
   <button className="primary" disabled={disabled||stale||!title.trim()||!validRule(draft)||!periodInputValid(periodDays)}>保存重复规则</button><button type="button" className="secondary" onClick={cancel}>取消规则编辑</button>
  </form>}
 </>
}
function TemplateActions({row,day,lists,tags,disabled,execute,onDirty}:{row:TemplateRow;day:string;lists:ListRow[];tags:CatalogRow[];disabled:boolean;execute:Execute;onDirty:(id:string,dirty:boolean)=>void}){
 const [anchor,setAnchor]=useState(day),[base,setBase]=useState<TemplateRow|null>(null),[length,setLength]=useState(''),[draft,setDraft]=useState<TemplateRow>(row),[editTags,setEditTags]=useState<EntityId[]>([]),[editChecks,setEditChecks]=useState(''),[instanceBase,setInstanceBase]=useState<TemplateRow|null>(null);
 const stale=!!base&&canonical(base)!==canonical(row),period=inheritedPeriod(row.periodDays,anchor);
 const valid=contentFrom(editTags,editChecks).checklist.length<=40&&contentFrom(editTags,editChecks).checklist.every(v=>v.length<=1000)&&periodInputValid(length)&&!!draft.name.trim()&&!!draft.title.trim()&&draft.notes.length<=100000&&Number.isInteger(draft.durationMinutes)&&draft.durationMinutes>=1&&draft.durationMinutes<=10080&&Number.isInteger(draft.points)&&Math.abs(draft.points)<=99999;
 const listOptions=lists.some(l=>l.id===row.listId)?lists:[{id:row.listId,name:'原清单（未在当前目录批次）'},...lists];
 useEffect(()=>{onDirty(row.id,base!==null||instanceBase!==null);return()=>onDirty(row.id,false)},[row.id,base,instanceBase,onDirty]);
 const instantiate=(r:TemplateRow,instance?:TemplateInstance):Command=>({type:'template.instantiate',id:newEntityId(),templateId:r.id,templateRevision:r.revision,...(r.periodDays!==undefined?{anchorDay:anchor}:{}),...(instance?{instance}:{}),...(r.content?.checklist.length?{checklistIds:r.content.checklist.map(()=>newEntityId())}:{})});
 const needsVariables=[row.title,row.notes,...(row.content?.checklist??[])].some(v=>/\{\{(项目|日期|清单)\}\}/.test(v));
 return <><div className="v3-template-summary"><span>{row.title}</span><small>{row.durationMinutes} 分钟 · {row.points} 积分 · {row.content?.checklist.length??0} 项检查项{row.archived?' · 已归档':''}</small><small>{row.periodDays?'执行周期 '+row.periodDays+' 天':'未配置执行周期'}</small></div>
 {row.periodDays!==undefined&&<><label>模板周期基准日<input type="date" aria-label={'模板周期基准日 '+row.name} value={anchor} disabled={disabled} onChange={e=>setAnchor(e.target.value)}/></label><small>{period?period.start+' 至 '+period.end:'请选择有效周期基准日'}</small></>}
 <div className="v3-template-actions"><button className="primary" aria-label={'从模板创建 '+row.name} disabled={disabled||row.archived||!!base||period===undefined} onClick={()=>needsVariables?setInstanceBase(row):execute(()=>instantiate(row))}>创建任务</button>
 <button className="secondary" aria-label={'配置实例 '+row.name} disabled={disabled||row.archived||!!base||period===undefined} onClick={()=>setInstanceBase(row)}>配置实例</button>
 {!base&&<button className="secondary" aria-label={'编辑模板周期 '+row.name} disabled={disabled} onClick={()=>{setBase(row);setDraft(row);setLength(String(row.periodDays??''));setEditTags(row.content?.tagIds??[]);setEditChecks((row.content?.checklist??[]).join('\n'))}}>编辑模板</button>}</div>
 {instanceBase&&<OriginalTemplateCreate template={{task:{title:instanceBase.title,listId:instanceBase.listId,notes:instanceBase.notes,duration:instanceBase.durationMinutes,priority:instanceBase.priority,checklist:(instanceBase.content?.checklist??[]).map(text=>({text})),tags:instanceBase.content?.tagIds??[]}}} data={{lists:listOptions,tags}} today={day} defaultDate="" blocked={disabled||canonical(instanceBase)!==canonical(row)} onClose={()=>setInstanceBase(null)} submitFields={(fields:{title:string;listId:EntityId;date:string;duration:number;priority:Priority;project:string;time:string})=>execute(()=>instantiate(instanceBase,{listId:fields.listId,title:fields.title,start:fields.date?fields.time?{kind:'floating',dateTime:fields.date+'T'+fields.time}:{kind:'date',date:fields.date}:null,durationMinutes:fields.duration,priority:fields.priority,project:fields.project.trim()}),()=>setInstanceBase(null))} extra={canonical(instanceBase)!==canonical(row)?<p role="alert">模板已变化，请取消并重新打开。</p>:null}/>}
 {base&&<Form label="保存模板周期" disabled={disabled||stale||!valid} submit={()=>{if(!base||stale||!valid)return;execute(()=>({type:'template.edit',id:base.id,baseRevision:base.revision,name:draft.name.trim(),listId:draft.listId,title:draft.title.trim(),notes:draft.notes,priority:draft.priority,durationMinutes:draft.durationMinutes,points:draft.points,archived:base.archived,periodDays:periodInputValue(length),content:emptyContent(contentFrom(editTags,editChecks))?null:contentFrom(editTags,editChecks)}),()=>setBase(null))}}>
 {stale&&<p role="alert">模板已变化，请取消后重新编辑。</p>}<label>模板名称<input aria-label="编辑模板名称" maxLength={200} value={draft.name} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></label>
 <label>任务标题<input aria-label="编辑模板任务标题" maxLength={1000} value={draft.title} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,title:e.target.value}))}/></label>
 <label>目标清单<SharedSelect aria-label="编辑模板目标清单" disabled={disabled||stale} value={draft.listId} onValueChange={v=>{const selected=listOptions.find(l=>l.id===v);if(selected)setDraft(d=>({...d,listId:selected.id}))}}>{listOptions.map(l=><SharedOption key={l.id} value={l.id}>{l.name}</SharedOption>)}</SharedSelect></label>
 <label>备注<textarea aria-label="编辑模板备注" maxLength={100000} value={draft.notes} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></label>
 <label>优先级<SharedSelect aria-label="编辑模板优先级" value={String(draft.priority)} disabled={disabled||stale} onValueChange={(v:string)=>setDraft(d=>({...d,priority:priorityFromInput(v)}))}>{[0,1,2,3].map(n=><SharedOption key={n} value={String(n)}>{['无','低','中','高'][n]}</SharedOption>)}</SharedSelect></label>
 <label>预计时长（分钟）<input aria-label="编辑模板预计时长" type="number" min={1} max={10080} value={Number.isNaN(draft.durationMinutes)?'':draft.durationMinutes} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,durationMinutes:e.target.valueAsNumber}))}/></label>
 <label>积分<input aria-label="编辑模板积分" type="number" min={-99999} max={99999} value={Number.isNaN(draft.points)?'':draft.points} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,points:e.target.valueAsNumber}))}/></label>
 <TemplateContentFields tags={tags} selected={editTags} onTags={setEditTags} text={editChecks} onText={setEditChecks} disabled={disabled||stale}/><PeriodLength label="编辑模板执行周期天数" value={length} onChange={setLength} disabled={disabled||stale}/><button type="button" className="secondary" onClick={()=>setBase(null)}>取消模板编辑</button></Form>}
 </>;
}
export function HabitActions({row,checkin,day,disabled,execute,onDirty,quiet=false}:{row:HabitRow;checkin:CheckinRow|undefined;day:string;disabled:boolean;execute:Execute;onDirty:(id:string,dirty:boolean)=>void;quiet?:boolean}){
 const [amount,setAmount]=useState(String(checkin?.amount??0)),[delta,setDelta]=useState('');
 const [logDraft,setLogDraft]=useState<{revision:CheckinRow['revision'];identity:string;value:string;entry:CheckinRow['revision']}|null>(null);
 const logPresence=useRetainedDialog(logDraft),shownLog=logPresence.value;
 const manual=checkin?.journal?habitManualEntries(checkin.journal):new Map<string,number>();

 const [base,setBase]=useState(()=>({day,value:String(checkin?.amount??0),identity:canonical([row.id,row.revision,checkin??null])}));
 const value=String(checkin?.amount??0),identity=canonical([row.id,row.revision,checkin??null]),stale=base.day!==day||base.identity!==identity;
 const dirty=row.mode==='quantity'&&(amount!==base.value||delta!==''||!!logDraft);useEffect(()=>{onDirty(row.id,dirty);return()=>onDirty(row.id,false)},[row.id,dirty,onDirty]);
 useEffect(()=>{
  if(stale&&amount===base.value&&delta===''&&!logDraft){setAmount(value);setBase({day,value,identity})}
 },[stale,amount,base,day,value,identity,delta,logDraft]);
 const canRecord=habitCanRecord(row,day),full=habitJournalFull(checkin),capacity=HABIT_AMOUNT_MAX-(checkin?.amount??0);
 const amountError=integerFeedback(amount,0,HABIT_AMOUNT_MAX),deltaError=delta===''?'':capacity<1?'当日数量已达上限':integerFeedback(delta,1,capacity);
 const logBounds=shownLog&&checkin?habitEntryBounds(checkin,shownLog.entry):null;
 const logError=shownLog&&logBounds?integerFeedback(shownLog.value,Math.max(1,logBounds.min),logBounds.max):'';
 const discard=()=>{setAmount(value);setDelta('');setBase({day,value,identity});setLogDraft(null)};
 const make=(n:number):Command=>checkinCommand(row,checkin,day,n);
 const submit=(value:number)=>execute(()=>make(value),()=>{setAmount(String(value));setBase({day,value:String(value),identity})});
 const correction=<Form className="v3-habit-quantity-form" label={'保存数量 '+row.name} disabled={disabled||stale||!canRecord&&!checkin||full||!!amountError||amount===value} submit={()=>execute(()=>make(int(amount,0,1000000000)),()=>setBase({day,value:amount,identity}))}><Feedback layout="stable" label="当日总量" error={amountError}><input aria-label={'数量 '+row.name} type="number" min={0} max={HABIT_AMOUNT_MAX} step={1} disabled={disabled||stale||full||!canRecord&&!checkin} value={amount} onChange={e=>setAmount(e.target.value)}/></Feedback></Form>;
 return <><small className="v3-habit-record-context">{quiet?day+(checkin&&checkin.targetAtRecord===undefined?' · 旧目标估算':''):day+' · '+habitLabels[habitStatus(row,day)]+' · '+(checkin?.amount??0)+' / '+recordTarget(row,checkin,day)+' '+row.unit+(checkin?.targetAtRecord!==undefined?'（首次记录目标）':checkin?'（旧记录估算）':'')}</small>{!canRecord&&<small>当前习惯或所选日期不在进行中；禁止新增及增量，已有记录仍可明确修正。</small>}{row.mode==='binary'?<SharedDay label={(checkin?.amount===1?'取消打卡 ':'打卡 ')+row.name} checked={checkin?.amount===1} today={day===localDay()} date={day} disabled={disabled||!canRecord&&!checkin} onClick={()=>submit(checkin?.amount===1?0:1)}/>:<>
  {stale&&<div role="status">打卡记录已变化。<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('放弃数量草稿并载入当前记录？')){discard()}}}>载入数量 {row.name}</button></div>}
  {dirty&&!stale&&<button type="button" className="secondary compact" onClick={discard}>放弃数量草稿</button>}
  <Form className="v3-habit-quantity-form" label={'增加数量 '+row.name} disabled={disabled||stale||!canRecord||amount!==value||full||capacity<1||delta===''||!!deltaError} submit={()=>execute(()=>checkin?{type:'habit.increment',id:checkin.id,baseRevision:checkin.revision,delta:int(delta,1,1000000000)}:make(int(delta,1,1000000000)),()=>setDelta(''))}><Feedback layout="stable" label="增加数量" error={deltaError}><input aria-label={'增加数量 '+row.name} type="number" min={1} max={Math.max(1,capacity)} step={1} disabled={disabled||stale||full||capacity<1||!canRecord} value={delta} onChange={e=>setDelta(e.target.value)}/></Feedback></Form>
  {full&&<p role="status">当日流水已达 {HABIT_JOURNAL_LIMIT} 项上限，无法继续修改或增加数量。</p>}
  {checkin&&<details><summary>当日逐笔记录 · {checkin.journal?.entries.length??0} 项</summary><p className="muted small">旧汇总基线不拆成虚构记录；手动单笔可修改或删除，专注来源与总量修正保留历史。每个日期最多 {HABIT_JOURNAL_LIMIT} 次变更，达到上限后拒绝新增。</p>
  <div className="record-row"><span>不可追溯旧汇总基线</span><strong>{checkin.journal?.base??checkin.amount} {row.unit}</strong></div>
  {checkin.journal&&[...checkin.journal.entries].reverse().map(e=>{
   const current=e.kind==='manual'?manual.get(e.revision):undefined;
   const bounds=e.kind==='manual'?habitEntryBounds(checkin,e.revision):null;
   const available=!disabled&&!stale&&!dirty&&!!bounds;
   const adjust=(n:number)=>execute(()=>({type:'habit.logAdjust',id:checkin.id,baseRevision:checkin.revision,entryRevision:e.revision,amount:n}));
   return <div key={e.revision} className="record-row"><span><strong>{e.kind==='manual'?'手动记录':e.kind==='focus'?'专注贡献':e.kind==='adjust'?'单笔更正':'总量修正'}</strong><small>版本 {e.revision} · {e.delta>0?'+':''}{e.delta} {row.unit}{e.kind==='adjust'?' · 原记录 '+e.source:e.kind==='focus'?' · 专注 '+e.source:''}</small>{current!==undefined&&<small>当前单笔数量：{current} {row.unit}{current===0?'（已删除）':''}</small>}{bounds&&bounds.min>0&&<small>当前总量限制：此笔至少保留 {bounds.min} {row.unit}。</small>}</span>{e.kind==='manual'&&<><button type="button" className="text-link" disabled={!available} onClick={()=>setLogDraft({revision:checkin.revision,identity,entry:e.revision,value:String(current)})}>修改单笔</button><button type="button" className="text-link" disabled={!available||!bounds||bounds.min>0} title={bounds&&bounds.min>0?'删除会导致当日总量为负，请先更正总量':undefined} onClick={()=>{if(window.confirm('删除此笔记录？将保留更正历史并更新每日总量。'))adjust(0)}}>删除单笔</button></>}</div>
  })}
  </details>}
  {shownLog&&checkin&&<SharedDialog key={logPresence.session} open={logPresence.open} onExited={logPresence.onExited} onPresented={logPresence.onPresented} layout="structured" title={row.name+' · 修改单笔记录'} onClose={()=>setLogDraft(null)}>
   <p>更正会保留原始流水并原子更新当日总量。</p>{shownLog.identity!==identity&&<p role="alert">记录已变化，请取消后重新打开。</p>}
   <Feedback layout="stable" label="新数量" error={logError}><input aria-label="单笔新数量" type="number" min={Math.max(1,logBounds?.min??1)} max={logBounds?.max??HABIT_AMOUNT_MAX} step={1} disabled={!logPresence.open||disabled||shownLog.identity!==identity||!logBounds} value={shownLog.value} onChange={e=>setLogDraft({...shownLog,value:e.target.value})}/></Feedback>
   <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setLogDraft(null)}>取消</button><button type="button" className="primary" disabled={!logPresence.open||disabled||shownLog.identity!==identity||!logBounds||!!logError||Number(shownLog.value)===logBounds.previous} onClick={()=>{if(!logDraft)return;execute(()=>({type:'habit.logAdjust',id:checkin.id,baseRevision:shownLog.revision,entryRevision:shownLog.entry,amount:Number(shownLog.value)}),()=>setLogDraft(null))}}>保存单笔</button></div>
  </SharedDialog>}
  {quiet?<details className="v3-habit-correction"><summary>更正当日总量{amount!==base.value?' · 有草稿':''}</summary>{correction}</details>:correction}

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
function FocusControls({app,version,onDirty,data,taskId:initialTaskId,disabled,execute,preferences,heading,notice,footer,onOpen}:{app:V3Application;onOpen:(id:EntityId)=>void;version:Cursor;onDirty:(id:string,dirty:boolean)=>void;data:Page;taskId:EntityId|null;disabled:boolean;execute:Execute;preferences:UiPreferences;heading:ReactNode;notice:ReactNode;footer:ReactNode}){
 const running=data.running,now=useFocusClock(running);
 const [mode,setMode]=useState<'stopwatch'|'countdown'|'cycle'>('stopwatch'),[minutes,setMinutes]=useState(()=>String(readFocusCycle(preferences).focusMinutes)),[settingsOpen,setSettingsOpen]=useState(false);
 const settings=useDialogPresence(settingsOpen,{requireMount:true});
 const [replanRequest,setReplanRequest]=useState<EntityId|null>(null);
 const binding=useFocusTaskBinding(app,version,initialTaskId,!!running),taskId=binding.id;
 const startDisabled=disabled||!binding.ready||mode==='countdown'&&!focusTargetValid(Number(minutes));
 useEffect(()=>{onDirty('focus-cycle-settings',settingsOpen);return()=>onDirty('focus-cycle-settings',false)},[settingsOpen,onDirty]);
 const elapsed=running?Math.floor(focusActiveMs(running,now)/1000):0,paused=!!running?.clock?.pausedAt,target=running?.targetMinutes,cycle=running?.cycle,config=readFocusCycle(preferences);
 const seconds=running?target?Math.max(0,target*60-elapsed):elapsed:mode==='cycle'?config.focusMinutes*60:mode==='countdown'&&focusTargetValid(Number(minutes))?Number(minutes)*60:0;
 const task=data.focusTasks.find(t=>t.id===running?.taskId),own=running?.ownerDeviceId===data.deviceId;
 const card=<SharedFocus mode={<ModeSwitch value={running?(cycle?'cycle':target?'countdown':'stopwatch'):mode} options={[{value:'countdown',label:'番茄倒计时'},{value:'stopwatch',label:'正向计时'},{value:'cycle',label:'连续番茄周期'}]} disabled={disabled||!!running} onChange={v=>{if(!disabled&&!running&&(v==='countdown'||v==='stopwatch'||v==='cycle'))setMode(v)}}/>} running={!!running&&!paused} progress={target?Math.min(100,elapsed/(target*60)*100)+'%':'0%'} seconds={seconds} status={running?paused?'已暂停':target&&seconds===0?cycle&&elapsed<=target*60+60?'等待周期确认':'目标已达成 · 请保存':cycle?.phase==='break'?'休息中':'专注中':'准备开始'}
 options={<div className="focus-options" data-single><div className="field"><span>绑定任务（可选）</span>{running?<><BoundTask value={running.taskId??''} options={running.taskId?[{id:running.taskId,title:task?.title??'关联任务'}]:[]} disabled onChange={()=>{}}/><small className="muted">{own?'本设备':'其他设备'}</small></>:binding.picker(disabled)}</div>{!running&&<>{mode==='countdown'&&<div className="field"><span>专注时长</span><SharedPresets presets={[15,25,45]} value={Number(minutes)} onSelect={n=>setMinutes(String(n))} disabled={disabled}/><SharedNumber label="专注目标分钟" value={minutes} onValueChange={setMinutes} min={1} max={1440} unit="分钟" disabled={disabled}/></div>}</>}{running?.habitBinding&&<small>已绑定习惯 · {running.habitBinding.day} · {cycle?'完整专注阶段自动贡献':'保存时确认贡献'}</small>}{cycle&&<small>第 {cycle.round}/{cycle.rounds} 轮 · {cycle.phase==='break'?(cycle.round%cycle.longEvery===0?'长休息':'短休息'):'专注'}</small>}{!running&&mode==='cycle'&&<small>{config.rounds} 轮 × {config.focusMinutes} 分钟，短休息 {config.shortBreakMinutes} 分钟，长休息 {config.longBreakMinutes} 分钟。可在周期设置中修改。</small>}<details className="v3-focus-help"><summary>计时说明</summary><small>暂停时长不计入记录；不足一分钟不保存。单次倒计时手动结束；连续周期仅在前台联网且当前阶段确认后自动推进，超过到期一分钟不补记。手动结束即停止连续周期。{running?.habitBinding&&cycle?' 习惯不可贡献、存在待同步冲突或超过归属日期范围时，自动推进可能停止；可选择仅保存专注。':''}</small></details></div>}
 controls={<>{running?own?<><button className="secondary" disabled={disabled} onClick={()=>execute(()=>({type:paused?'focus.resume':'focus.pause',id:running.id,baseRevision:running.revision,at:new Date().toISOString()}))}> {paused?<Play size={17}/>:<Pause size={17}/>} {paused?'恢复专注':'暂停专注'}</button><button className="secondary" disabled={disabled} onClick={()=>execute(()=>({type:'focus.cancel',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}))}><RotateCcw size={17}/> 取消专注</button><button className="primary" disabled={disabled||elapsed<60||elapsed>86400} onClick={()=>execute(()=>({type:'focus.finish',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}))}><Square size={16}/> {running.habitBinding?'仅保存专注':'结束并保存专注'}</button></>:<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('将进行中的专注转移到此设备？'))execute(()=>({type:'focus.takeover',id:running.id,baseRevision:running.revision}))}}>接管专注</button>:<><button className="primary" disabled={startDisabled} onClick={()=>execute(()=>({type:'focus.start',id:newEntityId(),taskId,startedAt:new Date().toISOString(),...(mode==='countdown'?{targetMinutes:Number(minutes)}:mode==='cycle'?{targetMinutes:config.focusMinutes,cycle:config}:{})}))}><Play size={18}/> {taskId?'开始任务专注':'开始专注'}</button></>}{running?.queuePlan&&own&&<button type="button" className="secondary" disabled={disabled||elapsed<60||elapsed>86400} onClick={()=>{const session=running.queuePlan!.sessionId;if(window.confirm('保存当前阶段并停止原连续会话，再调整剩余计划？原会话历史保留；本次手动保存不自动贡献习惯。'))execute(()=>({type:'focus.finish',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}),()=>setReplanRequest(session))}}>保存并调整剩余队列</button>}<FocusHabitFinish key="finish-habit" app={app} row={running&&own&&!running.cycle?running:null} version={version} disabled={disabled||elapsed<60||elapsed>86400} execute={execute} onDirty={onDirty}/><FocusHabitStart key="start-habit" available={!running} app={app} version={version} taskId={taskId} targetMinutes={mode==='cycle'?config.focusMinutes:mode==='countdown'?Number(minutes):undefined} cycle={mode==='cycle'?config:undefined} disabled={startDisabled||!!running} execute={execute} onDirty={onDirty}/></>}/>;
 const toolbar=<div className="view-toolbar focus-settings workspace-actions"><span className="muted">连续周期 · {config.rounds} 轮 × {config.focusMinutes} 分钟</span><button type="button" className="secondary compact" disabled={settingsOpen} onClick={()=>{setSettingsDefault(config.focusMinutes);setSettingsOpen(true)}}>周期设置</button></div>;
 const [settingsDefault,setSettingsDefault]=useState(config.focusMinutes);
 const closeSettings=()=>{setSettingsOpen(false);if(!running&&minutes===String(settingsDefault))setMinutes(String(readFocusCycle(preferences).focusMinutes))};
 const dialog=settings.present&&<SharedDialog open={settingsOpen} title="专注周期设置" onClose={closeSettings} onExited={settings.onExited} onPresented={settings.onPresented} layout="structured"><FocusCyclePreferences storage={preferences}/><div className="dialog-actions"><button type="button" className="primary" onClick={closeSettings}>完成</button></div></SharedDialog>;
 return <OriginalFocus source={{heading,notice,toolbar,card:card.props,queue:<FocusQueueWorkspace app={app} storage={preferences} version={version} today={data.day} running={running} device={data.deviceId} disabled={disabled} execute={execute} onDirty={onDirty}/>,history:<><FocusSessionHistory requestedSession={replanRequest} onRequestHandled={()=>setReplanRequest(null)} app={app} version={version} today={data.day} storage={preferences} disabled={disabled||!!running} execute={execute} onDirty={onDirty}/><FocusRecords data={data} disabled={disabled} onOpen={onOpen}/></>,footer,settings:dialog}}/>;
}
function FocusRecords({data,disabled,onOpen}:{data:Page;disabled:boolean;onOpen:(id:EntityId)=>void}){
 const finished=data.rows.filter((r):r is FocusRow=>r.kind==='focus'&&r.status==='finished'&&r.endedAt!==null&&r.cycle?.phase!=='break').map(r=>({...r,seconds:Math.floor(focusActiveMs(r)/1000)})).sort((a,b)=>a.startedAt.localeCompare(b.startedAt)||a.id.localeCompare(b.id));
 const titles=new Map(data.focusTasks.map(t=>[t.id,t.title])),available=new Set(data.focusTasks.filter(t=>t.status!=='deleted').map(t=>t.id)),groups=groupFocusRecords(finished,localDay);
 return <><SharedMetrics className="v3-focus-metrics" label="本批专注概览" items={[{label:'本批有效专注',value:finished.length,unit:'项',icon:Clock},{label:'本批时长',value:Math.floor(finished.reduce((n,r)=>n+focusActiveMs(r),0)/60000),unit:'分钟',icon:Clock}]}/><SharedHistory groups={groups} count={finished.length} label={'本批 '+finished.length+' 项'} taskTitle={(r:FocusRow)=>r.taskId?titles.get(r.taskId)??'关联任务未读取':'自由专注'} description={(r:FocusRow)=>(r.targetMinutes?'番茄倒计时 · '+r.targetMinutes+' 分钟目标':'正向计时')+(r.queuePlan?' · 连续会话 '+r.queuePlan.sessionId.slice(0,8)+' · 第 '+r.cycle?.round+'/'+r.queuePlan.members.length+(r.queuePlan.split?' 轮':' 项'):'')+(r.habitCredit?' · 已计入 '+r.habitCredit.day+' 习惯 '+r.habitCredit.minutes+' 分钟':'')} action={(r:FocusRow)=>r.taskId&&available.has(r.taskId)?<button type="button" className="text-link" disabled={disabled} aria-label={'查看关联任务 '+titles.get(r.taskId)} onClick={()=>{if(!disabled&&r.taskId)onOpen(r.taskId)}}>查看任务</button>:null} emptyHint="当前批次没有已保存的有效专注。"/>{data.rows.some(r=>r.kind==='focus'&&r.status==='cancelled')&&<details className="timeline-unscheduled"><summary>本批取消的专注记录</summary>{data.rows.filter((r):r is FocusRow=>r.kind==='focus'&&r.status==='cancelled').map(r=><div className="record-row" key={r.id}><span>{r.taskId?titles.get(r.taskId)??'关联任务未读取':'自由专注'}</span><small>{new Date(r.startedAt).toLocaleString()} · 已取消</small></div>)}</details>}<p className="muted small">按开始时间倒序分页；本批按日期分组。休息、取消或进行中的记录不计入有效专注时长。</p></>;
}
export function BusinessWorkspace({app,kind,version,busy,run,taskId,onDirty,preferences,onOpen}:{app:V3Application;onOpen:(id:EntityId)=>void;preferences:UiPreferences;kind:BusinessKind;version:Cursor;busy:boolean;run:Run;taskId:EntityId|null;onDirty:(dirty:boolean)=>void}){
 const [day,setDay]=useState(localDay),[anchors,setAnchors]=useState<(EntityId|undefined)[]>([undefined]),[data,setResult]=useState<Page|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setError('');app.modulePage(kind,day,anchors.at(-1)).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[app,kind,version,day,anchors,retry]);
 const [seriesDrafts,setSeriesDrafts]=useState<string[]>([]),[habitFilter,setHabitFilter]=useState('active'),[habitCreate,setHabitCreate]=useState(false),[templateCreate,setTemplateCreate]=useState(false);
 const modalCreation=['template','series','reward','habit'].includes(kind);
 const createOpen=kind==='habit'?habitCreate:templateCreate;
 const creation=useDialogPresence(createOpen,{requireMount:true});
 const closeCreate=()=>{setHabitCreate(false);setTemplateCreate(false)};
 const [templateQuery,setTemplateQuery]=useState(''),[templateFilter,setTemplateFilter]=useState('all');
 const reportDirty=useCallback((id:string,dirty:boolean)=>setSeriesDrafts(prev=>dirty?(prev.includes(id)?prev:[...prev,id]):(prev.includes(id)?prev.filter(v=>v!==id):prev)),[]);
 useEffect(()=>{onDirty(seriesDrafts.length>0||createOpen);return()=>onDirty(false)},[seriesDrafts.length,createOpen,onDirty]);
 const disabled=busy||loading||!!error||data?.viewVersion!==version||data?.day!==day||data?.kind!==kind;
 const execute:Execute=(fn,done)=>{if(!data||disabled)return;void run(()=>app.executeFromView(fn(),data.viewVersion),done)};
 const visibleRows=data?.rows.filter(row=>row.kind!=='template'||seriesDrafts.includes(row.id)||((templateFilter==='all'||row.archived===(templateFilter==='archived'))&&(row.name+' '+row.title).toLowerCase().includes(templateQuery.trim().toLowerCase())))??[];
 const visibleHabits=data?.rows.filter((r):r is HabitRow=>r.kind==='habit'&&(habitFilter==='all'||habitStatus(r)===habitFilter||seriesDrafts.includes(r.id)||seriesDrafts.includes('habit-settings:'+r.id)||seriesDrafts.includes('habit-schedule:'+r.id)||seriesDrafts.includes('habit-target:'+r.id)))??[];
 const heading=<div className="v3-life-heading"><h2>{kind==='template'?'任务模板':moduleNames[kind]}</h2>{data&&<span className="v3-refresh-status" role="status">{loading&&!error?'正在更新':''}</span>}{kind==='habit'&&<button type="button" className="primary" disabled={disabled||seriesDrafts.length>0} onClick={()=>setHabitCreate(true)}><Plus size={16}/>新建习惯</button>}{['template','series','reward'].includes(kind)&&<button type="button" className="primary" disabled={disabled||seriesDrafts.length>0} onClick={()=>setTemplateCreate(true)}><Plus size={16}/>{kind==='template'?'新建模板':kind==='series'?'新建重复规则':'新建奖励'}</button>}</div>;
 const notice=error?<WorkspaceState kind="error" title="读取失败" hint={error+(data?' · 保留上次结果，暂不可编辑':'')} onRetry={()=>setRetry(n=>n+1)}/>:loading&&!data?<WorkspaceState kind="loading" title="正在读取记录"/>:null;
 const footer=data&&(anchors.length>1||data.next)?<div className="v3-actions"><button className="secondary" disabled={disabled||seriesDrafts.length>0||anchors.length===1} onClick={()=>setAnchors(p=>p.slice(0,-1))}>上一页业务</button><button className="secondary" disabled={disabled||seriesDrafts.length>0||!data.next} onClick={()=>setAnchors(p=>[...p,data.next!])}>下一页业务</button></div>:null;
 if(kind==='focus')return data?<FocusControls app={app} version={version} onDirty={reportDirty} data={data} taskId={taskId} disabled={disabled} execute={execute} preferences={preferences} heading={heading} notice={notice} footer={footer} onOpen={onOpen}/>:<OriginalFocus source={{heading,notice}}/>;
 if(kind==='habit'){
  const metrics=data&&<SharedMetrics variant="summary" label="习惯概览" items={[{label:'本批进行中',value:data.rows.filter(r=>r.kind==='habit'&&habitStatus(r,day)==='active').length},{label:'所选日达标',value:data.rows.filter(r=>r.kind==='habit'&&habitStatus(r,day)==='active'&&achieved(r,data.checkins.find(c=>c.habitId===r.id))).length}]}/>;
  const toolbar=<div className="v3-habit-toolbar"><label>打卡日期<HabitDate label="打卡日期" value={day} onChange={v=>{if(!civilDay(v)||v>localDay())return '打卡日期不能晚于今天';setDay(v)}} disabled={seriesDrafts.length>0}/></label><label>习惯状态<SharedHabitFilter value={habitFilter} disabled={seriesDrafts.length>0} onValueChange={setHabitFilter}/></label></div>;
  const cards=data&&visibleHabits.map(row=><HabitRecord key={row.id} app={app} row={row} day={day} version={version} checkin={data.checkins.find(c=>c.habitId===row.id)} week={data.habitWeek.filter(c=>c.habitId===row.id)} disabled={disabled} execute={execute} onDay={setDay} navigationLocked={seriesDrafts.length>0} onDirty={reportDirty}/>);
  const empty=data&&!loading&&!error&&!visibleHabits.length&&<WorkspaceState kind="empty" title="本页暂无匹配习惯" hint="切换习惯状态筛选，或新建习惯。"/>;
  const dialog=data&&creation.present&&<CreateForm key={kind+creation.session} kind={kind} data={data} day={day} disabled={disabled||!createOpen} busy={busy} execute={execute} open={createOpen} onExited={creation.onExited} onPresented={creation.onPresented} onClose={closeCreate}/>;
  const capture=data&&<HabitCapture disabled={disabled||createOpen||seriesDrafts.some(id=>id!=='habit-quick-capture')} execute={execute} onDirty={reportDirty}/>;
  return <OriginalHabits source={{heading,notice,metrics,capture,toolbar,cards,empty,footer,dialog}}/>;
 }
 return <section className={kind==='template'||kind==='series'||kind==='reward'?'v3-templates':'v3-form'} aria-label={moduleNames[kind]}>{heading}
 {kind==='template'&&<div className="v3-template-toolbar"><input aria-label="搜索本页模板" placeholder="搜索本页模板" value={templateQuery} onChange={e=>setTemplateQuery(e.target.value)} disabled={seriesDrafts.length>0}/><SharedSelect aria-label="模板状态筛选" value={templateFilter} onValueChange={setTemplateFilter} disabled={seriesDrafts.length>0}><SharedOption value="all">全部模板</SharedOption><SharedOption value="active">可用模板</SharedOption><SharedOption value="archived">已归档</SharedOption></SharedSelect><small>{data?visibleRows.length+' / '+data.rows.length+' 项 · 本页':''}</small></div>}
  {notice}
  {kind==='template'&&data&&<BundleTemplates app={app} version={version} today={day} lists={data.lists} templates={data.rows.filter((r):r is TemplateRow=>r.kind==='template')} disabled={disabled||createOpen||seriesDrafts.some(id=>id!=='bundle-templates')} run={run} onDirty={reportDirty}/>}
  {data&&<>
   {!modalCreation?<CreateForm key={kind} kind={kind} data={data} day={day} disabled={disabled} execute={execute}/>:creation.present&&<CreateForm key={kind+creation.session} kind={kind} data={data} day={day} disabled={disabled||!createOpen} busy={busy} execute={execute} open={createOpen} onExited={creation.onExited} onPresented={creation.onPresented} onClose={closeCreate}/>}

   {(kind==='reward'||kind==='redemption')&&<p role="status">可用积分：{data.balance}（含本地待确认操作）</p>}
   {visibleRows.map(row=>{
    const archive=archiveCommand(row);
    const name='name' in row?row.name:'title' in row?row.title:row.kind==='focus'?'专注 '+row.startedAt:row.id;
    const cardKind=row.kind==='template'||row.kind==='series'||row.kind==='reward';
    const archiveAction=archive&&'archived' in row?<button className={cardKind?'text-link v3-template-archive':'secondary'} aria-label={(row.archived?'恢复':'归档')+' '+name} disabled={disabled||seriesDrafts.includes(row.id)} onClick={()=>execute(()=>archive)}>{row.archived?'恢复':'归档'}{!cardKind?' '+name:''}</button>:null;
    return <article className={cardKind?'v3-form v3-template-card':'v3-form'} key={row.id}>{cardKind?<header className="v3-card-header"><strong className="v3-card-title">{name}</strong><div className="v3-card-actions">{archiveAction}</div></header>:<strong>{name}</strong>}
     {row.kind==='series'&&<SeriesActions row={row} day={day} disabled={disabled} execute={execute} onDirty={reportDirty}/>}
     {row.kind==='reward'&&<><small>{row.cost} 积分</small><button className="secondary" disabled={disabled||row.archived||data.balance<row.cost} onClick={()=>execute(()=>({type:'reward.redeem',id:newEntityId(),rewardId:row.id,rewardRevision:row.revision}))}>兑换 {row.name}</button></>}
     {row.kind==='redemption'&&<><small>{row.cost} 积分 · {row.refundedAt?'已退款':'已兑换'}</small><button className="secondary" disabled={disabled||row.refundedAt!==null} onClick={()=>execute(()=>({type:'reward.refund',id:row.id,baseRevision:row.revision}))}>退回积分 {row.name}</button></>}
     {row.kind==='calendar'&&<small>{temporalLabel(row.start)} → {temporalLabel(row.end)}</small>}
     {row.kind==='template'&&<TemplateActions row={row} day={day} lists={data.lists} tags={data.templateTags} disabled={disabled||seriesDrafts.includes('bundle-templates')} execute={execute} onDirty={reportDirty}/>}
     {!cardKind&&archiveAction}
    </article>
   })}
   {!loading&&!error&&visibleRows.length===0&&<WorkspaceState kind="empty" title={kind==='template'?'本页暂无匹配模板':kind==='series'?'暂无重复规则':kind==='reward'?'暂无奖励':'本页暂无记录'} hint={kind==='template'?'可从任务详情保存模板或新建。':kind==='series'?'创建规则，按周期生成任务。':kind==='reward'?'创建可用任务积分兑换的奖励。':undefined}/>}
   {footer}
  </>}
 </section>;
}
