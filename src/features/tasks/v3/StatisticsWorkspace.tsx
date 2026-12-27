import {useState} from 'react';
import type {ComponentType} from 'react';
import {CheckCircle2,Circle,Timer,CalendarDays} from 'lucide-react';
import {WorkspaceMetrics} from '../../workspaces/WorkspaceMetrics.jsx';
import {ActivityHeatmap} from '../../workspaces/ActivityHeatmap.jsx';
import {StatsView,PartitionSections as SharedPartitionSections,EvidenceOverview as SharedEvidenceOverview} from '../../workspaces/StatsView.jsx';
import {V3Select as SmartSelect,V3Option as SelectOption} from '../../../components/TypedSelect.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {useReportIndexes} from './useReportIndexes.ts';
import {useStatisticsRead,useStatisticsPartitions} from './useStatisticsRead.ts';
import type {StatisticsSource as EvidenceSource} from './useStatisticsRead.ts';
const OriginalStats=StatsView as unknown as ComponentType<Record<string,unknown>>;
type Partition=NonNullable<Awaited<ReturnType<V3Application['statisticsPartitions']>>>;
const PartitionSections=SharedPartitionSections as unknown as ComponentType<{partitions:Partition|null;today:string;range:number;wallet:React.ReactNode}>;
const EvidenceOverview=SharedEvidenceOverview as unknown as ComponentType<{source:EvidenceSource;selectedDay:string;onDay:(d:string)=>void;onOpen:(id:EntityId)=>void;onOpenReport:(date:string)=>void;blocked:boolean}>;
type Overview=NonNullable<Awaited<ReturnType<V3Application['statisticsOverview']>>>;
function AggregateOverview({model,navigate,scopeName,scoped,onFull,range,setRange,partitions,partitionStatus,wallet,evidence,onOpen,busy}:{model:Overview;navigate:(key:string,date?:string)=>boolean;scopeName:string;scoped:boolean;onFull?:()=>void;range:number;setRange:(n:number)=>void;partitions:Partition|null;partitionStatus:React.ReactNode;wallet:React.ReactNode;evidence:EvidenceSource;onOpen:(id:EntityId)=>void;busy:boolean}){
 const [chosenDay,setChosenDay]=useState(model.today);
 const selectedDay=model.days.some(d=>d.date===chosenDay)?chosenDay:model.today;
 const days=model.days.slice(-range),completed=days.reduce((n,d)=>n+d.completed,0),focus=days.reduce((n,d)=>n+d.focusMs,0),count=days.reduce((n,d)=>n+d.focusCount,0);
 const heading=scoped?scopeName+' · 清单统计概览':'全局统计概览';
 const counts=Object.fromEntries(model.days.map(d=>[d.date,d.completed])),max=Math.max(1,...days.map(d=>d.completed));
 return <div className="stats" data-aggregate-overview="true"><div className="view-toolbar stats-toolbar workspace-actions"><label>区间 <SmartSelect aria-label="统计区间" value={String(range)} onValueChange={(v:string)=>setRange(Number(v))}>{[7,14,30,90].map(n=><SelectOption key={n} value={String(n)}>近 {n} 天</SelectOption>)}</SmartSelect></label><button className="secondary compact" onClick={()=>navigate('report')}>任务回顾</button>{onFull&&<button className="secondary compact" onClick={onFull}>读取完整统计</button>}</div><h2 className="stats-section-title">{heading}</h2><WorkspaceMetrics className="stat-grid stats-overview-metrics" label={heading} items={[{label:'区间完成',value:completed,icon:CheckCircle2},{label:'待处理',value:model.pending,icon:Circle},{label:'区间专注分钟',value:Math.round(focus/60000),icon:Timer},{label:'有效专注次数',value:count,icon:CalendarDays},{label:'活跃任务',value:model.active},{label:scoped?'全局可兑换余额':'可兑换余额',value:model.balance}]}/><section className="stat-card"><h3>近 {range} 天完成趋势</h3><div className="completion-scroll"><div className="bars" style={{'--chart-days':days.length} as React.CSSProperties} role="img" aria-label={days.map(d=>d.date+' '+d.completed+'项').join('；')}>{days.map(d=><div key={d.date}><span>{d.completed||''}</span><i style={{height:d.completed/max*110}}/><small>{d.date.slice(5)}</small></div>)}</div></div></section><section className="stat-card"><h3>最近 52 周完成热力图</h3><ActivityHeatmap today={model.today} counts={counts} mode="completed" selected={selectedDay} onSelect={setChosenDay}/></section><p className="muted small">{scoped?'以上为所选清单的精确聚合指标；兑换余额为全工作区。积分明细、清单分布仍依赖完整统计；完整统计及回顾仍受原安全预算限制。':'以上为精确聚合指标；积分明细、清单分布仍依赖完整统计。可选择单独清单读取完整统计；回顾报告仍受原安全预算限制。'}</p>{partitionStatus}<PartitionSections partitions={partitions} today={model.today} range={range} wallet={wallet}/><EvidenceOverview source={evidence} selectedDay={selectedDay} onDay={setChosenDay} onOpen={onOpen} onOpenReport={date=>navigate('report',date)} blocked={busy}/></div>
}
export function StatisticsWorkspace({app,version,today,zone,busy,lists,onOpen,navigate}:{app:V3Application;version:Cursor;today:string;zone:string;busy:boolean;lists:ListRow[];onOpen:(id:EntityId)=>void;navigate:(key:string,date?:string)=>boolean}){
 const [chosen,setChosen]=useState<EntityId|null>(null);
 const [detailScope,setDetailScope]=useState<EntityId|null>(null);
 const [range,setRange]=useState(14);
 const scope=chosen&&lists.some(l=>l.id===chosen)?chosen:null;
 const wantsFull=scope===null||detailScope===scope;
 const indexes=useReportIndexes(app,version);
 const evidence={app,version,today,zone,scope,indexes};
 const {current,stale:reading,limited,error,rebuilding,retry}=useStatisticsRead(evidence,wantsFull);
 const {partitionCurrent,retryPartition}=useStatisticsPartitions(evidence,range);
 const partitions=partitionCurrent?.model??null;
 const stale=busy||reading;
 const showLimited=!!limited;
 const aggregationName=scope===null?'全局聚合':'清单聚合';
 const unavailable=aggregationName+(scope===null?'尚未就绪或已失效':'尚未就绪、迁移处理中或已失效');
 const scopeName=(id:EntityId|null)=>id===null?'所有清单':lists.find(l=>l.id===id)?.name??'已移除清单';
 const fullAvailable=!!current&&!stale&&!showLimited;
 const showPartitionsOnly=!showLimited&&!fullAvailable&&!!error&&!!partitions;
 const partitionNotice=partitionCurrent?.error?'分区统计读取失败：'+partitionCurrent.error:!partitionCurrent?'正在读取分区统计':!partitions?'分区统计尚未就绪或已失效，后台维护完成后自动刷新':!partitions.habits?'习惯分区超过安全读取预算':null;
 const partitionStatus=partitionNotice&&<p role="status" className="muted small" data-p2-status>{partitionNotice}；{fullAvailable?'当前使用原完整统计口径。':'未就绪或超限指标不显示为零。'}{partitionCurrent?.error&&<button className="secondary compact" onClick={retryPartition}>重试分区统计</button>}</p>;
 const walletFor=(balance:number)=><section className="stat-card points-wallet" aria-label="积分兑换"><h3 tabIndex={-1}>积分兑换</h3><div className="wallet-grid"><div><small>可兑换余额（含本机待确认操作）</small><strong>{balance}</strong></div></div><div className="workspace-actions"><button className="secondary" onClick={()=>navigate('module:reward')}>奖励清单</button><button className="secondary" onClick={()=>navigate('module:redemption')}>兑换记录</button></div><p className="muted small">余额来自 V3 权威本地账本。积分目标及原版奖励弹层尚未迁移。</p></section>;
 return <section aria-label="统计" className="v3-statistics-workspace">
 <header className="v3-analysis-heading"><h1>统计</h1><details className="v3-analysis-notes"><summary>统计口径</summary><p>任务及关联专注按选定清单完整读取，专注与习惯覆盖最近364天；未绑定或已移除任务的专注仅计入所有清单。习惯和兑换余额始终为全工作区指标。有目标快照的打卡按首次记录目标计算；旧记录按习惯基线目标估算。尚未同步到本机的远端数据不计入。</p></details></header>
 <div className="workspace-actions stats-toolbar"><label><span>清单 </span><SmartSelect aria-label="统计清单" value={scope??'all'} onValueChange={(value:string)=>{setDetailScope(null);setChosen(value==='all'?null:value as EntityId);retry()}}><SelectOption value="all">所有清单</SelectOption>{lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect></label>{scope!==null&&<small className="muted">仅读取此清单；习惯与兑换余额为全工作区</small>}</div>
 {showLimited?<p role="status" className="v3-analysis-status">{scope===null?'精确全局概览':'精确清单概览'} · {limited.reason==='budget'?'完整明细超出安全预算':'有界聚合统计'}</p>:error?<p role="alert" className="v3-analysis-status">{error}{rebuilding?' · '+unavailable+'，后台维护完成后自动刷新':''}{scope===null?' · 可选择单独清单缩小读取范围':''}{current?' · 保留上次统计（'+scopeName(current.scopeListId)+'），暂不可操作':''}<button className="secondary compact" onClick={()=>{retry();retryPartition()}}>重新读取</button></p>:stale?<p role="status" className="v3-analysis-status">{current?'正在更新统计 · 显示上次结果（'+scopeName(current.scopeListId)+'）':'正在读取 '+scopeName(scope)+' 的完整本机统计…'}</p>:null}
 {!showLimited&&!fullAvailable&&partitionStatus}
 {showLimited&&<div aria-busy={busy} inert={busy}><AggregateOverview model={limited.model} navigate={navigate} scoped={scope!==null} scopeName={scopeName(scope)} range={range} setRange={setRange} partitions={partitions} partitionStatus={partitionStatus} wallet={walletFor(limited.model.balance)} evidence={evidence} onOpen={onOpen} busy={busy} onFull={scope!==null&&limited.reason==='summary'?()=>{setDetailScope(scope);retry()}:undefined}/></div>}
 {showPartitionsOnly&&partitions&&<div className="p2-independent-statistics" aria-busy={busy} inert={busy}><label>区间 <SmartSelect aria-label="分区统计区间" value={String(range)} onValueChange={(v:string)=>setRange(Number(v))}>{[7,14,30,90].map(n=><SelectOption key={n} value={String(n)}>近 {n} 天</SelectOption>)}</SmartSelect></label><PartitionSections partitions={partitions} today={today} range={range} wallet={walletFor(partitions.balance)}/></div>}
 {rebuilding&&!error&&<p role="status" className="muted small">{unavailable}；当前使用原完整统计路径，后台维护完成后自动刷新。</p>}
 {scope!==null&&wantsFull&&!showLimited&&<button className="secondary compact" onClick={()=>{setDetailScope(null);retry()}}>返回清单概览</button>}
 {current&&<div hidden={showLimited} aria-busy={stale} inert={stale}>
 <OriginalStats data={current.data} today={current.today} blocked={stale} reviewSelect={onOpen} onOpenReport={(date?:string)=>navigate('report',date)} onOpenGoals={()=>navigate('goals')} source={{durationForecast:true,queryListScope:current.scopeListId??'all',range,onRange:setRange,p3:evidence,partitions:stale?null:partitions,partitionStatus:fullAvailable?partitionStatus:null,wallet:walletFor(current.balance)}}/>
 </div>}</section>;
}
