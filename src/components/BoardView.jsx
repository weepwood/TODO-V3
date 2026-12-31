import React,{useEffect,useRef,useState} from 'react';
import {CalendarDays,Layers} from 'lucide-react';
import {BoardCardContent,BoardColumn,BoardLanePage,BOARD_PAGE_SIZE} from './BoardParts.jsx';
import {scopedBoardPreferences} from '../core/list-view-mode.js';
import {TaskCompletionButton} from '../features/tasks/TaskRowParts.jsx';
import {ListIdentity} from './ListIcon.jsx';
import {MatrixRules} from './MatrixRules.jsx';
import {MATRIX_PREFS_KEY,readMatrix,effectiveMatrix,matrixEditable,matrixGroups} from '../core/matrix-preferences.js';
import {RISK_SORTS,sortRiskTasks} from '../core/task-risk.js';
import {BoardPresetControls,BoardCustomColumns} from './BoardPresetControls.jsx';
import {BOARD_GROUPS,BOARD_FIELDS,normalizeBoardPreferences,readBoardState,writeBoardState,boardColumnValues,boardGroups,boardGroupPatch,groupableFields,fieldGroupContext,readOnlyBoardGroups,boardWip} from '../core/board-preferences.js';
import {periodLabel} from '../core/task-period.ts';
import {effectiveStatus,statusOptions,statusSnapshot} from '../core/task-status.ts';
import {CustomStatus} from '../features/tasks/CustomStatus.jsx';
import {ProgressValue} from '../features/tasks/TaskProgress.jsx';
import {tracksProgress,taskProgress} from '../core/task-progress.ts';
import {WorkspaceMetrics} from '../features/workspaces/WorkspaceMetrics.jsx';
import {Segmented,CheckInput} from '../design-system/Controls.jsx';
import {useBoardMotion} from './useBoardMotion.js';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
import {taskPoints,signedPoints} from '../core/points.ts';
import {shiftDay} from '../core/domain.js';
import {NumberField} from '../ui.jsx';
const pending=d=>d.tasks.filter(t=>!t.deletedAt&&t.status==='pending');

