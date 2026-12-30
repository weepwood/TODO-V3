import {TaskCompletionButton,TaskRowTitle,TaskRowMetadata,TaskSelectionButton,TaskChecklistSummary} from './TaskRowParts.jsx';
import {useStudioProfile} from '../../design-system/useStudioProfile.js';
import {useDialogPresence} from '../../design-system/useDialogPresence.js';
import {periodLabel,periodDays} from '../../core/task-period.ts';
import {CustomStatus} from './CustomStatus.jsx';
import {effectiveStatus,statusOptions,statusSnapshot} from '../../core/task-status.ts';
import {ProgressValue} from './TaskProgress.jsx';
import {tracksProgress,taskProgress} from '../../core/task-progress.ts';
import {DEFAULT_VIEW_FIELDS} from '../../core/view-preferences.js';
import {deadlineStatus} from '../../core/deadline.ts';
import React from 'react';
import {shortcutAction} from "../../core/shortcuts.js";
import {taskPoints,signedPoints} from "../../core/points.ts";
import {useState,useRef} from "react";
import {useTouchGesture} from "../../components/useTouchGesture.js";
import {GripVertical,MoreHorizontal,Pin,Sun,Sunrise,CalendarDays,CalendarPlus,CheckCheck,CalendarX,Flag,CheckCircle2,Pencil,Copy,FolderInput,Tag,Timer,Trash2,FileText,Bookmark,Undo2,Clock,Layers} from "lucide-react";
import {useSortable} from "@dnd-kit/sortable";
import {CSS} from "@dnd-kit/utilities";
import {dayKey,shiftDay} from "../../core/domain.js";
import {Menu,ContextMenu,InlineTitle} from "../../ui.jsx";
import {ListIdentity} from '../../components/ListIcon.jsx';
import {TaskScheduleDialog} from './TaskScheduleDialog.jsx';
// V3 supplies zoned labels; local Date formatting is only the legacy fallback.
function RowSchedule({task,source,today,phone,onEdit,disabled=false}){
 if(task.status==='completed'&&task.completedAt&&Number.isFinite(Date.parse(task.completedAt))){
  const completed=new Date(task.completedAt);
  const label=source?.completedLabel??((dayKey(completed)===today?'今天':dayKey(completed).slice(5))+'完成');
  return <span className="task-date" title={'完成时间：'+(source?.completedExact??completed.toLocaleString())}>
   {phone&&<CheckCheck size={14} aria-hidden="true"/>}{label}
  </span>;
 }
 if(!source?.startLabel&&!task.date)return null;
 const late=task.status==='pending'&&(source?.startLabel?source.startLate:task.date<today);
 const exact=source?.startLabel?(source.startExact??source.startLabel):undefined;
 const cls='task-date '+(late?'late':'');
 const label=source?.startLabel||<>{task.date===today?'今天':task.date.slice(5)} {task.time}</>;
 const content=<>{phone&&<CalendarDays size={14} aria-hidden="true"/>}{label}</>;
 if(onEdit)return <button type="button" className={cls+' task-date-direct'} title={exact?'改期：'+exact:'改期'} aria-label={'改期 '+task.title} aria-haspopup="dialog" disabled={disabled} onClick={onEdit}>{content}</button>;
 return <span className={cls} title={exact}>{content}</span>;
}

