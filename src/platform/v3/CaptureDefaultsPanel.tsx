import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import type {ListRow,CatalogRow,EntityId} from '../../core/v3/contracts.ts';
import type {V3Application} from '../../services/v3/web-session.ts';
import type {UiPreferences} from '../../features/tasks/v3/ui-preferences.ts';
import {readCaptureDefaults,saveCaptureDefaults,type CaptureDefaults} from '../../features/tasks/v3/task-defaults.ts';
import {ListDefaults} from '../../components/ListDefaults.jsx';
const Original=ListDefaults as unknown as ComponentType<Record<string,unknown>>;
type ListWithSections=ListRow&{sections:Extract<CatalogRow,{kind:'section'}>[]};
export function CaptureDefaultsPanel({app,storage}:{app:V3Application;storage:UiPreferences}){
 const [rows,setRows]=useState<ListWithSections[]>([]),[more,setMore]=useState(false);
 const [config,setConfig]=useState<Record<string,CaptureDefaults>>({}),[error,setError]=useState('');
 const [loading,setLoading]=useState(true),[limit,setLimit]=useState(100),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController(),{signal}=controller;
  setLoading(true);setError('');
  void (async()=>{
   const before=await app.catalogVersion();
   const read=async(kind:'list'|'section',budget:number)=>{
    const result=[];let after:EntityId|undefined;
    while(result.length<=budget){
     signal.throwIfAborted();
     const size=Math.min(100,budget+1-result.length);
     const page=await app.listCatalog(kind,size,after,signal);
     result.push(...page);
     if(page.length<size)break;
     after=page.at(-1)!.id;
    }
    return result;
   };
   const [l,s]=await Promise.all([read('list',limit),read('section',10000)]);
   signal.throwIfAborted();
   if(s.length>10000)throw Error('分组超过安全读取预算；未提供不完整分组配置');
   if((await app.catalogVersion())!==before)throw Error('目录已变化，请重新读取');
   if(signal.aborted)return;
   const lists=new Map<EntityId,ListWithSections>();
   for(const row of l.slice(0,limit)){
    if(row.kind!=='list')throw Error('清单目录类型不一致');
    lists.set(row.id,{...row,sections:[]});
   }
   for(const row of s){
    if(row.kind!=='section')throw Error('分组目录类型不一致');
    lists.get(row.listId)?.sections.push(row);
   }
   setConfig(readCaptureDefaults(storage));
   setRows([...lists.values()]);
   setMore(l.length>limit);
  })().catch(e=>{if(!signal.aborted)setError(String(e))}).finally(()=>{if(!signal.aborted)setLoading(false)});
  return ()=>controller.abort();
 },[app,storage,limit,attempt]);
 if(loading)return <p role="status">正在读取清单与分组…</p>;
 if(error)return <><p role="alert">{error}</p><button className="secondary" onClick={()=>setAttempt(n=>n+1)}>重新读取目录</button></>;
 const setTaskDefaults=(id:EntityId,value:unknown)=>{
  try{setConfig(saveCaptureDefaults(storage,id,value,config))}
  catch(e){setError(e instanceof Error?e.message:String(e))}
 };
 return <>
  <Original captureOnly lists={rows} viewPrefs={{taskDefaults:config,setTaskDefaults}}/>
  {more&&<button className="secondary" disabled={limit>=10000} onClick={()=>setLimit(n=>n+100)}>加载更多清单</button>}
  {!rows.length&&<p>没有已读取的清单。</p>}
  <p className="muted small">日期无效、提醒已过期或时区存在歧义时不添加提醒。分组无效则拒绝创建，不会静默放入其他分组。配置仅保存在当前账号的本机，不同步。</p>
 </>;
}
