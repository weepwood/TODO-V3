import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import type {ListRow,CatalogRow,EntityId} from '../../core/v3/contracts.ts';
import type {V3Application} from '../../services/v3/web-session.ts';
import type {UiPreferences} from '../../features/tasks/v3/ui-preferences.ts';
import {readCaptureDefaults,saveCaptureDefaults} from '../../features/tasks/v3/task-defaults.ts';
import {ListDefaults} from '../../components/ListDefaults.jsx';
const Original=ListDefaults as unknown as ComponentType<Record<string,unknown>>;
export function CaptureDefaultsPanel({app,storage}:{app:V3Application;storage:UiPreferences}){
 const [lists,setLists]=useState<ListRow[]>([]),[sections,setSections]=useState<Extract<CatalogRow,{kind:'section'}>[]>([]),[more,setMore]=useState(false),[config,setConfig]=useState(()=>readCaptureDefaults(storage)),[error,setError]=useState(''),[loading,setLoading]=useState(false),[limit,setLimit]=useState(100),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);void (async()=>{
  const before=await app.catalogVersion();
  const read=async(kind:'list'|'section',budget:number)=>{
   const result=[];let after:EntityId|undefined;
   while(result.length<=budget){const page=await app.listCatalog(kind,Math.min(100,budget+1-result.length),after);result.push(...page);if(page.length===0||result.length>budget)break;after=page.at(-1)!.id}
   return result;
  };
  const [l,s]=await Promise.all([read('list',limit),read('section',10000)]);
  if(s.length>10000)throw Error('分组超过安全读取预算；未提供不完整分组配置');
  if((await app.catalogVersion())!==before)throw Error('目录已变化，请重新读取');
  if(active){setLists(l.filter((r):r is ListRow=>r.kind==='list').slice(0,limit));setSections(s.filter((r):r is Extract<CatalogRow,{kind:'section'}>=>r.kind==='section'));setMore(l.length>limit);setError('')}
 })().catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[app,limit,attempt]);
 const rows=lists.map(l=>({...l,sections:sections.filter(s=>s.listId===l.id)}));
 return <>{error&&<><p role="alert">{error}</p><button className="secondary" onClick={()=>setAttempt(n=>n+1)}>重新读取目录</button></>}{loading?<p role="status">正在读取清单与分组…</p>:<Original captureOnly lists={rows} viewPrefs={{taskDefaults:config,setTaskDefaults:(id:EntityId,value:unknown)=>{try{setConfig(saveCaptureDefaults(storage,id,value));setError('')}catch(e){setError(String(e))}}}}/>}{more&&<button className="secondary" disabled={loading||limit>=10000} onClick={()=>setLimit(n=>n+100)}>加载更多清单</button>}{!loading&&!lists.length&&<p>没有已读取的清单。</p>}<p className="muted small">默认属性仅用于本机清单录入和快捷录入；日期无效、提醒已过期或时区存在歧义时不添加提醒。分组无效则拒绝创建，不会静默放入其他分组。配置仅保存在当前账号的本机，不同步。</p></>;
}
