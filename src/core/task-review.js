import {reviewTimeScale} from './review-duration.ts';
import {insightsMarkdown} from './review-insights.js';
import {dayKey,shiftDay,validDate,civilWeekday} from './domain.js';
import {summarizePoints,signedPoints} from './points.ts';
import {taskConflicts} from './advanced.ts';
import {calendarBusy} from './productivity.js';

export function reviewPeriod(anchor,today,weekly=false){
 const date=validDate(anchor)&&anchor<=today?anchor:today;
 if(weekly==='month'){const since=date.slice(0,7)+'-01',end=dayKey(new Date(Number(date.slice(0,4)),Number(date.slice(5,7)),0,12));return {since,until:[end,today].sort()[0]}}
 const monday=shiftDay(date,-((civilWeekday(date)+6)%7));
 return weekly?{since:monday,until:[shiftDay(monday,6),today].sort()[0]}:{since:date,until:date};
}
const timestampDay=value=>Number.isFinite(Date.parse(value))?dayKey(new Date(value)):'';
export function buildReview(data,period,precomputedConflicts=/** @type {Set<string>|undefined} */(undefined)){
 const {since,until}=period,inRange=d=>!!d&&d>=since&&d<=until;
 const tasks=data.tasks.filter(t=>!t.deletedAt);
 const completed=tasks.filter(t=>t.status==='completed'&&inRange(timestampDay(t.completedAt))).sort((a,b)=>b.completedAt.localeCompare(a.completedAt));
 const planned=tasks.filter(t=>inRange(t.date)&&t.status!=='skipped');
 const outstanding=planned.filter(t=>t.status==='pending');
 const overdue=tasks.filter(t=>t.status==='pending'&&t.date&&t.date<since);
 const {units,perMinute}=reviewTimeScale(data.reviewEvidence);
 const sessions=data.sessions.filter(s=>s.mode!=='break'&&inRange(timestampDay(s.startedAt)));
 const habits=data.habits.map(h=>({id:h.id,name:h.name,count:new Set(h.days.filter(inRange)).size}));
 const conflictIds=precomputedConflicts??taskConflicts([...tasks,...calendarBusy(data.calendarEvents||[])]);
 return {since,until,completed,planned,outstanding,overdue,plannedMinutes:planned.reduce((n,t)=>n+t.duration,0),focusMinutes:Math.round(sessions.reduce((n,s)=>n+units(s.seconds),0)/perMinute),habitCount:habits.reduce((n,h)=>n+h.count,0),habits,points:summarizePoints(tasks,{since,today:until}).period.net,conflictCount:outstanding.filter(t=>conflictIds.has(t.id)).length};
}
const md=value=>String(value??'').replace(/[\r\n]+/g,' ').replace(/[\\`*_{}\[\]<>#|!]/g,'\\$&');
// Use the report's own civil dates and rounded values, never regroup by host timezone.
function dailyBreakdown({since,until},trend){
 if(since===until||!trend?.length)return [];
 if(trend.length>31||trend.at(-1).date!==until||!trend.every((row,i)=>
  row.date===shiftDay(since,i)&&Number.isInteger(row.completed)&&row.completed>=0&&
  Number.isFinite(row.focusMinutes)&&row.focusMinutes>=0&&Number.isFinite(row.points)
 ))return ['## 每日明细','','每日数据不完整，暂不展示明细。',''];
 return ['## 每日明细','','| 日期 | 完成（项） | 专注（分钟） | 净积分 |','| --- | ---: | ---: | ---: |',
  ...trend.map(row=>'| '+row.date+' | '+row.completed+' | '+row.focusMinutes+' | '+signedPoints(row.points)+' |'),
  '','> 每日专注时长分别取整，合计可能与区间总时长略有差异。',''];
}
export function reportMarkdown(r,visual,savedAt){
 return reviewMarkdown(r,visual?.trend,savedAt)+insightsMarkdown(visual?.insights);
}
export function reviewMarkdown(r,trend,savedAt){
 const origin=savedAt?'冻结于 '+savedAt+' 的数据重算结果；不是原计划的事件历史。':'基于导出时的当前数据；计划、积压和冲突并非历史快照。';
 const rows=(tasks)=>tasks.length?tasks.map(t=>'- '+md(t.title)+(t.date?'（'+t.date+'）':'')).join('\n'):'- 无';
 return ['# 任务回顾 '+r.since+(r.until===r.since?'':' 至 '+r.until),'','- 完成任务：'+r.completed.length+' 项','- 当前计划：'+r.plannedMinutes+' 分钟','- 实际专注：'+r.focusMinutes+' 分钟','- 习惯打卡：'+r.habitCount+' 次','- 净任务积分：'+signedPoints(r.points),'- 当前区间待办冲突：'+r.conflictCount+' 项',...(r.notes||[]).map(note=>'> '+md(note)),'',...dailyBreakdown(r,trend),'## 已完成',rows(r.completed),'','## 当前未完成的区间计划',rows(r.outstanding),'','## 当前早于区间的积压',rows(r.overdue),'','## 习惯记录',r.habits.length?r.habits.map(h=>'- '+md(h.name)+'：'+h.count+' 次').join('\n'):'- 无','','> '+origin+'专注按开始日期归属，积分不扣除兑换支出。',''].join('\n');
}
export function pinFirst(tasks,pins){
 const ids=new Set(pins);
 return [...tasks.filter(t=>t.status==='pending'&&!t.deletedAt&&ids.has(t.id)),...tasks.filter(t=>t.status!=='pending'||t.deletedAt||!ids.has(t.id))];
}
export function undoOrdinaryCompletion(tasks,receipt){
 const t=tasks.find(t=>t.id===receipt.id);
 if(!t||t.deletedAt||t.status!=='completed'||t.completedAt!==receipt.completedAt||t.repeat!=='none'||t.seriesId||t.previousId||tasks.some(x=>!x.deletedAt&&x.status==='completed'&&x.dependsOn?.includes(t.id)))return tasks;
 return tasks.map(t=>t.id===receipt.id?{...t,status:'pending',stage:receipt.stage==='doing'?'doing':'todo',completedAt:null}:t);
}
