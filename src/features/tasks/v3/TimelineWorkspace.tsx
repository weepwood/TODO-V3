import {useEffect,useMemo,useState} from 'react';
import type {ComponentType} from 'react';
import ProjectTimeline from '../../../components/ProjectTimeline.jsx';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {timelinePresentation} from '../../../core/v3/timeline.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {UiPreferences} from './ui-preferences.ts';
type Result=Extract<Awaited<ReturnType<V3Application['timelineWorkspace']>>,{status:'ok'}>;
const OriginalTimeline=ProjectTimeline as unknown as ComponentType<Record<string,unknown>>;
export function TimelineWorkspace({app,version,today,zone,lists,busy,onOpen,preferences}:{app:V3Application;version:Cursor;today:string;zone:string;lists:ListRow[];busy:boolean;onOpen:(id:EntityId)=>void;preferences:UiPreferences}){
 const compact=useCompactLayout(),[scope,setScope]=useState<EntityId|null>(null),[result,setResult]=useState<Result|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const readScope=result?.scopeId===null&&result.complete?null:scope;
 useEffect(()=>{
  const controller=new AbortController();let active=true;setLoading(true);setError('');
  app.timelineWorkspace(version,readScope,controller.signal).then(p=>{if(!active)return;if(p.status==='restart'){setResult(null);setError('数据版本已变化，请重新读取');return}setResult(p)}).catch(e=>{if(active){setResult(null);setError(String(e))}}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false;controller.abort()};
 },[app,version,readScope,attempt]);
 const current=result?.viewVersion===version&&(result.scopeId===scope||result.scopeId===null&&result.complete)?result:null,complete=!!current?.complete&&!loading&&!busy;
 const data=useMemo(()=>timelinePresentation(current?.tasks??[],current?.related??[],[...new Map([...lists,...(current?.lists??[])].map(l=>[l.id,l])).values()],current?.sections??[],current?.progress??{},zone),[current,lists,zone]);
 return <section aria-label="项目时间线" className="v3-planning"><h1>项目时间线</h1>{error&&<p role="alert">{error}<button type="button" className="secondary" onClick={()=>retry(n=>n+1)}>重新读取</button></p>}
 <OriginalTimeline data={data} today={today} select={onOpen} showPeriods={false} showProgress storage={preferences} compact={compact} blocked={busy||loading||!current} source={{scope,onScopeChange:(id:string)=>setScope((id||null) as EntityId|null),loading:loading||busy,complete,relationsReady:complete&&current?.scopeId===null&&!!current?.dependenciesComplete,dependenciesComplete:!!current?.dependenciesComplete,progressComplete:!!current?.progressComplete,catalogMore:!!current?.catalogMore}}/>
 </section>;
}
