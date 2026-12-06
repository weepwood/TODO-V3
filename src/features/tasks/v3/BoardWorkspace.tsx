import {useEffect,useMemo,useRef,useState} from 'react';
import type {ComponentType,ReactNode,DragEvent,InputHTMLAttributes} from 'react';
import {CalendarDays,Layers} from 'lucide-react';
import {BoardCardContent,BoardColumn,writeBoardDrag} from '../../../components/BoardParts.jsx';
import {SmartSelect,SelectOption} from '../../../components/SmartSelect.jsx';
import {CheckInput,Segmented} from '../../../design-system/Controls.jsx';
import {NumberField} from '../../../ui.jsx';
import {BoardPresetControls} from '../../../components/BoardPresetControls.jsx';
import {useBoardMotion} from '../../../components/useBoardMotion.js';
import {useCompactLayout} from '../../../components/useCompactLayout.js';
import {ProgressValue} from '../TaskProgress.jsx';
import {boardGesture,boardCommand,boardLanes} from '../../../core/v3/board.ts';
import type {BoardGroup,BoardScope,BoardGesture} from '../../../core/v3/board.ts';
import type {TaskRow,ListRow,EntityId,Cursor,CatalogRow} from '../../../core/v3/contracts.ts';
import {readBoardState,writeBoardState,normalizeBoardPreferences,BOARD_FIELDS} from '../../../core/board-settings.js';
import {temporalLabel} from './task-intents.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {Run} from './TaskOrganization.tsx';
import type {V3Application} from '../../../services/v3/web-session.ts';
const Select=SmartSelect as ComponentType<{value:string;onValueChange:(v:string)=>void;children:ReactNode;disabled?:boolean;'aria-label'?:string}>;
const Option=SelectOption as ComponentType<{value:string;children:ReactNode;disabled?:boolean}>;
const Checkbox=CheckInput as ComponentType<InputHTMLAttributes<HTMLInputElement>>;
const Card=BoardCardContent as ComponentType<{id:string;title:string;priority:number;onOpen:()=>void;children:ReactNode;disabled?:boolean}>;
const Column=BoardColumn as ComponentType<{laneKey:string;title:string;color?:string;visible:boolean;dragOver:boolean;onDragOver:(e:DragEvent<HTMLElement>)=>void;onDragLeave:(e:DragEvent<HTMLElement>)=>void;onDrop:(e:DragEvent<HTMLElement>)=>void;count:ReactNode;children:ReactNode}>;
const LaneNav=Segmented as ComponentType<{as:string;className:string;label:string;options:{value:string;label:string}[];value:string;onValueChange:(v:string)=>void}>;
const WipField=NumberField as ComponentType<{label:string;value:number;min:number;max:number;onCommit:(v:number)=>void}>;
const Progress=ProgressValue as ComponentType<{task:TaskRow;compact?:boolean}>;
const supportedGroups=[['status','任务状态'],['priority','优先级'],['list','所属清单'],['tag','标签']] as const;
const groupValue=(v:string):BoardGroup=>supportedGroups.some(([k])=>k===v)?v as BoardGroup:'status';
const fields=BOARD_FIELDS.filter(([k])=>k!=='period');
export function BoardWorkspace({app,rows,owners,tags,lists,listId,version,busy,partial,run,onOpen,preferences}:{app:V3Application;rows:TaskRow[];owners:ListRow[];tags:CatalogRow[];lists:ListRow[];listId:EntityId|null;version:Cursor;busy:boolean;partial:boolean;run:Run;onOpen:(id:EntityId)=>void;preferences:UiPreferences}){
 const [state,setState]=useState(()=>readBoardState(preferences)),[prefsError,setPrefsError]=useState(false),[config,setConfig]=useState(false),[showCompleted,setShowCompleted]=useState(true);
 const [lane,setLane]=useState('all'),[dragOver,setDragOver]=useState<string|null>(null);
 const boardRef=useRef<HTMLDivElement>(null),gesture=useRef<BoardGesture|null>(null);
 const compact=useCompactLayout(),prefs=state.prefs,group=groupValue(prefs.group);
 const scope=useMemo<BoardScope>(()=>({group,listId,showCompleted}),[group,listId,showCompleted]);
 const allLists=useMemo(()=>Array.from(new Map([...lists,...owners].map(l=>[l.id,l])).values()),[lists,owners]);
 const lanes=useMemo(()=>boardLanes(rows,allLists,tags,scope),[rows,allLists,tags,scope]);
 const owner=(row:TaskRow)=>owners.find(l=>l.id===row.listId);
 const laneKey=lanes.some(r=>r.id===lane)?lane:'all',readOnly=group==='tag';
 useEffect(()=>{setLane('all');setDragOver(null);gesture.current=null},[group,listId,showCompleted]);
 const order=JSON.stringify(lanes.map(l=>[l.id,l.rows.map(r=>r.id)]));
 useBoardMotion(boardRef,{scope:group+'|'+(listId??'all')+'|'+laneKey,order,enabled:!readOnly&&laneKey==='all'});
 function changePrefs(value:typeof prefs,presets=state.presets){
  const next={prefs:normalizeBoardPreferences(value),presets};
  try{writeBoardState(preferences,next);setState(next);setPrefsError(false);return true}catch{setPrefsError(true);return false}
 }
 function snapshot(row:TaskRow){const list=owner(row);return list?boardGesture(row,list,scope,version):null}
 function move(expected:BoardGesture|null,target:string){
  if(!expected||busy||readOnly||target!=='done'&&!lanes.some(l=>l.id===target))return;
  void run(async()=>{
   const row=rows.find(r=>r.id===expected.row.id),list=row&&owner(row);
   if(!row||!list)throw Error('看板已变化，请重新移动');
   const command=boardCommand(expected,row,list,scope,version,target,allLists);
   if(command)await app.executeFromView(command,version);
  });
 }
 function drop(e:DragEvent<HTMLElement>,target:string){
  e.preventDefault();setDragOver(null);
  const expected=gesture.current;gesture.current=null;
  if(!expected||e.dataTransfer.getData('text/todo')!==expected.row.id)return;
  move(expected,target);
 }
 const active=rows.filter(r=>r.status==='pending'),done=rows.filter(r=>r.status==='completed');
 return <>
  <div className="board-status-toolbar">
   <Select aria-label="看板分组" value={group} disabled={busy} onValueChange={g=>changePrefs({...prefs,group:g})}>{supportedGroups.map(([key,name])=><Option key={key} value={key}>{name}</Option>)}</Select>
   <button className="secondary compact" type="button" aria-pressed={showCompleted} onClick={()=>setShowCompleted(v=>!v)}>{showCompleted?'隐藏已完成':'显示已完成'}</button>
   <button className="secondary compact" type="button" aria-expanded={config} onClick={()=>setConfig(v=>!v)}>卡片字段</button>
   <BoardPresetControls prefs={prefs} presets={state.presets} compact={compact} onChange={changePrefs} description="保存分组、卡片字段和 WIP 设置；清单筛选独立于预设。应用预设不会修改任务。"/>
   {group==='status'&&<div className="board-wip-setting"><span>WIP 上限</span><WipField label="进行中列 WIP 上限" value={prefs.wipLimit} min={0} max={100} onCommit={wipLimit=>changePrefs({...prefs,wipLimit})}/><small className="muted">{partial?'当前批次不计算完整 WIP':'0 关闭 · 仅提示'}</small></div>}
   {prefsError&&<small role="alert">配置保存失败</small>}
   {(prefs.group==='field'||prefs.sort!=='manual'||prefs.fields.includes('period')||prefs.customColumns.length>0)&&<small className="muted">部分预设选项尚不可用，保留原配置。</small>}
   {config&&<div className="board-field-options" role="group" aria-label="看板卡片字段">{fields.map(([key,name])=><label className="custom-field-choice" key={key}><Checkbox checked={prefs.fields.includes(key)} onChange={e=>changePrefs({...prefs,fields:e.target.checked?[...prefs.fields,key]:prefs.fields.filter(k=>k!==key)})}/>{name}</label>)}</div>}
  </div>
  <p className="muted small">本批未完成 {active.length} · 进行中 {active.filter(r=>r.stage==='doing').length} · 已完成 {done.length}。{listId?'按该清单实际状态配置分组。':'全部清单使用基础状态。'}{readOnly?'标签分组只读，多标签任务可出现在多个列。':'拖拽或选择分组移动；不改变同列排序。'}</p>
  <LaneNav as="nav" className="board-lane-nav workspace-segment" label="看板筛选" options={[{value:'all',label:'全部'},...lanes.map(l=>({value:l.id,label:l.name}))]} value={laneKey} onValueChange={setLane}/>
  <div ref={boardRef} className="board-grid" data-lane={laneKey} data-custom-columns={lanes.length>3||group!=='status'||undefined}>
   {lanes.map(l=>{
    const count=l.rows.length,limit=!partial&&l.stage==='doing'&&prefs.wipLimit>0?prefs.wipLimit:0;
    return <Column key={l.id} laneKey={l.id} title={l.name} color={l.color} visible={laneKey==='all'||laneKey===l.id} dragOver={!readOnly&&!busy&&dragOver===l.id}
     onDragOver={e=>{if(!readOnly&&!busy&&gesture.current){e.preventDefault();setDragOver(l.id)}}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragOver(null)}} onDrop={e=>drop(e,l.id)}
     count={<span className={limit&&count>limit?'board-wip-over':undefined}>{count}{limit?' / '+limit:''}</span>}>
     {limit>0&&count>=limit&&<p role="status" className={count>limit?'board-wip-over board-wip-note':'muted small board-wip-note'}>{count>limit?'超出 WIP 上限 '+(count-limit)+' 项':'已达到 WIP 上限'}</p>}
     {l.rows.map(t=>{
      const list=owner(t),canMove=!!list&&!busy&&!readOnly&&t.status==='pending',canComplete=t.occurrence?.mode!=='completion';
      return <div key={t.id} className="board-task-card" data-board-task={t.id} draggable={canMove} onDragStart={e=>{if(!canMove){e.preventDefault();return}gesture.current=snapshot(t);writeBoardDrag(e,t.id)}} onDragEnd={()=>{gesture.current=null;setDragOver(null)}}>
       <Card id={t.id} title={t.title} priority={t.priority} disabled={busy} onOpen={()=>onOpen(t.id)}>
        {prefs.fields.includes('date')&&<span><CalendarDays size={12}/>{t.start?temporalLabel(t.start):'未安排'}</span>}
        {prefs.fields.includes('list')&&<span><Layers size={12}/>{list?.name??'清单未读取'}</span>}
        {prefs.fields.includes('points')&&t.points!==0&&<span>{t.points>0?'+':''}{t.points} 分</span>}
        {prefs.fields.includes('deadline')&&t.deadline&&<span>截止 {temporalLabel(t.deadline)}</span>}
        {prefs.fields.includes('duration')&&<span>预计 {t.durationMinutes} 分钟</span>}
       </Card>
       {prefs.fields.includes('progress')&&(t.manualProgress!==undefined||t.status==='completed')&&<div className="board-task-progress"><Progress task={t}/></div>}
       {!readOnly&&t.status==='pending'&&<Select disabled={!canMove} aria-label={(group==='status'?'状态 ':'分组 ')+t.title} value={l.id} onValueChange={target=>move(snapshot(t),target)}>{lanes.filter(r=>r.id!=='done').map(r=><Option key={r.id} value={r.id}>{r.name}</Option>)}{canComplete&&<Option value="done">完成</Option>}</Select>}

       {t.status==='pending'&&!canComplete&&<small className="muted">完成后重复任务请在详情完成。</small>}
      </div>;
     })}
     {!count&&<div className="column-empty"><span>{l.id==='done'?'暂无完成记录':'暂无任务'}</span><small>{readOnly?'通过任务详情调整属性':'可拖动或通过选择器移动'}</small></div>}
    </Column>;
   })}
  </div>
 </>;
}
