import {ProjectArchivePanel} from './ProjectArchivePanel.tsx';
import {ProjectForecastPanel} from './ProjectForecastPanel.tsx';
import {useEffect,useMemo,useState} from 'react';
import type {ComponentType} from 'react';
import ProjectTimeline from '../../../components/ProjectTimeline.jsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {timelinePresentation,timelinePeriodCommand} from '../../../core/v3/timeline.ts';
import type {TimelinePeriodSnapshot} from '../../../core/v3/timeline.ts';
import type {Cursor,EntityId,ListRow,ExecutionPeriod} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Run} from './TaskOrganization.tsx';
import type {UiPreferences} from './ui-preferences.ts';
type Result=Extract<Awaited<ReturnType<V3Application['timelineWorkspace']>>,{status:'ok'}>;
const OriginalTimeline=ProjectTimeline as unknown as ComponentType<Record<string,unknown>>;
export function TimelineWorkspace({app,version,today,zone,lists,busy,onOpen,preferences,run}:{app:V3Application;version:Cursor;today:string;zone:string;lists:ListRow[];busy:boolean;onOpen:(id:EntityId)=>void;preferences:UiPreferences;run:Run}){
 const compact=useCompactLayout(),[scope,setScope]=useState<EntityId|null>(null),[published,setPublished]=useState<{app:V3Application;result:Result|null}|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const result=published?.app===app?published.result:null;
 const readScope=result?.scopeId===null&&result.complete?null:scope;
 useEffect(()=>{
  const controller=new AbortController();let active=true;setLoading(true);setError('');
  app.timelineWorkspace(version,readScope,controller.signal).then(p=>{if(!active)return;if(p.status==='restart'){setPublished({app,result:null});setError('数据版本已变化，请重新读取');return}setPublished({app,result:p})}).catch(e=>{if(active){setPublished({app,result:null});setError(String(e))}}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false;controller.abort()};
 },[app,version,readScope,attempt]);
 const current=result?.viewVersion===version&&(result.scopeId===scope||result.scopeId===null&&result.complete)?result:null,complete=!!current?.complete&&!loading&&!busy;
 const data=useMemo(()=>timelinePresentation(current?.tasks??[],current?.related??[],[...new Map([...lists,...(current?.lists??[])].map(l=>[l.id,l])).values()],current?.sections??[],current?.progress??{},zone,version),[current,lists,zone,version]);
 // Do not expose a zero-row layout during the first read. Its replacement
 // would put a task under the pointer aimed at the archive below. On a
 // failed read, keep independent history available alongside the retry.
 if(published?.app!==app)return <section aria-label="项目时间线" className="v3-planning" aria-busy="true"><h1>项目时间线</h1><p className="muted small" role="status">正在读取本机任务…</p></section>;
 return <section aria-label="项目时间线" className="v3-planning"><h1>项目时间线</h1>{error&&<p role="alert">{error}<button type="button" className="secondary" onClick={()=>retry(n=>n+1)}>重新读取</button></p>}
 <OriginalTimeline data={data} today={today} select={onOpen} showPeriods={true} onPeriodChange={(id:EntityId,period:ExecutionPeriod,expected:TimelinePeriodSnapshot)=>run(async()=>{const row=current?.tasks.find(r=>r.id===id);if(!row)throw Error('任务不在当前读取范围内');const c=timelinePeriodCommand(row,version,zone,expected,period);if(c)await app.executeFromView(c,version)})} showProgress storage={preferences} compact={compact} blocked={busy||loading||!current} source={{scope,onScopeChange:(id:string)=>setScope((id||null) as EntityId|null),loading:loading||busy,complete,relationsReady:complete&&current?.scopeId===null&&!!current?.dependenciesComplete,dependenciesComplete:!!current?.dependenciesComplete,progressComplete:!!current?.progressComplete,catalogMore:!!current?.catalogMore}}/>
 <ProjectForecastPanel app={app} version={version} scope={scope} today={today} zone={zone} preferences={preferences} disabled={busy||loading||!current} onOpen={onOpen}/>
 <ProjectArchivePanel app={app} version={version} scope={scope} zone={zone} preferences={preferences} disabled={busy||loading||!current} run={run}/>
 </section>;
}
