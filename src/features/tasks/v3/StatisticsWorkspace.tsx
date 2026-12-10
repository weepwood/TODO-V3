import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import {StatsView} from '../../workspaces/StatsView.jsx';
import {V3Select as SmartSelect,V3Option as SelectOption} from '../../../components/TypedSelect.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
const OriginalStats=StatsView as unknown as ComponentType<Record<string,unknown>>;
type Result=Awaited<ReturnType<V3Application['statisticsWorkspace']>>;
export function StatisticsWorkspace({app,version,today,zone,busy,lists,onOpen,navigate}:{app:V3Application;version:Cursor;today:string;zone:string;busy:boolean;lists:ListRow[];onOpen:(id:EntityId)=>void;navigate:(key:string,date?:string)=>boolean}){
 const [published,setPublished]=useState<{app:V3Application;result:Result;attempt:number}|null>(null),[failure,setFailure]=useState<{app:V3Application;version:Cursor;today:string;zone:string;scope:EntityId|null;attempt:number;message:string}|null>(null),[attempt,retry]=useState(0),[chosen,setChosen]=useState<EntityId|null>(null);
 const scope=chosen&&lists.some(l=>l.id===chosen)?chosen:null;
 useEffect(()=>{let active=true;const controller=new AbortController();setFailure(null);
  app.statisticsWorkspace(today,zone,version,controller.signal,scope).then(r=>{if(active){if(r.scopeListId!==scope)throw Error('统计范围不一致');setPublished({app,result:r,attempt})}}).catch(e=>{if(active)setFailure({app,version,today,zone,scope,attempt,message:String(e)})});return()=>{active=false;controller.abort()};
 },[app,version,today,zone,attempt,scope]);
 const result=published?.app===app?published.result:null;
 const current=result?.today===today&&result.zone===zone?result:null;
 const error=failure?.app===app&&failure.version===version&&failure.today===today&&failure.zone===zone&&failure.scope===scope&&failure.attempt===attempt?failure.message:'';
 const stale=busy||current?.viewVersion!==version||current?.scopeListId!==scope||published?.attempt!==attempt||!!error;
 const scopeName=(id:EntityId|null)=>id===null?'所有清单':lists.find(l=>l.id===id)?.name??'已移除清单';
 return <section aria-label="统计" className="v3-statistics-workspace">
 <header className="v3-analysis-heading"><h1>统计</h1><details className="v3-analysis-notes"><summary>统计口径</summary><p>任务及关联专注按选定清单完整读取，专注与习惯覆盖最近364天；未绑定或已移除任务的专注仅计入所有清单。习惯和兑换余额始终为全工作区指标。有目标快照的打卡按首次记录目标计算；旧记录按习惯基线目标估算。尚未同步到本机的远端数据不计入。</p></details></header>
 <div className="workspace-actions stats-toolbar"><label><span>清单 </span><SmartSelect aria-label="统计清单" value={scope??'all'} onValueChange={(value:string)=>setChosen(value==='all'?null:value as EntityId)}><SelectOption value="all">所有清单</SelectOption>{lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect></label>{scope!==null&&<small className="muted">仅读取此清单；习惯与兑换余额为全工作区</small>}</div>
 {error?<p role="alert" className="v3-analysis-status">{error}{scope===null?' · 可选择单独清单缩小读取范围':''}{current?' · 保留上次统计（'+scopeName(current.scopeListId)+'），暂不可操作':''}<button className="secondary compact" onClick={()=>retry(n=>n+1)}>重新读取</button></p>:stale?<p role="status" className="v3-analysis-status">{current?'正在更新统计 · 显示上次结果（'+scopeName(current.scopeListId)+'）':'正在读取 '+scopeName(scope)+' 的完整本机统计…'}</p>:null}
 {current&&<div aria-busy={stale} inert={stale}>
 <OriginalStats data={current.data} today={today} blocked={stale} reviewSelect={onOpen} onOpenReport={(date?:string)=>navigate('report',date)} onOpenGoals={()=>navigate('goals')} source={{durationForecast:true,queryListScope:current.scopeListId??'all',wallet:<section className="stat-card points-wallet" aria-label="积分兑换"><h3 tabIndex={-1}>积分兑换</h3><div className="wallet-grid"><div><small>可兑换余额（含本机待确认操作）</small><strong>{current.balance}</strong></div></div><div className="workspace-actions"><button className="secondary" onClick={()=>navigate('module:reward')}>奖励清单</button><button className="secondary" onClick={()=>navigate('module:redemption')}>兑换记录</button></div><p className="muted small">余额来自 V3 权威本地账本。积分目标及原版奖励弹层尚未迁移。</p></section>}}/>
 </div>}</section>;
}