export function TaskRow({advancedColumns=[],showTaskPeriods=false,showCustomStatuses=false,onStatusChange,showProgress=true,task,lists,tags,selected,checked,picking=false,studioSelection=false,toggle,select,finish,remove,restore,permanent,reopen,saveTemplate,manual,today,blockedTask,conflict,pinned,togglePin,schedule,navigate,inlineEdit,beginInline,endInline,saveInline,duplicate,move,compactLayout,shortcuts,chooseRow,onHold,updateFields,toggleTag,openFocus,seriesLocked,fields=DEFAULT_VIEW_FIELDS,source=null}){
 const [menuOpen,setMenuOpen]=useState(false),[dateOpen,setDateOpen]=useState(false),[dateSession,setDateSession]=useState(0);const datePresence=useDialogPresence(dateOpen);const openDate=()=>{setDateSession(n=>n+1);setDateOpen(true)};const gesture=useTouchGesture({enabled:compactLayout&&!picking&&!inlineEdit&&!menuOpen&&!source?.busy,kind:"row",onAction:()=>setMenuOpen(true),onHold,onTap:chooseRow});const swipeOffset=gesture.offset;
 const editCaret=useRef(null);
 const busy=!!source?.busy,canSchedule=!source||source.canSchedule,recurring=source?source.recurring:task.repeat!=='none';
 const canEdit=!busy&&!picking&&task.status==='pending'&&!task.deletedAt;
 const list=lists.find(l=>l.id===task.listId),custom=showCustomStatuses&&effectiveStatus(task,list);
 const t=task,{attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id:t.id,disabled:!manual||t.status!=='pending'||!!t.deletedAt});
 const tomorrow=shiftDay(today,1),week=shiftDay(today,7);
 const action=(label,icon,run,extra={})=>({label,icon,run,...extra,disabled:extra.disabled||busy||!run||undefined});
 const items=t.deletedAt?[action('恢复任务',Undo2,restore),action('永久删除',Trash2,permanent,{danger:true})]:t.status==='pending'?[
  {group:'日期',quick:true,items:[action('今天',Sun,()=>schedule(today),{checked:t.date===today,disabled:!canSchedule}),action('明天',Sunrise,()=>schedule(tomorrow),{checked:t.date===tomorrow,disabled:!canSchedule}),action('下一个周期',CalendarPlus,()=>schedule(week),{checked:t.date===week,tooltip:'下一个周期（7天后）',disabled:!canSchedule}),action('选择日期',CalendarDays,source?source.openDate:openDate),action('清除日期',CalendarX,()=>updateFields({date:'',anchor:null}),{checked:!t.date,disabled:!canSchedule||recurring||!t.date,tooltip:source?'仅清除计划时间，独立提醒保留':undefined})]},
  {group:'优先级',quick:true,items:[3,2,1,0].map(priority=>action(['无优先级','低优先级','中优先级','高优先级'][priority],Flag,()=>updateFields({priority}),{priority,checked:t.priority===priority}))},
  {separator:true},action('完成任务',CheckCircle2,finish,{disabled:blockedTask||source?.completionDisabled}),action(pinned?'取消置顶':'置顶任务',Pin,togglePin),
  {label:'延期',icon:Clock,items:[action('延期一天',Clock,()=>schedule(shiftDay(t.date&&t.date>today?t.date:today,1)),{disabled:!canSchedule}),action('延期一周',CalendarDays,()=>schedule(shiftDay(t.date&&t.date>today?t.date:today,7)),{disabled:!canSchedule})]},
  {label:'状态',icon:Layers,items:showCustomStatuses?statusOptions(list).map(r=>action(r.name,Clock,()=>onStatusChange(r.id,statusSnapshot(t,list)),{checked:custom?.id===r.id})):[action('待处理',Clock,()=>updateFields({stage:'todo',customStage:undefined}),{checked:t.stage==='todo'}),action('进行中',Clock,()=>updateFields({stage:'doing',customStage:undefined}),{checked:t.stage==='doing'})]},
  action('移动到清单',FolderInput,move),
  ...(compactLayout?[action('标签与备注',Tag,select)]:[{label:'标签',icon:Tag,disabled:!tags.length||source&&!toggleTag,items:(source?.actionTags??tags).map(tag=>action(tag.name,Tag,()=>toggleTag(tag.id),{checked:t.tags.includes(tag.id)}))}]),
  ...(openFocus?[action('专注设置',Timer,openFocus)]:[]),
  {separator:true},action('打开任务详情',FileText,select),action('编辑标题',Pencil,()=>{editCaret.current=null;beginInline()}),action('复制任务',Copy,duplicate),action('保存为模板',Bookmark,saveTemplate),
  {separator:true},action('移入回收站',Trash2,remove,{danger:true})
 ]:[action('恢复为普通待办',Undo2,reopen,{disabled:source?.completionDisabled}),action('移入回收站',Trash2,remove,{danger:true})];

 const phone=useStudioProfile(Boolean(source&&compactLayout));
 const desktop=!!source&&!compactLayout;
 const checklist=<TaskChecklistSummary phone={phone} summary={source?source.checklist:undefined} items={source?undefined:t.checklist}/>;
 const selectionControl=(picking||compactLayout&&!studioSelection)&&<TaskSelectionButton phone={phone||picking} title={t.title} checked={checked} disabled={busy||source?.selectionDisabled} toggle={toggle}/>;
 const dragHint=source?'拖动排序 · 空格提起或放下，方向键移动，Esc 取消':undefined;
 const dragControl=manual&&t.status==='pending'&&!t.deletedAt&&<button ref={setActivatorNodeRef} type="button" className="drag-handle" title={dragHint} aria-keyshortcuts={source?'Space Enter':undefined} aria-label={'拖动 '+t.title} {...attributes} {...listeners}><GripVertical size={phone?18:15} aria-hidden="true"/></button>;

 return <><ContextMenu items={items} disabled={compactLayout||busy||picking} className="task-action-menu"><div ref={setNodeRef} style={{transform:CSS.Transform.toString(transform),transition,opacity:isDragging?.55:undefined}} data-gesture={gesture.phase} data-swipe-active={swipeOffset<0||undefined} data-row-id={t.id} data-picking={picking||undefined} data-dragging={isDragging||undefined} onClick={e=>{if(!busy&&!compactLayout&&!e.target.closest('button,input,textarea,a,[role=button]'))chooseRow(e)}} className={'task-row '+(selected?'selected ':'')+(t.status!=='pending'?'historical ':'')+(checked?'checked':'')}>
  {compactLayout&&swipeOffset<0&&<span className="task-swipe-hint" aria-hidden="true"><MoreHorizontal size={18} aria-hidden="true"/> 操作</span>}
  {!compactLayout&&dragControl}
  {picking?selectionControl:<TaskCompletionButton priority={t.priority} status={t.status} disabled={busy||!!t.deletedAt||t.status==='skipped'||!!source?.completionDisabled||(t.status==='pending'&&blockedTask)} title={t.status==='completed'?'取消完成':blockedTask?(studioSelection?'前置任务未完成 · 长按选择':'前置任务未完成'):studioSelection&&onHold?'点按完成 · 长按选择':undefined} taskTitle={t.title} onLongPress={studioSelection&&!busy&&!source?.selectionDisabled?onHold:undefined} onClick={t.status==='completed'?reopen:finish}/>}
  {inlineEdit?<InlineTitle caret={editCaret.current} value={t.title} onCommit={saveInline} onClose={endInline}/>:<button className="task-body" aria-disabled={busy||undefined} aria-keyshortcuts={studioSelection&&!compactLayout?"Control+Space Meta+Space":undefined} onDoubleClick={e=>{if(compactLayout||e.shiftKey||e.ctrlKey||e.metaKey)return;if(canEdit){e.preventDefault();editCaret.current=null;beginInline()}}} data-task-id={t.id} style={{"--swipe-offset":swipeOffset+"px"}} {...gesture.handlers} aria-pressed={picking?checked:selected||checked} onClick={e=>{if(busy)return;if(!compactLayout&&e.detail>0&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&canEdit&&e.target.closest('.task-title-text')){e.stopPropagation();const text=e.target.closest('.task-title-text'),range=document.caretRangeFromPoint?.(e.clientX,e.clientY);editCaret.current=range&&text.contains(range.startContainer)?range.startOffset:t.title.length;beginInline();return}if((e.detail===0&&e.nativeEvent.pointerType!=='touch')||!gesture.suppressClick())chooseRow(e)}} onKeyDown={e=>{if(busy)return;if(!compactLayout&&(e.ctrlKey||e.metaKey)&&e.key===' '){e.preventDefault();chooseRow(e);return}const action=shortcutAction(e,shortcuts,'task');if(!action){if(!compactLayout&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.nativeEvent.isComposing&&['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();e.stopPropagation();navigate(e.key,true)}return;}const directions={previous:'ArrowUp',next:'ArrowDown',first:'Home',last:'End'};if(directions[action]){e.preventDefault();e.stopPropagation();navigate(directions[action]);return}if(picking||t.deletedAt||t.status!=='pending'||e.repeat)return;e.preventDefault();e.stopPropagation();if(action==='rename'){editCaret.current=null;beginInline();}else if(action==='today'&&canSchedule)schedule(today);else if(action==='tomorrow'&&canSchedule)schedule(shiftDay(today,1))}}><span>{pinned&&t.status==='pending'&&!t.deletedAt&&<Pin size={12} className="task-pin" aria-label="已置顶"/>}<TaskRowTitle title={t.title} editable={canEdit}/></span>
   {!desktop&&checklist}
  </button>}
  <TaskRowMetadata phone={phone} desktop={desktop} checklist={checklist}
   late={fields.includes('date')&&t.status==='pending'&&source?.startLate}
   schedule={fields.includes('date')&&<RowSchedule task={t} source={source} today={today} phone={phone} onEdit={studioSelection&&!picking&&t.status==='pending'?source?.openDate:undefined} disabled={busy}/>}
   recurring={recurring}
   deadline={<>{fields.includes('deadline')&&(source?source.deadlineLabel:t.deadline)&&t.status==='pending'&&!t.deletedAt&&<span className={(source?source.deadlineOverdue:deadlineStatus(t)==='overdue')?'task-warning':'muted small'} title={'截止：'+(source?(source.deadlineExact??source.deadlineLabel):t.deadline.replace('T',' '))}>截止 {source?source.deadlineLabel:t.deadline.slice(5,10)}</span>}</>}
   alerts={<>{source?.executionHoldLabel&&<span className="muted small" title={source.executionHoldLabel}>{source.executionHoldLabel}</span>}{blockedTask&&<span className="task-warning" title="存在前置任务">等待</span>}{conflict&&<span className="task-warning" title="时间冲突">冲突</span>}</>}
   context={<>{advancedColumns.map(c=><span className="advanced-column-value" key={c.id} title={c.name+'：'+c.value}>{c.name}：{c.value}</span>)}{showTaskPeriods&&t.taskPeriod&&<span className="task-period-chip" title={periodLabel(t.taskPeriod)}>{t.taskPeriod.start.slice(5)}–{t.taskPeriod.end.slice(5)} · {periodDays(t.taskPeriod)} 天</span>}{custom?.color&&<CustomStatus row={custom}/>}
    {showProgress&&fields.includes('progress')&&(source?(t.manualProgress!==undefined||source.checklist?.total>0):tracksProgress(t)&&taskProgress(t)!==null)&&<ProgressValue task={t} compact summary={source?source.checklist:undefined}/>}</>}
   labels={<>{fields.includes('points')&&taskPoints(t)!==0&&<span className={"task-points "+(taskPoints(t)>0?"points-positive":"points-negative")} title="任务积分" aria-label={"任务积分 "+signedPoints(taskPoints(t))}>{signedPoints(taskPoints(t))} 分</span>}{fields.includes('tags')&&<div className="row-tags">{t.tags.map(tid=>tags.find(tag=>tag.id===tid)).filter(Boolean).slice(0,2).map(tag=><span className="tag-chip" key={tag.id}>#{tag.name}</span>)}</div>}</>}
   origin={fields.includes('list')&&<ListIdentity list={list} dot={desktop}/>}
   duration={fields.includes('duration')&&<small className="muted">{t.duration} 分钟</small>}
  />
  <Menu items={items} className="task-action-menu" open={menuOpen} onOpenChange={setMenuOpen} trigger={<button className="icon-button task-more" aria-label={'任务操作 '+t.title} disabled={busy||picking}><MoreHorizontal size={18} aria-hidden="true"/></button>}/>
  {compactLayout&&!picking&&selectionControl}{compactLayout&&dragControl}
 </div></ContextMenu>{datePresence.present&&<TaskScheduleDialog key={dateSession} open={dateOpen} onExited={datePresence.onExited} task={t} seriesLocked={seriesLocked} onSave={updateFields} onClose={()=>setDateOpen(false)}/>}</>
}
