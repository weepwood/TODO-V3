import {useEffect,useRef,useState} from 'react';
import type {ComponentType} from 'react';
import {CheckCircle2,Circle,Timer,CalendarDays} from 'lucide-react';
import {WorkspaceMetrics} from '../../workspaces/WorkspaceMetrics.jsx';
import {ActivityHeatmap} from '../../workspaces/ActivityHeatmap.jsx';
import {StatsView} from '../../workspaces/StatsView.jsx';
import {V3Select as SmartSelect,V3Option as SelectOption} from '../../../components/TypedSelect.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
const OriginalStats=StatsView as unknown as ComponentType<Record<string,unknown>>;
type Overview=NonNullable<Awaited<ReturnType<V3Application['statisticsOverview']>>>;
const OVER_BUDGET='统计超过本机安全读取上限';
function AggregateOverview({model,navigate}:{model:Overview;navigate:(key:string,date?:string)=>boolean}){
 const [range,setRange]=useState(14);
 const days=model.days.slice(-range),completed=days.reduce((n,d)=>n+d.completed,0),focus=days.reduce((n,d)=>n+d.focusMs,0),count=days.reduce((n,d)=>n+d.focusCount,0);
 const counts=Object.fromEntries(model.days.map(d=>[d.date,d.completed])),max=Math.max(1,...days.map(d=>d.completed));
 return <div className="stats" data-aggregate-overview="true"><div className="view-toolbar stats-toolbar workspace-actions"><label>区间 <SmartSelect aria-label="统计区间" value={String(range)} onValueChange={(v:string)=>setRange(Number(v))}>{[7,14,30,90].map(n=><SelectOption key={n} value={String(n)}>近 {n} 天</SelectOption>)}</SmartSelect></label><button className="secondary compact" onClick={()=>navigate('report')}>任务回顾</button></div><h2 className="stats-section-title">全局统计概览</h2><WorkspaceMetrics className="stat-grid stats-overview-metrics" label="全局统计概览" items={[{label:'区间完成',value:completed,icon:CheckCircle2},{label:'待处理',value:model.pending,icon:Circle},{label:'区间专注分钟',value:Math.round(focus/60000),icon:Timer},{label:'有效专注次数',value:count,icon:CalendarDays},{label:'活跃任务',value:model.active},{label:'可兑换余额',value:model.balance}]}/><section className="stat-card"><h3>近 {range} 天完成趋势</h3><div className="completion-scroll"><div className="bars" style={{'--chart-days':days.length} as React.CSSProperties} role="img" aria-label={days.map(d=>d.date+' '+d.completed+'项').join('；')}>{days.map(d=><div key={d.date}><span>{d.completed||''}</span><i style={{height:d.completed/max*110}}/><small>{d.date.slice(5)}</small></div>)}</div></div></section><section className="stat-card"><h3>最近 52 周完成热力图</h3><ActivityHeatmap today={model.today} counts={counts} mode="completed" selected={model.today} onSelect={(date:string)=>navigate('report',date)}/></section><p className="muted small">以上为精确聚合指标；全局习惯、效率、积分明细、清单分布、日期钻取及时长预测暂不可用。可选择单独清单读取完整统计；回顾报告仍受原安全预算限制。</p></div>
}
type Result=Awaited<ReturnType<V3Application['statisticsWorkspace']>>;
export function StatisticsWorkspace({app,version,today,zone,busy,lists,onOpen,navigate}:{app:V3Application;version:Cursor;today:string;zone:string;busy:boolean;lists:ListRow[];onOpen:(id:EntityId)=>void;navigate:(key:string,date?:string)=>boolean}){
 const [published,setPublished]=useState<{app:V3Application;result:Result;attempt:number}|null>(null),[failure,setFailure]=useState<{app:V3Application;version:Cursor;today:string;zone:string;scope:EntityId|null;attempt:number;message:string}|null>(null),[attempt,retry]=useState(0),[chosen,setChosen]=useState<EntityId|null>(null);
 const [overview,setOverview]=useState<{app:V3Application;model:Overview;attempt:number}|null>(null);
 const [probe,setProbe]=useState<{app:V3Application;version:Cursor;today:string;zone:string;attempt:number;ready:boolean}|null>(null);
 const [limited,setLimited]=useState<{app:V3Application;version:Cursor;today:string;zone:string;attempt:number}|null>(null);
 const observedReady=useRef<boolean|undefined>(undefined);
 const scope=chosen&&lists.some(l=>l.id===chosen)?chosen:null;
 useEffect(()=>{let active=true;const controller=new AbortController();setFailure(null);
  const load=async()=>{
   const model=scope===null?await app.statisticsOverview(today,zone,version,controller.signal):null;
   if(!active)return;
   if(scope===null){observedReady.current=!!model;setProbe({app,version,today,zone,attempt,ready:!!model})}
   if(model){setOverview({app,model,attempt});if(model.active>=100000){setLimited({app,version,today,zone,attempt});return}}
   else if(scope===null)setOverview(null);
   try{const r=await app.statisticsWorkspace(today,zone,version,controller.signal,scope);if(active){if(r.scopeListId!==scope)throw Error('统计范围不一致');setPublished({app,result:r,attempt});setLimited(null)}}
   catch(e){if(model&&String(e).includes(OVER_BUDGET)){if(active)setLimited({app,version,today,zone,attempt});return}throw e}
  };
  load().catch(e=>{if(active)setFailure({app,version,today,zone,scope,attempt,message:String(e)})});
  return()=>{active=false;controller.abort()};
 },[app,version,today,zone,attempt,scope]);
 // Readiness can change without a catalog version change. Only the latest
 // status probe can invalidate a pending request or trigger a reload.
 useEffect(()=>{if(scope!==null)return;let active=true,serial=0;
  const inspect=()=>{const request=++serial;void app.indexMaintenanceStatus().then(flags=>{
   if(!active||request!==serial)return;
   const next=flags.at(-1);if(next===undefined)return;
   const previous=observedReady.current;observedReady.current=next;
   if(previous!==undefined&&previous!==next)retry(n=>n+1);
  },()=>{})};
  const off=app.subscribe(inspect);inspect();return()=>{active=false;off()}
 },[app,version,today,zone,scope]);
 const result=published?.app===app?published.result:null;
 const current=result?.today===today&&result.zone===zone?result:null;
 const error=failure?.app===app&&failure.version===version&&failure.today===today&&failure.zone===zone&&failure.scope===scope&&failure.attempt===attempt?failure.message:'';
 const stale=busy||current?.viewVersion!==version||current?.scopeListId!==scope||published?.attempt!==attempt||!!error;
 const matches=(value:{app:V3Application;version:Cursor;today:string;zone:string;attempt:number}|null)=>value?.app===app&&value.version===version&&value.today===today&&value.zone===zone&&value.attempt===attempt;
 const exactOverview=scope===null&&overview?.app===app&&overview.model.viewVersion===version&&overview.model.today===today&&overview.model.zone===zone&&overview.attempt===attempt?overview.model:null;
 const showLimited=!!exactOverview&&matches(limited);
 const rebuilding=scope===null&&matches(probe)&&probe?.ready===false;
 const scopeName=(id:EntityId|null)=>id===null?'所有清单':lists.find(l=>l.id===id)?.name??'已移除清单';
 return <section aria-label="统计" className="v3-statistics-workspace">
 <header className="v3-analysis-heading"><h1>统计</h1><details className="v3-analysis-notes"><summary>统计口径</summary><p>任务及关联专注按选定清单完整读取，专注与习惯覆盖最近364天；未绑定或已移除任务的专注仅计入所有清单。习惯和兑换余额始终为全工作区指标。有目标快照的打卡按首次记录目标计算；旧记录按习惯基线目标估算。尚未同步到本机的远端数据不计入。</p></details></header>
 <div className="workspace-actions stats-toolbar"><label><span>清单 </span><SmartSelect aria-label="统计清单" value={scope??'all'} onValueChange={(value:string)=>setChosen(value==='all'?null:value as EntityId)}><SelectOption value="all">所有清单</SelectOption>{lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect></label>{scope!==null&&<small className="muted">仅读取此清单；习惯与兑换余额为全工作区</small>}</div>
 {showLimited?<p role="status" className="v3-analysis-status">精确全局概览 · 完整明细超出安全预算</p>:error?<p role="alert" className="v3-analysis-status">{error}{rebuilding?' · 全局聚合尚未就绪或已失效，后台重建后自动刷新':''}{scope===null?' · 可选择单独清单缩小读取范围':''}{current?' · 保留上次统计（'+scopeName(current.scopeListId)+'），暂不可操作':''}<button className="secondary compact" onClick={()=>retry(n=>n+1)}>重新读取</button></p>:stale?<p role="status" className="v3-analysis-status">{current?'正在更新统计 · 显示上次结果（'+scopeName(current.scopeListId)+'）':'正在读取 '+scopeName(scope)+' 的完整本机统计…'}</p>:null}
 {showLimited&&<div aria-busy={busy} inert={busy}><AggregateOverview model={exactOverview!} navigate={navigate}/></div>}
 {rebuilding&&!error&&<p role="status" className="muted small">全局聚合尚未就绪或已失效；当前使用原完整统计路径，后台重建后自动刷新。</p>}
 {current&&<div hidden={showLimited} aria-busy={stale} inert={stale}>
 <OriginalStats data={current.data} today={today} blocked={stale} reviewSelect={onOpen} onOpenReport={(date?:string)=>navigate('report',date)} onOpenGoals={()=>navigate('goals')} source={{durationForecast:true,queryListScope:current.scopeListId??'all',wallet:<section className="stat-card points-wallet" aria-label="积分兑换"><h3 tabIndex={-1}>积分兑换</h3><div className="wallet-grid"><div><small>可兑换余额（含本机待确认操作）</small><strong>{current.balance}</strong></div></div><div className="workspace-actions"><button className="secondary" onClick={()=>navigate('module:reward')}>奖励清单</button><button className="secondary" onClick={()=>navigate('module:redemption')}>兑换记录</button></div><p className="muted small">余额来自 V3 权威本地账本。积分目标及原版奖励弹层尚未迁移。</p></section>}}/>
 </div>}</section>;
}