export function renderViewTaskCard(t,select,list,fields,disabled=false,check=null){
 if(list)return <BoardCardContent id={t.id} title={t.title} priority={t.priority} disabled={disabled} check={check} onOpen={()=>select(t.id)}>
  {(!fields||fields.includes('date'))&&<span title={t.dateExact}><CalendarDays size={12}/>{t.dateLabel??(t.date||'未安排')}{!t.dateLabel&&t.time?' '+t.time:''}</span>}
  {(!fields||fields.includes('list'))&&(check?<ListIdentity list={list} dot/>:<span><Layers size={12}/>{list.name}</span>)}
  {(!fields||fields.includes('points'))&&taskPoints(t)!==0&&<span>{signedPoints(taskPoints(t))} 分</span>}
  {check&&t.late&&(!fields||fields.includes('date'))&&<span className="task-warning">逾期</span>}
  {fields?.includes('deadline')&&t.deadline&&(!check||t.status==='pending')&&<span className={t.deadlineLate?'task-warning':undefined} title={t.deadlineExact}>截止 {t.deadlineLabel??t.deadline.replace('T',' ')}</span>}
  {fields?.includes('duration')&&<span>预计 {t.duration} 分钟</span>}
  {fields?.includes('period')&&t.taskPeriod&&<span>{periodLabel(t.taskPeriod)}</span>}
 </BoardCardContent>;
 return <button className="view-task" key={t.id} onClick={()=>select(t.id)}><span className={'priority-dot p'+t.priority}/><span>{t.title}<small>{t.date||'未安排'} {t.time}{taskPoints(t)!==0?' · '+signedPoints(taskPoints(t))+' 分':''}</small></span></button>
}
export function BoardView({scopeListId=/** @type {string|null} */(null),scopeRows=/** @type {any[]|null} */(null),scopeShowCompleted=true,onScopeShowCompleted,blocked=false,compactLayout,preferencesStorage,showCustomFields=false,showTaskPeriods=false,showCustomStatuses=false,changeStatus=undefined,showProgress=true,data,select,patch=undefined,complete=undefined,mode,today,quiet=false,source=/** @type {any} */(null)}){
 const [boardState,setBoardState]=useState(()=>readBoardState(preferencesStorage)),[configOpen,setConfigOpen]=useState(false),[prefsError,setPrefsError]=useState(false),[matrix,setMatrix]=useState(()=>readMatrix(preferencesStorage)),[matrixError,setMatrixError]=useState(false);
 const matrixRule=effectiveMatrix(matrix,data),matrixReadOnly=mode==='matrix'&&!matrixEditable(matrix);
 function changeMatrix(next){try{preferencesStorage.setItem(MATRIX_PREFS_KEY,JSON.stringify(next));setMatrix(next);setMatrixError(false);return true}catch{setMatrixError(true);return false}}
 const {presets}=boardState,prefs=scopeListId?scopedBoardPreferences(boardState.prefs,scopeListId):boardState.prefs,boardList=prefs.statusList;
 const groupingData=scopeListId?{...data,tasks:scopeRows||[]}:data;
 const grouping=mode==='board'&&(prefs.group!=='field'||showCustomFields)?prefs.group:'status';
 const readOnly=matrixReadOnly||mode==='board'&&['tag','field'].includes(grouping),fieldContext=fieldGroupContext(data,prefs);
 const alternate=mode==='board'?(readOnly?readOnlyBoardGroups(groupingData,grouping,fieldContext.list,fieldContext.field):boardGroups(groupingData,grouping)):null;
 const fieldReady=grouping!=='field'||!!(fieldContext.list&&fieldContext.field);
 const unavailable=mode==='board'&&((prefs.group==='field'&&!showCustomFields)||(!scopeListId&&prefs.group==='status'&&prefs.statusList&&(!showCustomStatuses||!data.lists.some(l=>l.id===prefs.statusList)))||(!showCustomFields&&prefs.customColumns.length>0)||(!showTaskPeriods&&prefs.fields.includes('period'))||(!showProgress&&(prefs.fields.includes('progress')||prefs.sort!=='manual')));
 const fields=mode==='board'?prefs.fields.filter(k=>k!=='period'||showTaskPeriods)
  :source?['date','list','points','deadline','duration','progress']:undefined;
 const riskSupported=!source||source.riskSupported;
 function changePrefs(value,nextPresets=presets){const next={prefs:source?normalizeBoardPreferences({...value,...(scopeListId?{statusList:boardState.prefs.statusList}:{} )}):scopedBoardPreferences(value,scopeListId),presets:nextPresets};try{writeBoardState(preferencesStorage,next);setBoardState(next);setPrefsError(false);return true}catch{setPrefsError(true);return false}}
 const scopedList=grouping==='field'?fieldContext.list:mode==='board'&&grouping==='status'&&showCustomStatuses?data.lists.find(l=>l.id===boardList):null;
 const customColumns=grouping==='status'&&!!scopedList?.statusConfig;
 const customOptions=customColumns?statusOptions(scopedList):[];
 const supplied=source?.lanes(grouping,scopeListId??scopedList?.id??null,scopeShowCompleted);
 const suppliedById=new Map((supplied||[]).map(l=>[l.id,l]));
 const groups=supplied?supplied.map(l=>[l.id,l.name,()=>false,l.color]):alternate|| (customColumns?[...customOptions.map(r=>[r.id,r.name,t=>effectiveStatus(t,scopedList)?.id===r.id,r.color]),['done','已完成',()=>false]]:mode==='matrix'?matrixGroups(matrixRule,today):[['todo','待处理',t=>t.stage!=='doing'],['doing','进行中',t=>t.stage==='doing'],['done','已完成',()=>false]]);
 const [lane,setLane]=useState('all'),[dragOver,setDragOver]=useState(null),boardRef=useRef(null),dragIntent=useRef(null);
 useEffect(()=>{setLane('all');setDragOver(null);dragIntent.current=null},[mode,boardList,grouping,prefs.fieldList,prefs.fieldId,showCustomStatuses,scopedList?.statusConfig,matrix,scopeShowCompleted,scopeListId]);
 const active=fieldReady?pending(groupingData).filter(t=>!scopedList||t.listId===scopedList.id):[];const completedRows=groupingData.tasks.filter(t=>!t.deletedAt&&t.status==='completed'&&(!scopedList||t.listId===scopedList.id));const doneCount=completedRows.length;
 const laneTasks=(key,filter)=>supplied?suppliedById.get(key)?.rows||[]:key==='done'?(scopeListId?[...completedRows].sort((a,b)=>(b.completedAt||'').localeCompare(a.completedAt||'')).slice(0,30):completedRows.slice(-30).reverse()):mode==='board'&&showProgress?sortRiskTasks(active.filter(filter),prefs.sort,prefs.sort==='remainingEffort'?'desc':'asc'):active.filter(filter);
 const empty=source?.empty&&!active.length&&!doneCount&&source.empty(scopeListId??scopedList?.id??null);
 const order=data.tasks.length<=200?JSON.stringify(groups.map(([key,,filter])=>[key,laneTasks(key,filter).map(t=>t.id)])):'large';
 useBoardMotion(boardRef,{scope:mode+'|'+grouping+'|'+(scopeListId||scopedList?.id||'all')+'|'+lane+(mode==='matrix'?'|'+today:''),order,enabled:!readOnly&&lane==='all'&&data.tasks.length<=200});

 function moveTask(taskId,key,expected){if(readOnly||blocked||!groups.some(([id])=>id===key)&&!(source&&key==='done'))return;const t=active.find(x=>x.id===taskId);if(!t)return;if(source){if(key==='done'&&!source.canComplete(t.id))return;if(source.canMove&&!source.canMove(taskId))return;source.move(taskId,key,grouping,scopeListId??scopedList?.id??null,scopeShowCompleted,expected,matrixRule);return}if(mode==='board'){if(alternate){const fields=boardGroupPatch(t,grouping,key,data.lists);if(fields)patch(t.id,fields);return}if(key==='done')complete(t.id);else if(customColumns)changeStatus(t.id,key,statusSnapshot(t,scopedList));else patch(t.id,{stage:key,...(t.stage!==key?{customStage:undefined}:{})});return}const urgent=key==='urgent'||key==='urgent-low',important=key==='urgent'||key==='important';patch(t.id,{priority:important?Math.max(2,t.priority):Math.min(1,t.priority),date:urgent?today:t.date&&t.date<=today?shiftDay(today,1):t.date})}
 function drop(e,key){e.preventDefault();setDragOver(null);const id=e.dataTransfer.getData('text/todo'),expected=dragIntent.current;dragIntent.current=null;if(source&&(!expected||expected.id!==id))return;moveTask(id,key,expected?.value)}
 const renderCard=(t,key)=>{
  const check=source&&<TaskCompletionButton {...source.check(t.id,readOnly)}/>;
  return <div key={t.id} className="board-task-card" data-board-task={t.id}
   draggable={!readOnly&&!blocked&&t.status==='pending'&&(!source?.canMove||source.canMove(t.id))}
   onDragStart={e=>{if(readOnly||blocked||source?.canMove&&!source.canMove(t.id))e.preventDefault();else {if(source){const value=source.capture(t.id,grouping,scopeListId??scopedList?.id??null,scopeShowCompleted,matrixRule);if(!value){e.preventDefault();return}dragIntent.current={id:t.id,value}}e.dataTransfer.setData('text/todo',t.id)}}}
   onDragEnd={()=>{setDragOver(null);dragIntent.current=null}}>
   {renderViewTaskCard(t,select,data.lists.find(l=>l.id===t.listId)||{name:'收集箱'},fields,blocked&&!!source,check)}
   {mode==='board'&&showCustomFields&&boardColumnValues(t,data.lists,prefs.customColumns).map(c=><div className="board-custom-value" key={c.id} title={c.name+'：'+c.value}><span>{c.name}</span><strong>{c.value}</strong></div>)}
   {showProgress&&(!fields||fields.includes('progress'))&&(source?source.hasProgress(t.id):tracksProgress(t))&&taskProgress(t)!==null&&<div className="board-task-progress"><ProgressValue task={t}/></div>}
   {alternate&&!readOnly&&t.status==='pending'&&<SmartSelect disabled={blocked} aria-label={'分组 '+t.title} value={key} onValueChange={value=>moveTask(t.id,value)}>{groups.filter(([id])=>!source||id!=='done'||source.canComplete(t.id)).map(([id,title])=><SelectOption key={id} value={id}>{title}</SelectOption>)}</SmartSelect>}
   {mode==='board'&&!alternate&&t.status==='pending'&&<SmartSelect disabled={blocked} aria-label={'状态 '+t.title} triggerContent={source&&grouping==='status'?'移动状态':undefined} value={customColumns?effectiveStatus(t,scopedList)?.id:t.stage==='doing'?'doing':'todo'} onValueChange={value=>moveTask(t.id,value)}>{(customColumns?customOptions:[{id:'todo',stage:'todo'},{id:'doing',stage:'doing'}]).map(r=><SelectOption key={r.id} value={r.id}><CustomStatus row={r}/></SelectOption>)}{(!source||source.canComplete(t.id))&&<SelectOption value="done">完成</SelectOption>}</SmartSelect>}
   {mode==='board'&&source&&t.status==='pending'&&!source.canComplete(t.id)&&<small className="muted">请在详情中完成并安排下次重复。</small>}
   {mode==='matrix'&&source?.canMove&&!source.canMove(t.id)&&<small className="muted">请在任务详情中调整计划。</small>}
   {mode==='matrix'&&!readOnly&&t.status==='pending'&&<SmartSelect disabled={blocked||!!source?.canMove&&!source.canMove(t.id)} aria-label={'象限 '+t.title} value={key} onValueChange={value=>moveTask(t.id,value)}>{groups.map(([id,title])=><SelectOption key={id} value={id}>{title}</SelectOption>)}</SmartSelect>}
  </div>;
 };
 return <>
  {mode==='matrix'&&<MatrixRules data={data} value={matrix} referenceDay={source?shiftDay(today,matrixRule.days):undefined} onChange={changeMatrix} compact={compactLayout} error={matrixError}/>}
  {mode==='board'&&<div className="board-status-toolbar">
   <SmartSelect aria-label="看板分组" value={grouping} onValueChange={group=>changePrefs({...prefs,group})}>{BOARD_GROUPS.filter(([k])=>(k!=='field'||showCustomFields)&&(!scopeListId||k!=='list')).map(([k,n])=><SelectOption key={k} value={k}>{n}</SelectOption>)}</SmartSelect>{(source||scopeListId&&grouping==='status')&&<button type="button" className="secondary compact" aria-pressed={scopeShowCompleted} onClick={()=>onScopeShowCompleted?.(!scopeShowCompleted)}>{scopeShowCompleted?'隐藏已完成':'显示已完成'}</button>}<button type="button" className="secondary compact" aria-expanded={configOpen} onClick={()=>setConfigOpen(v=>!v)}>{quiet?'看板设置':'卡片字段'}</button>{showProgress&&riskSupported&&<SmartSelect aria-label="看板排序" value={prefs.sort} onValueChange={sort=>changePrefs({...prefs,sort})}><SelectOption value="manual">默认顺序</SelectOption>{RISK_SORTS.map(([k,n])=><SelectOption key={k} value={k}>{n}</SelectOption>)}</SmartSelect>}
   {showProgress&&riskSupported&&prefs.sort!=='manual'&&<small className="muted" role="status">{prefs.sort==='deadlineRisk'?'按预计最晚开工时间排序，未设截止期限排末尾':'按预计剩余工时从多到少排序'}</small>}
   {(!quiet||configOpen)&&<><BoardPresetControls prefs={prefs} presets={presets} compact={compactLayout} onChange={changePrefs}/>{grouping==='status'&&<div className="board-wip-setting">
    <span>{source?'进行中上限':'WIP 上限'}</span>
    <NumberField label="进行中列 WIP 上限" value={prefs.wipLimit} min={0} max={100} onCommit={wipLimit=>changePrefs({...prefs,wipLimit})}/>
    <small className="muted">{source?.partial?'显示部分任务时不提示上限':'仅作提醒，填 0 关闭'}</small>
   </div>}</>}
   {prefsError&&<small role="alert">配置保存失败</small>}
   {(unavailable||source&&!riskSupported&&prefs.sort!=='manual')&&<small className="muted">{source?'部分设置暂不可用，已为你保留':'部分已保存设置当前不可用，仍保留原配置'}</small>}
   {configOpen&&<div className="board-field-options" role="group" aria-label="看板卡片字段">{BOARD_FIELDS.filter(([k])=>(k!=='period'||showTaskPeriods)&&(k!=='progress'||showProgress)).map(([k,n])=><label key={k} className="custom-field-choice"><CheckInput checked={prefs.fields.includes(k)} onChange={e=>changePrefs({...prefs,fields:e.target.checked?[...prefs.fields,k]:prefs.fields.filter(x=>x!==k)})}/>{n}</label>)}{showCustomFields&&<BoardCustomColumns lists={data.lists} columns={prefs.customColumns} onChange={customColumns=>changePrefs({...prefs,customColumns})}/>}</div>}</div>}
  {grouping==='field'&&<div className="board-status-toolbar">{!scopeListId&&<SmartSelect aria-label="属性分组清单" value={fieldContext.list?.id||''} onValueChange={fieldList=>changePrefs({...prefs,fieldList,fieldId:''})}><SelectOption value="">选择清单</SelectOption>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect>}<SmartSelect aria-label="看板分组属性" value={fieldContext.field?.id||''} onValueChange={fieldId=>changePrefs({...prefs,fieldId})}><SelectOption value="">选择属性</SelectOption>{groupableFields(fieldContext.list).map(f=><SelectOption key={f.id} value={f.id}>{f.name}</SelectOption>)}</SmartSelect>{!fieldReady&&<small className="muted">请选择清单及单选、多选或复选框属性</small>}</div>}
  {readOnly&&<p className="muted small board-readonly-note">{matrixReadOnly?'使用自定义规则时，请打开任务详情进行编辑。':'同一任务可出现在多列，合计只算一次。请打开详情进行编辑。'}</p>}
  {mode==='board'&&grouping==='status'&&showCustomStatuses&&!scopeListId&&(!quiet||configOpen||!!scopedList)&&<div className="board-status-toolbar">
   <SmartSelect aria-label="看板清单" value={scopedList?.id||''} onValueChange={statusList=>changePrefs({...prefs,statusList})}><SelectOption value="">全部清单 · 基础状态</SelectOption>{data.lists.map(l=><SelectOption key={l.id} value={l.id}>{l.name}</SelectOption>)}</SmartSelect><small className="muted">选择清单查看该清单的自定义状态列</small></div>}
  <WorkspaceMetrics variant="summary" label={mode==='matrix'?'四象限任务概览':'看板任务概览'} items={[{label:'未完成任务',value:active.length},...(mode==='board'?[{label:'进行中',value:active.filter(t=>t.stage==='doing').length},...(scopeListId&&!scopeShowCompleted?[]:[{label:source||scopeListId?'已完成任务':'累计完成',value:doneCount}])]:[]) ]}>
   <small>{source?(source.partial?'仅统计本页任务':'本机任务'):mode==='matrix'?'按重要性和紧迫性组织任务':alternate?'按分组展示待办任务':scopeListId&&!scopeShowCompleted?'已完成任务已隐藏':'已完成列展示最近30项'}</small>
  </WorkspaceMetrics>
  {empty}
  <Segmented as="nav" className="board-lane-nav workspace-segment" label={mode==='matrix'?'四象限筛选':'看板筛选'} options={ [['all','全部'],...groups.map(([key,title])=>[key,title])].map(([value,label])=>({value,label})) } value={groups.some(([k])=>k===lane)?lane:'all'} onValueChange={setLane}/>
  <div ref={boardRef} className={'board-grid '+(mode==='matrix'?'matrix':'')} data-lane={groups.some(([k])=>k===lane)?lane:'all'} data-custom-columns={!!(customColumns||alternate)||undefined}>
   {groups.map(([key,title,filter,color])=>{
    const list=laneTasks(key,filter);
    const stage=source?suppliedById.get(key)?.stage:customColumns?customOptions.find(r=>r.id===key)?.stage:key;
    const wip=mode==='board'&&grouping==='status'&&!source?.partial?boardWip(prefs.wipLimit,stage,list.length):null;
    return <BoardColumn key={key} laneKey={key} title={title} color={color} visible={lane==='all'||!groups.some(([k])=>k===lane)||lane===key}
     dragOver={!readOnly&&dragOver===key} onDragOver={e=>{if(readOnly||blocked||source&&!dragIntent.current)return;e.preventDefault();setDragOver(key)}}
     onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragOver(null)}} onDrop={e=>drop(e,key)}
     count={<span className={wip?.over?'board-wip-over':undefined}>{list.length}{wip?' / '+wip.limit:''}</span>}>
     {wip&&(wip.over||wip.full)&&<p className={wip.over?'board-wip-over board-wip-note':'muted small board-wip-note'} role="status">{wip.over?(source?'超出上限 ':'超出 WIP 上限 ')+(wip.count-wip.limit)+' 项':source?'已达到上限':'已达到 WIP 上限'}</p>}
     {list.length>BOARD_PAGE_SIZE?<BoardLanePage list={list} title={title} render={t=>renderCard(t,key)}/>:list.map(t=>renderCard(t,key))}
     {!empty&&!list.length&&<div className="column-empty"><span>{key==='done'?(scopeListId&&!scopeShowCompleted?'已完成任务已隐藏':'暂无完成记录'):'暂无任务'}</span><small>{key==='done'?(scopeListId&&!scopeShowCompleted?'开启显示已完成后查看':'完成任务后显示在这里') :readOnly?'通过任务详情调整属性':'拖动任务或选择卡片上的分组'}</small></div>}
    </BoardColumn>;
   })}
  </div>
 </>;
}
