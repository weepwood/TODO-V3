import {useState,useEffect} from 'react';
import type {ComponentType} from 'react';
import {HabitWeekdays} from '../../../components/HabitRhythm.jsx';
import {Modal,Field,NumberField} from '../../../ui.jsx';
import {CheckInput} from '../../../design-system/Controls.jsx';
import {habitCanRecord,habitRhythmAt,habitPlanAt,nextHabitMonday,canonical} from '../../../core/v3/contracts.ts';
import type {HabitRow,Command} from '../../../core/v3/contracts.ts';
const Weekdays=HabitWeekdays as unknown as ComponentType<Record<string,unknown>>,Dialog=Modal as unknown as ComponentType<Record<string,unknown>>,Number=NumberField as unknown as ComponentType<Record<string,unknown>>,Label=Field as unknown as ComponentType<Record<string,unknown>>,Check=CheckInput as unknown as ComponentType<Record<string,unknown>>;
export function HabitScheduleSettings({row,today,disabled,execute,onDirty}:{row:HabitRow;today:string;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void;onDirty:(id:string,dirty:boolean)=>void}){
 const [draft,setDraft]=useState<{kind:'rhythm'|'plan';base:HabitRow;days:number[];goal:number;enabled:boolean}|null>(null);
 const active=habitCanRecord(row,today),rhythm=habitRhythmAt(row,today),plan=habitPlanAt(row,today),pending=row.rhythm?.at(-1),stale=!!draft&&canonical(draft.base)!==canonical(row);
 const key='habit-schedule:'+row.id;
 useEffect(()=>{onDirty(key,!!draft);return()=>onDirty(key,false)},[key,!!draft,onDirty]);
 function open(kind:'rhythm'|'plan'){const current=kind==='rhythm'?pending:row.planning?.at(-1);setDraft({kind,base:row,days:[...(current?.days??[1,2,3,4,5,6,0])],goal:Math.min(current?.days.length??7,pending?.goal??7),enabled:plan?.enabled??false})}
 return <div className="habit-rhythm"><button type="button" className="text-link" disabled={disabled||!active} onClick={()=>open('rhythm')}>习惯周期</button>
 {rhythm&&<small>每周 {rhythm.goal} / {rhythm.days.length} 个计划日</small>}{pending&&pending.from>today&&<small>{pending.from} 起采用新周期</small>}
 <button type="button" className="text-link" disabled={disabled||!active} onClick={()=>open('plan')}>每日规划设置</button><small>{plan?.enabled?'已加入每日规划':'未加入每日规划'}</small>
 {draft&&<Dialog open onClose={()=>setDraft(null)} title={row.name+' · '+(draft.kind==='rhythm'?'习惯周期':'每日规划设置')}>
 {stale&&<p role="alert">习惯已变化，请取消后重新编辑。</p>}
 {draft.kind==='plan'&&<label className="compact-checkbox"><Check checked={draft.enabled} disabled={disabled||stale} onChange={(e:{target:{checked:boolean}})=>setDraft({...draft,enabled:e.target.checked})}/> 加入每日规划</label>}
 <Weekdays days={draft.days} disabled={disabled||stale} label={draft.kind==='rhythm'?'习惯计划星期':'规划星期'} prefix={draft.kind==='rhythm'?'习惯星期':'规划星期'} onChange={(days:number[])=>setDraft({...draft,days,goal:Math.min(draft.goal,days.length)})}/>
 {draft.kind==='rhythm'&&<Label label="完整周目标天数"><Number label="周期每周目标" min={1} max={draft.days.length} value={draft.goal} onCommit={(goal:number)=>setDraft({...draft,goal})}/></Label>}
 <p>生效日期：{draft.kind==='rhythm'&&draft.base.rhythm?nextHabitMonday(today):today}</p>
 <p className="muted small">{draft.kind==='rhythm'?'首次设置今天生效，后续从下周一生效；休息日额外打卡不计周期目标。':'仅引用习惯打卡，不创建任务或占用时间块；规划星期独立于习惯周期。'}</p>
 <div className="dialog-actions"><button type="button" className="secondary" onClick={()=>setDraft(null)}>取消</button><button type="button" className="primary" disabled={disabled||stale||!active} onClick={()=>execute(()=>draft.kind==='rhythm'?{type:'habit.rhythm',id:row.id,baseRevision:draft.base.revision,day:today,days:draft.days,goal:draft.goal}:{type:'habit.plan',id:row.id,baseRevision:draft.base.revision,day:today,days:draft.days,enabled:draft.enabled},()=>setDraft(null))}>{draft.kind==='rhythm'?'保存周期':'保存规划设置'}</button></div>
 </Dialog>}</div>;
}
