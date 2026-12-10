import React,{useMemo,useState,useCallback,useLayoutEffect,useRef} from 'react';
import {WorkspaceSurface} from './WorkspaceSurface.jsx';
import {GoalPanel} from './GoalPanel.jsx';
import {DatePicker} from '../../components/DatePicker.jsx';
import {goalProgressAt} from '../../core/review-insights.js';
import {validDate} from '../../core/domain.js';
import {useGoalProgress} from './useGoalProgress.js';

export function GoalWorkspace({data,today,storage,onClose,onOpenReport,onEditingChange,progressSource=/** @type {((dates:string[],version:string)=>Promise<import('../../core/v3/goal-progress.ts').GoalProgressMap>)|undefined} */(undefined),progressVersion=/** @type {string|undefined} */(undefined),renderProjectGoals=/** @type {((cutoff:string,onDirty:(dirty:boolean)=>void)=>import('react').ReactNode)|undefined} */(undefined)}){
 const [date,setDate]=useState(today);
 const cutoff=validDate(date)&&date<=today?date:today;
 // Dirty flags protect navigation, but do not participate in rendering.
 // In particular, avoid a parent state update during a child's layout effect.
 const dirty=useRef({general:false,project:false}),notify=useRef(onEditingChange);
 notify.current=onEditingChange;
 const editingChange=useCallback(value=>{dirty.current.general=value;notify.current?.(dirty.current.general||dirty.current.project)},[]);
 const projectEditingChange=useCallback(value=>{dirty.current.project=value;notify.current?.(dirty.current.general||dirty.current.project)},[]);
 useLayoutEffect(()=>()=>notify.current?.(false),[]);
 const local=useMemo(()=>progressSource?null:goalProgressAt(data,cutoff),[progressSource,data?.tasks,data?.sessions,cutoff]);
 const remote=useGoalProgress(progressSource,progressVersion,[cutoff]);
 const insights=progressSource?remote.rows?.[cutoff]:local;
 const change=d=>{if(d!==cutoff&&validDate(d)&&d<=today&&(!(dirty.current.general||dirty.current.project)||confirm('放弃未保存的目标编辑？')))setDate(d)};

 return <WorkspaceSurface quiet={!!progressSource} page title="目标管理" className="goal-workspace" onClose={onClose} description="管理本机目标版本，查看所选日期的月度及年度累计实际进展。">
  <div className="goal-workspace-toolbar"><div>{!progressSource&&<h2>目标与进展</h2>}<p className="muted small">所有清单 · 截至 {cutoff}</p></div><div className="review-dates"><DatePicker label="目标查询日期" value={cutoff} required onChange={change}/><button className="secondary compact" onClick={()=>change(today)}>今天</button></div></div>
  {progressSource&&!remote.ready&&<p role={remote.error?'alert':'status'}>{remote.error?'读取目标进展失败：'+remote.error:'正在读取当前版本的目标进展…'}{remote.error&&<button className="secondary compact" onClick={remote.retry}>重试</button>}</p>}
  <GoalPanel key={'general:'+cutoff} progressSource={progressSource} progressVersion={progressVersion} progressReady={!progressSource||remote.ready} data={data} insights={insights} storage={storage} live standalone reportDate={cutoff} today={today} onOpenReport={onOpenReport} onEditingChange={editingChange}/>
  {renderProjectGoals?.(cutoff,projectEditingChange)}
 </WorkspaceSurface>
}
