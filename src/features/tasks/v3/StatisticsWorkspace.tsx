import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import {StatsView} from '../../workspaces/StatsView.jsx';
import type {Cursor,EntityId} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
const OriginalStats=StatsView as unknown as ComponentType<Record<string,unknown>>;
type Result=Awaited<ReturnType<V3Application['statisticsWorkspace']>>;
export function StatisticsWorkspace({app,version,today,zone,busy,onOpen,navigate}:{app:V3Application;version:Cursor;today:string;zone:string;busy:boolean;onOpen:(id:EntityId)=>void;navigate:(key:string,date?:string)=>boolean}){
 const [published,setPublished]=useState<{app:V3Application;result:Result}|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{let active=true;const controller=new AbortController();setError('');
  app.statisticsWorkspace(today,zone,version,controller.signal).then(r=>{if(active)setPublished({app,result:r})}).catch(e=>{if(active){setError(String(e))}});return()=>{active=false;controller.abort()};
 },[app,version,today,zone,attempt]);
 const result=published?.app===app?published.result:null;
 const current=result?.today===today&&result.zone===zone?result:null;
 const stale=busy||current?.viewVersion!==version||!!error;
 return <section aria-label="统计" className="v3-statistics-workspace">
 <header className="v3-analysis-heading"><h1>统计</h1><details className="v3-analysis-notes"><summary>统计口径</summary><p>基于当前本机完整读取的任务和最近364天有效专注、习惯记录；有目标快照的打卡按首次记录目标计算；旧记录按当前目标估算。尚未同步到本机的远端数据不计入。</p></details></header>
 {error?<p role="alert" className="v3-analysis-status">{error}{current?' · 保留上次统计，暂不可操作':''}<button className="secondary compact" onClick={()=>retry(n=>n+1)}>重新读取</button></p>:stale?<p role="status" className="v3-analysis-status">{current?'正在更新统计 · 显示上次结果':'正在读取完整本机统计…'}</p>:null}
 {current&&<div aria-busy={stale} inert={stale}>
 <OriginalStats data={current.data} today={today} blocked={stale} reviewSelect={onOpen} onOpenReport={(date?:string)=>navigate('report',date)} onOpenGoals={()=>navigate('goals')} source={{durationForecast:true,wallet:<section className="stat-card points-wallet" aria-label="积分兑换"><h3 tabIndex={-1}>积分兑换</h3><div className="wallet-grid"><div><small>可兑换余额（含本机待确认操作）</small><strong>{current.balance}</strong></div></div><div className="workspace-actions"><button className="secondary" onClick={()=>navigate('module:reward')}>奖励清单</button><button className="secondary" onClick={()=>navigate('module:redemption')}>兑换记录</button></div><p className="muted small">余额来自 V3 权威本地账本。积分目标及原版奖励弹层尚未迁移。</p></section>}}/>
 </div>}</section>;
}
