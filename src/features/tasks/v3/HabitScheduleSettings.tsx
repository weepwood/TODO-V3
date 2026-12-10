import {useRetainedDialog} from './useRetainedDialog.ts';
import {shiftDay} from '../../../core/v3/planning.ts';
import {useState,useEffect} from 'react';
import type {ComponentType} from 'react';
import {HabitWeekdays} from '../../../components/HabitRhythm.jsx';
import {Field,NumberField} from '../../../ui.jsx';
import {SharedDialog} from '../../../components/TypedDialog.ts';
import {CheckInput} from '../../../design-system/Controls.jsx';
import {habitCanRecord,habitRhythmAt,habitPlanAt,nextHabitMonday,canonical,validHabitReminderTime,habitTargetAt,quantityValue} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {HabitRow,Command,Cursor} from '../../../core/v3/contracts.ts';
const Weekdays=HabitWeekdays as unknown as ComponentType<Record<string,unknown>>,NumberControl=NumberField as unknown as ComponentType<Record<string,unknown>>,Label=Field as unknown as ComponentType<Record<string,unknown>>,Check=CheckInput as unknown as ComponentType<Record<string,unknown>>;
export function HabitScheduleSettings({app,version,row,today,disabled,execute,onDirty}:{app:V3Application;version:Cursor;row:HabitRow;today:string;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const [targetDraft,setTargetDraft]=useState<{base:HabitRow;value:string;day:string}|null>(null);
 const targetPresence=useRetainedDialog(targetDraft),shownTarget=targetPresence.value;
 const targetKey='habit-target:'+row.id;
 useEffect(()=>{onDirty(targetKey,!!targetDraft);return()=>onDirty(targetKey,false)},[targetKey,!!targetDraft,onDirty]);
 const targetStale=!!targetDraft&&(canonical(targetDraft.base)!==canonical(row)||targetDraft.day!==today);
 const tomorrow=shiftDay(today,1);
 const [draft,setDraft]=useState<{kind:'rhythm'|'plan'|'reminder';base:HabitRow;day:string;days:number[];goal:number;enabled:boolean;time:string}|null>(null);
 const presence=useRetainedDialog(draft),shown=presence.value;
 type Stats=Awaited<ReturnType<V3Application['habitStatistics']>>;
 const [showStats,setShowStats]=useState(false),[snapshot,setSnapshot]=useState<{app:V3Application;id:HabitRow['id'];day:string;data:Stats}|null>(null),[statsError,setStatsError]=useState(''),[statsLoading,setStatsLoading]=useState(false),[statsRetry,setStatsRetry]=useState(0);
 const stats=snapshot?.app===app&&snapshot.id===row.id&&snapshot.day===today?snapshot.data:null;
 const statsCurrent=!!stats&&stats.viewVersion===version&&!statsLoading&&!statsError;
 useEffect(()=>{if(!showStats)return;const abort=new AbortController();setStatsLoading(true);setStatsError('');app.habitStatistics(row.id,today,version,abort.signal).then(r=>{if(!abort.signal.aborted)setSnapshot({app,id:row.id,day:today,data:r})}).catch(e=>{if(!abort.signal.aborted)setStatsError(String(e))}).finally(()=>{if(!abort.signal.aborted)setStatsLoading(false)});return()=>abort.abort()},[app,row.id,today,version,showStats,statsRetry]);
 const active=habitCanRecord(row,today),rhythm=habitRhythmAt(row,today),plan=habitPlanAt(row,today),pending=row.rhythm?.at(-1),stale=!!draft&&(canonical(draft.base)!==canonical(row)||draft.day!==today);
 const key='habit-schedule:'+row.id;
 useEffect(()=>{onDirty(key,!!draft);return()=>onDirty(key,false)},[key,!!draft,onDirty]);
 function open(kind:'rhythm'|'plan'|'reminder'){const current=kind==='rhythm'?pending:row.planning?.at(-1);setDraft({kind,base:row,day:today,days:[...(current?.days??[1,2,3,4,5,6,0])],goal:Math.min(current?.days.length??7,pending?.goal??7),enabled:plan?.enabled??false,time:row.reminderTime??''})}
 return <div className="habit-rhythm">{row.mode==='quantity'&&<><small>今日目标 {habitTargetAt(row,today)} {row.unit}</small><button type="button" className="text-link" disabled={disabled||!active||!!draft||(row.targetVersions?.at(-1)?.from??'')>tomorrow} onClick={()=>setTargetDraft({base:row,value:String(habitTargetAt(row,tomorrow)),day:today})}>调整习惯目标</button>
 {row.targetVersions&&<details><summary>目标历史 · {row.targetVersions.length} 次调整</summary><small>首次版本前基线：{row.target} {row.unit}（旧目标缺少历史，按基线估算）</small>{[...row.targetVersions].reverse().map(v=><div className="record-row" key={v.from}><span>{v.from} 起</span><strong>{v.target} {row.unit}</strong></div>)}</details>}
 {shownTarget&&<SharedDialog key={targetPresence.session} open={targetPresence.open} onExited={targetPresence.onExited} onPresented={targetPresence.onPresented} layout="structured" title={row.name+' · 调整习惯目标'} onClose={()=>setTargetDraft(null)}><p>从 {tomorrow} 起生效。已有打卡保留原目标；此前未记录日期按历史规则。</p>{targetStale&&<p role="alert">目标或日期已变化，请取消后重新编辑。</p>}<label>新目标<input aria-label="新习惯目标" type="number" min={1} max={1000000000} value={shownTarget.value} disabled={!targetPresence.open||disabled||targetStale} onChange={e=>setTargetDraft({...shownTarget,value:e.target.value})}/></label><div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setTargetDraft(null)}>取消</button><button type="button" className="primary" disabled={!targetPresence.open||disabled||targetStale||!active||!/^\d+$/.test(shownTarget.value)||!quantityValue(Number(shownTarget.value))||Number(shownTarget.value)===0} onClick={()=>{if(!targetDraft)return;execute(()=>({type:'habit.target',id:row.id,baseRevision:shownTarget.base.revision,day:shownTarget.day,target:Number(shownTarget.value)}),()=>setTargetDraft(null))}}>保存新目标</button></div></SharedDialog>}</>}<button type="button" className="text-link" disabled={disabled||!active} onClick={()=>open('rhythm')}>习惯周期</button>
 {rhythm&&<small>每周 {rhythm.goal} / {rhythm.days.length} 个计划日</small>}{pending&&pending.from>today&&<small>{pending.from} 起采用新周期</small>}
 {rhythm&&<><button type="button" className="text-link" onClick={()=>setShowStats(v=>!v)}>{showStats?'隐藏周期统计':'查看周期统计'}</button>{showStats&&<div aria-busy={statsLoading||undefined}>{stats?.stats&&<small>连续 {stats.stats.streak} 个计划日 · 连续达标 {stats.stats.weeks} 周 · 本周 {stats.stats.weekCompleted}/{stats.stats.goal}{!stats.stats.fullWeek?'（不完整周不计连续周）':''}；旧打卡目标按基线值估算。</small>}{statsError?<p role="alert">{statsError}{stats?' · 保留上次统计':''}<button type="button" className="text-link" onClick={()=>setStatsRetry(n=>n+1)}>重新读取周期统计</button></p>:!statsCurrent?<small role="status">{stats?'正在更新周期统计…':'正在读取周期历史…'}</small>:!stats.stats?<small>暂无有效周期历史。</small>:null}</div>}</>}
 <button type="button" className="text-link" disabled={disabled||!active} onClick={()=>open('plan')}>每日规划设置</button><small>{plan?.enabled?'已加入每日规划':'未加入每日规划'}</small>
 <button type="button" className="text-link" disabled={disabled||!active&&!row.reminderTime} onClick={()=>open('reminder')}>习惯提醒</button><small>{row.reminderTime?row.reminderTime+' · '+(active?'本机日程提醒':'已暂停投递'):'未设置提醒'}</small>
 {shown&&<SharedDialog key={presence.session} open={presence.open} onExited={presence.onExited} onPresented={presence.onPresented} layout="structured" onClose={()=>setDraft(null)} title={row.name+' · '+(shown.kind==='rhythm'?'习惯周期':shown.kind==='plan'?'每日规划设置':'习惯提醒')}>
 {stale&&<p role="alert">习惯或日期已变化，请取消后重新编辑。</p>}
 {shown.kind==='plan'&&<label className="compact-checkbox"><Check checked={shown.enabled} disabled={!presence.open||disabled||stale} onChange={(e:{target:{checked:boolean}})=>setDraft({...shown,enabled:e.target.checked})}/> 加入每日规划</label>}
 {shown.kind==='reminder'?<><label>每日提醒时间<input type="time" aria-label="习惯提醒时间" value={shown.time} disabled={!presence.open||disabled||stale||!active} onChange={e=>setDraft({...shown,time:e.target.value})}/></label><button type="button" className="secondary" disabled={!presence.open||disabled||stale} onClick={()=>setDraft({...shown,time:''})}>清除提醒时间</button><p className="muted small">需在通知与 CLI 中启用本机提醒。仅在有效计划日尚未达标时提醒，每台设备每日最多一次，不补发昨日提醒。</p></>:<Weekdays days={shown.days} disabled={!presence.open||disabled||stale} label={shown.kind==='rhythm'?'习惯计划星期':'规划星期'} prefix={shown.kind==='rhythm'?'习惯星期':'规划星期'} onChange={(days:number[])=>setDraft({...shown,days,goal:Math.min(shown.goal,days.length)})}/>}
 {shown.kind==='rhythm'&&<Label label="完整周目标天数"><NumberControl label="周期每周目标" min={1} max={shown.days.length} value={shown.goal} onCommit={(goal:number)=>{if(presence.open)setDraft({...shown,goal})}}/></Label>}
 {shown.kind!=='reminder'&&<><p>生效日期：{shown.kind==='rhythm'&&shown.base.rhythm?nextHabitMonday(shown.day):shown.day}</p>
 <p className="muted small">{shown.kind==='rhythm'?'首次设置今天生效，后续从下周一生效；休息日额外打卡不计周期目标。':'仅引用习惯打卡，不创建任务或占用时间块；规划星期独立于习惯周期。'}</p></>}
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDraft(null)}>取消</button><button type="button" className="primary" disabled={!presence.open||disabled||stale||(!active&&(shown.kind!=='reminder'||!!shown.time))||shown.kind==='reminder'&&!!shown.time&&!validHabitReminderTime(shown.time)} onClick={()=>{if(!draft)return;execute(()=>shown.kind==='reminder'?{type:'habit.reminder',id:row.id,baseRevision:shown.base.revision,time:shown.time||null}:shown.kind==='rhythm'?{type:'habit.rhythm',id:row.id,baseRevision:shown.base.revision,day:shown.day,days:shown.days,goal:shown.goal}:{type:'habit.plan',id:row.id,baseRevision:shown.base.revision,day:shown.day,days:shown.days,enabled:shown.enabled},()=>setDraft(null))}}>{shown.kind==='rhythm'?'保存周期':shown.kind==='plan'?'保存规划设置':'保存提醒'}</button></div>
 </SharedDialog>}</div>;
}
