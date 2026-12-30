import {useEffect,useLayoutEffect,useMemo,useState,useRef} from 'react';
import {V3Select,V3Option} from '../../../components/TypedSelect.ts';
import type {Cursor,EntityId,ListRow} from '../../../core/v3/contracts.ts';
import {PROJECT_GOAL_HISTORY_LIMIT,PROJECT_GOAL_LINK_LIMIT,buildProjectGoalExport,validateProjectGoal} from '../../../core/v3/project-goals.ts';
import type {ProjectGoal} from '../../../core/v3/project-goals.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {textFeedback} from '../../../core/v3/form-validation.ts';
import {useProjectTaskSearch} from './useProjectTaskSearch.ts';
import {newEntityId} from './task-intents.ts';
type Model=Awaited<ReturnType<V3Application['projectGoalModel']>>;
type Draft={app:V3Application;goal:ProjectGoal;version:Cursor;labels:Record<string,string|null>};
type Props={app:V3Application;version:Cursor|undefined;cutoff:string;zone:string;lists:ListRow[];onDirty:(dirty:boolean)=>void;select:(id:EntityId)=>void};
const actions={create:'创建',update:'更新',delete:'删除'};
export function ProjectGoals({app,version,cutoff,zone,lists,onDirty,select}:Props){
 const [kind,setKind]=useState<'month'|'year'>('month'),period=cutoff.slice(0,kind==='month'?7:4);
 const [expanded,setExpanded]=useState(false),[result,setResult]=useState<{app:V3Application;data:Model}|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[attempt,retry]=useState(0);
 const [draft,setDraft]=useState<Draft|null>(null),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState('');
 const [restored,setRestored]=useState('');
 const [listId,setListId]=useState('');
 const [catalog,setCatalog]=useState<ListRow[]>([]),[catalogMore,setCatalogMore]=useState(false),[catalogError,setCatalogError]=useState('');
 const [catalogBusy,setCatalogBusy]=useState(false);
 const current=useRef({app,version,id:draft?.goal.id});current.current={app,version,id:draft?.goal.id};
 const sameRequest=(r:typeof current.current)=>r.app===current.current.app&&r.version===current.current.version&&r.id===current.current.id;
 useLayoutEffect(()=>{onDirty(!!draft||saving);return()=>onDirty(false)},[draft!==null,saving,onDirty]);
 useEffect(()=>{if(!expanded||version===undefined)return;const abort=new AbortController();setLoading(true);setError('');
  app.projectGoalModel(period,cutoff,zone,version,abort.signal).then(data=>{if(!abort.signal.aborted)setResult({app,data})},e=>{if(!abort.signal.aborted)setError(String(e))}).finally(()=>{if(!abort.signal.aborted)setLoading(false)});
  return()=>abort.abort();
 },[app,version,period,cutoff,zone,attempt,expanded]);
 useEffect(()=>{setDraft(null);setResult(null);setSaveError('');setRestored('');setCatalog([])},[app]);
 const data=result?.app===app&&result.data.period===period&&result.data.cutoff===cutoff&&result.data.zone===zone?result.data:null,ready=!!data&&data.viewVersion===version&&!loading&&!error;
 const history=useMemo(()=>{
  if(!data?.history.length)return [];
  const date=new Intl.DateTimeFormat('zh-CN',{timeZone:data.zone,dateStyle:'medium',timeStyle:'medium'});
  return data.history.map(v=>({...v,time:date.format(new Date(v.at))})).reverse();
 },[data]);
 const locked=!draft||saving||!ready||draft.version!==version||draft.app!==app;
 const tasks=useProjectTaskSearch(app,draft?.goal.id,draft?.version,locked);
 const update=(patch:Partial<ProjectGoal>)=>setDraft(d=>d?{...d,goal:{...d.goal,...patch}}:d);
 const start=(goal?:ProjectGoal)=>{
  if(!ready||version===undefined)return;
  setDraft({app,goal:goal?structuredClone(goal):{id:newEntityId(),period,title:'',listIds:[],taskIds:[],completed:0,focusMinutes:0},version,labels:{...data.labels}});
  setSaveError('');setRestored('');setListId('');setCatalog([]);setCatalogMore(false);setCatalogError('');setCatalogBusy(false);
 };
 const allLists=useMemo(()=>[...new Map([...lists,...catalog].map(l=>[l.id,l])).values()],[lists,catalog]);
 useEffect(()=>{if(!draft||draft.version!==version||draft.app!==app)return;let active=true;setCatalogBusy(true);
  app.listCatalog('list',101).then(async rows=>{if(await app.catalogVersion()!==version)throw Error('清单版本已变化');if(active){setCatalog(rows.slice(0,100).filter((r):r is ListRow=>r.kind==='list'));setCatalogMore(rows.length>100)}},e=>{throw e}).catch(e=>{if(active)setCatalogError(String(e))}).finally(()=>{if(active)setCatalogBusy(false)});
  return()=>{active=false};
 },[app,draft?.goal.id,draft?.version,version]);
 const moreLists=async()=>{if(locked||catalogBusy||!catalog.length)return;const request=current.current;setCatalogBusy(true);setCatalogError('');
  try{const rows=await app.listCatalog('list',101,catalog.at(-1)!.id);if(await app.catalogVersion()!==version)throw Error('清单版本已变化');if(sameRequest(request)){setCatalog(old=>[...old,...rows.slice(0,100).filter((r):r is ListRow=>r.kind==='list')]);setCatalogMore(rows.length>100)}}catch(e){if(sameRequest(request))setCatalogError(String(e))}finally{if(sameRequest(request))setCatalogBusy(false)}};
 const add=(type:'listIds'|'taskIds',id:EntityId,label:string)=>setDraft(d=>{if(!d||locked||d.goal[type].includes(id)||d.goal.listIds.length+d.goal.taskIds.length>=PROJECT_GOAL_LINK_LIMIT)return d;return {...d,goal:{...d.goal,[type]:[...d.goal[type],id]},labels:{...d.labels,[id]:label}}});
 const remove=(type:'listIds'|'taskIds',id:EntityId)=>{if(!locked&&draft)update({[type]:draft.goal[type].filter(x=>x!==id)})};
 const titleError=draft&&textFeedback('目标名称',draft.goal.title,100);
 const valid=useMemo(()=>{try{validateProjectGoal(draft?.goal);return true}catch{return false}},[draft?.goal]);
 const save=async(goal:ProjectGoal|null,id:EntityId,restore=false)=>{
  if(!ready||version===undefined||saving||draft&&(!valid||locked))return;
  setSaving(true);setSaveError('');setRestored('');
  try{
   await app.saveProjectGoal(id,goal,version,restore);
   if(current.current.app===app){
    if(restore&&goal)setRestored('已恢复 '+goal.period+' · '+goal.title);
    setDraft(null);retry(n=>n+1);
   }
  }catch(e){if(current.current.app===app)setSaveError(String(e))}finally{setSaving(false)}
 };
 const exportGoals=()=>{
  if(!ready||draft||saving)return;
  setSaveError('');
  try{
   const file=buildProjectGoalExport(data.allGoals,data.history,new Date().toISOString());
   const url=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='todo-v3-project-goals.json';
   try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
  }catch(e){setSaveError(String(e))}
 };
 return <details className="review-section" open={expanded} onToggle={e=>{if(!e.currentTarget.open&&draft){e.currentTarget.open=true;return}setExpanded(e.currentTarget.open)}}>
  <summary>项目关联目标</summary>
  {/* Keep one content slot. WebKit can reset the scroll container when a
      direct child of the open details element disappears during a click. */}
  <div>
   <p className="muted small">按当前清单成员与单独指定的任务并集统计，重复关联只计一次。专注仅计本周期已保存、绑定有效任务的专注（按开始日期归属）；不同目标可共享贡献，不可相加为总量。仅本机工作区，不回填历史归属。</p>
   <div className="workspace-actions">
    <V3Select aria-label="项目目标周期" value={kind} disabled={!!draft||saving} onValueChange={v=>setKind(v as 'month'|'year')}><V3Option value="month">月度</V3Option><V3Option value="year">年度</V3Option></V3Select>
    <span>{period}</span>
    <button type="button" className="secondary compact" disabled={!ready||!!draft||saving} onClick={()=>start()}>新建项目目标</button>
    <button type="button" className="secondary compact" disabled={!ready||!!draft||saving} onClick={exportGoals}>导出项目目标</button>
   </div>
   {!ready&&expanded&&<p role={error?'alert':'status'}>{error?(error+(data?' · 保留上次结果，暂不可操作':'')):(data?'正在更新项目目标，暂不可操作…':'正在读取项目目标…')}{error&&<button type="button" className="text-link" onClick={()=>retry(n=>n+1)}>重试</button>}</p>}
   {data&&data.pendingCount>0&&<p className="muted small">当前统计包含 {data.pendingCount} 项待同步操作，可能变化。</p>}
   {ready&&!data.rows.length&&!draft&&<p className="muted small">该周期没有项目关联目标。</p>}
   {data&&data.rows.map(r=><div key={r.goal.id} className="review-section">
    <div className="record-row"><strong>{r.goal.title}</strong><div className="workspace-actions"><button type="button" className="secondary compact" disabled={!ready||!!draft||saving} onClick={()=>start(r.goal)}>编辑项目目标</button><button type="button" className="secondary compact" disabled={!ready||!!draft||saving} onClick={()=>{if(ready&&confirm('删除该项目目标？任务和专注记录不受影响。'))void save(null,r.goal.id)}}>删除</button></div></div>
    <small>关联清单：{r.goal.listIds.map(id=>data.labels[id]??'不可用清单').join('、')||'无'} · 当前成员 {r.active} 项 · 待办 {r.pending} 项 · 有贡献 {r.contributors} 项</small>
    {r.goal.taskIds.length>0&&<div className="workspace-actions">{r.goal.taskIds.map(id=>data.labels[id]?<button type="button" className="text-link" key={id} disabled={!ready||!!draft||saving} onClick={()=>{if(ready)select(id)}}>{data.labels[id]}</button>:<small key={id}>不可用任务</small>)}</div>}
    <div className="insight-goals">{([['completed','完成任务','项'],['focusMinutes','绑定专注','分钟']] as const).map(([k,label,unit])=><div key={k}><div className="record-row"><strong>{label}</strong><span>{r[k]}{r.goal[k]>0?' / '+r.goal[k]:''} {unit}</span></div>{r.goal[k]>0&&<progress aria-label={r.goal.title+' '+label} value={Math.min(r[k],r.goal[k])} max={r.goal[k]}/>}</div>)}</div>
    <details><summary>贡献明细 · {r.contributors} 项任务</summary>
     <small className="muted">按任务当前所属清单分组；同一目标内不重复统计。专注按分钟四舍五入，分组显示之和可能与总量略有差异。</small>
     {r.groups.map(g=><div key={g.listId} className="record-row"><span>{data.labels[g.listId]??'不可用清单'}</span><small>{g.members} 项 · 本期完成 {g.completed} 项 · 专注 {g.focusMinutes} 分钟</small></div>)}
     {r.topContributors.length>0&&<p className="muted small">显示 {r.topContributors.length}/{r.contributors} 项贡献任务，按有效专注从多到少排序（同等专注时已完成优先）：</p>}
     {r.topContributors.map(t=><div key={t.id} className="record-row"><button type="button" className="text-link" disabled={!ready||!!draft||saving} onClick={()=>{if(ready)select(t.id)}}>{t.title}</button><small>{t.completed?'本期完成 · ':''}{t.focusMinutes} 分钟 · {t.focusCount} 项专注</small></div>)}
    </details>
   </div>)}
   {draft&&<form className="v3-form" onSubmit={e=>{e.preventDefault();if(valid&&!locked)void save(draft.goal,draft.goal.id)}}>
    <h4>{data?.rows.some(r=>r.goal.id===draft.goal.id)?'编辑':'新建'}项目目标</h4>
    {(draft.version!==version||draft.app!==app)&&<p role="alert">数据版本已变化，请取消后重新编辑。草稿未写入。</p>}
    <label>目标名称<input aria-label="项目目标名称" disabled={locked} value={draft.goal.title} onChange={e=>update({title:e.target.value})}/></label>
    {titleError&&<small role="alert">{titleError}</small>}
    <label>完成任务目标<input aria-label="项目完成任务目标" type="number" min={0} max={kind==='month'?100000:1000000} disabled={locked} value={draft.goal.completed} onChange={e=>update({completed:Number(e.target.value)})}/></label>
    <label>专注分钟目标<input aria-label="项目专注分钟目标" type="number" min={0} max={kind==='month'?44640:527040} disabled={locked} value={draft.goal.focusMinutes} onChange={e=>update({focusMinutes:Number(e.target.value)})}/></label>
    <div className="workspace-actions"><V3Select aria-label="关联项目清单" value={listId} disabled={locked} onValueChange={setListId}><V3Option value="">选择清单</V3Option>{allLists.filter(l=>!draft.goal.listIds.includes(l.id)).map(l=><V3Option key={l.id} value={l.id}>{l.name}</V3Option>)}</V3Select><button type="button" className="secondary compact" disabled={locked||!listId||draft.goal.listIds.length+draft.goal.taskIds.length>=PROJECT_GOAL_LINK_LIMIT} onClick={()=>{const l=allLists.find(l=>l.id===listId);if(l){add('listIds',l.id,l.name);setListId('')}}}>关联清单</button>{catalogMore&&<button type="button" className="secondary compact" disabled={locked||catalogBusy} onClick={()=>void moreLists()}>更多清单</button>}</div>
    {catalogError&&<p role="alert">{catalogError}</p>}
    <div className="workspace-actions">
     <input aria-label="搜索关联任务" value={tasks.text} disabled={locked}
      onChange={e=>tasks.changeText(e.target.value)}
      onKeyDown={e=>{
       if(e.key==='Enter'&&!e.nativeEvent.isComposing){
        e.preventDefault();void tasks.search();
       }
      }}/>
     <button type="button" className="secondary compact" disabled={tasks.disabled} onClick={()=>void tasks.search()}>搜索任务</button>
    </div>
    {tasks.error&&<p role="alert">{tasks.error}</p>}
    {tasks.busy&&<small role="status">正在搜索…</small>}
    {tasks.page&&<div className="review-rows">
     {tasks.page.rows.map(r=><div className="record-row" key={r.id}>
      <span>{r.title}</span>
      <button type="button" className="secondary compact" disabled={locked||tasks.busy||draft.goal.taskIds.includes(r.id)||draft.goal.listIds.length+draft.goal.taskIds.length>=PROJECT_GOAL_LINK_LIMIT} onClick={()=>add('taskIds',r.id,r.title)}>关联任务</button>
     </div>)}
     {!tasks.page.rows.length&&<small>本页无匹配任务。</small>}
     {tasks.page.next&&<button type="button" className="secondary compact" disabled={locked||tasks.busy} onClick={tasks.nextPage}>下一页任务</button>}
    </div>}
    <small>已关联 {draft.goal.listIds.length+draft.goal.taskIds.length}/{PROJECT_GOAL_LINK_LIMIT} 项</small>
    {(['listIds','taskIds'] as const).flatMap(type=>draft.goal[type].map(id=><div className="record-row" key={type+id}><span>{type==='listIds'?'清单':'任务'} · {draft.labels[id]??'不可用关联'}</span><button type="button" className="secondary compact" disabled={locked} onClick={()=>remove(type,id)}>移除</button></div>))}
    <div className="workspace-actions"><button type="button" className="secondary" disabled={saving} onClick={()=>setDraft(null)}>取消</button><button type="submit" className="primary" disabled={locked||!valid}>保存项目目标</button></div>
   </form>}
   {saveError&&<p role="alert">{saveError}</p>}
   {data&&<details className="goal-history">
    <summary>项目目标历史版本 · {history.length} 条</summary>
    <p className="muted small">全部周期共保留最近 {PROJECT_GOAL_HISTORY_LIMIT} 条。恢复仅替换同一目标的设置，删除记录可恢复删除前的设置。导出包含全部周期的目标与历史。</p>
    {restored&&<p role="status">{restored}</p>}
    {history.map(({at,time,action,goal},i)=><div className="record-row" key={history.length-i}>
     <span><time dateTime={at}>{time}</time> · {actions[action]} · {goal.period} · {goal.title} · 完成 {goal.completed} 项 · 专注 {goal.focusMinutes} 分钟</span>
     <button type="button" className="secondary compact" disabled={!ready||!!draft||saving} onClick={()=>{
      if(confirm('恢复 '+goal.period+'「'+goal.title+'」的目标设置？如有当前版本，将替换其设置。'))void save(goal,goal.id,true);
     }}>恢复此版本</button>
    </div>)}
   </details>}
  </div>
 </details>;
}
