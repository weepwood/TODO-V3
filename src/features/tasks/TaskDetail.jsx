import {ChecklistRow} from '../../components/ChecklistRow.jsx';
import {AnimatedDetails} from '../../components/AnimatedDetails.jsx';
import {suggestedDetailDensity,advancedPlanSummary} from '../../core/detail-density.js';
import {TaskCustomFields} from './TaskCustomFields.jsx';
import {TaskPeriod} from './TaskPeriod.jsx';
import {periodLabel} from '../../core/task-period.ts';
import {CustomStatus} from './CustomStatus.jsx';
import {effectiveStatus,statusOptions,statusSnapshot} from '../../core/task-status.ts';
import {ProgressValue,TaskProgressEditor} from './TaskProgress.jsx';
import {relativeReminderAt} from '../../core/relative-reminders.ts';
import {ObsidianAssociation,ShareTask} from '../../components/KnowledgeTools.jsx';
import {CSS} from '@dnd-kit/utilities';
import {GripVertical} from 'lucide-react';
import {reorderChecklist} from '../../core/professional-workflow.ts';
import {PlanSegments} from './PlanSegments.jsx';
import {blockMinutes} from '../../core/plan-block.ts';
import {DeadlineProperty} from './DeadlineProperty.jsx';
import {DndContext,closestCenter,PointerSensor,useSensor,useSensors} from '@dnd-kit/core';
import {SortableContext,verticalListSortingStrategy,useSortable,arrayMove} from '@dnd-kit/sortable';
import {useDetailDensity} from '../../components/useDetailDensity.js';
import {taskFocusSummary} from '../../core/task-defaults.ts';
import React from 'react';
import {CheckInput} from "../../design-system/Controls.jsx";
import {EditableProperty,PropertyGrid,PropertyPopover,EditableText} from '../../components/EditableProperty.jsx';
import {InlineFocus} from './InlineFocus.jsx';
import {ScheduleProperty} from './ScheduleProperty.jsx';
import {ListIcon} from '../../components/ListIcon.jsx';
import {scheduleChanges,scheduleSnapshot,repeatLabel,yearlyRepeat} from '../../core/task-schedule.ts';
import {seriesSafetyKeys} from '../../core/series-control.ts';
import {DetailSection,DetailSectionStack} from "../../components/DetailSection.jsx";
import {DetailNavigation} from "../../components/DetailNavigation.jsx";
import {TimeControl} from "../../components/TimeControl.jsx";
import {TaskTitle} from "../../components/TaskTitle.jsx";
import {SearchSelect} from '../../components/SearchSelect.jsx';
import {SmartSelect,SelectOption} from "../../components/SmartSelect.jsx";
import {MAX_POINTS,taskPoints} from "../../core/points.ts";
import {useState,useRef,useMemo} from "react";
import {CalendarDays,Layers,CheckCircle2,Plus,Trash2,X,Clock,Copy,Pencil,Paperclip,FileText,History,ListChecks,Repeat,ChevronRight,Tag,ListTree,Link2} from "lucide-react";
import {id} from "../../core/domain.js";
import {NumberField} from "../../ui.jsx";
import {DatePicker} from "../../components/DatePicker.jsx";
import {Relations,ChildTasks} from "../../task-fields.jsx";
import {descendants,blockers} from "../../core/advanced.ts";
import {MarkdownNotes,TaskLinks} from "../../detail-tools.jsx";
import {Attachments} from "../../attachments-ui.jsx";
import {activityTimeline,seriesTimeline} from '../../core/activity-timeline.js';
import {InfoTip} from '../../design-system/InfoTip.jsx';
import {activityMatches,ACTIVITY_LIMIT,ACTIVITY_BYTES} from '../../core/task-activity.ts';
import {ActivityTimeline} from '../../components/ActivityTimeline.jsx';
import {priorityNames} from "../../design-system/Controls.jsx";
import {PriorityValue,GroupValue,StatusValue} from "../../design-system/Controls.jsx";
export function TaskPriorityProperty({priority,locked,onChange}){
 const value=i=><PriorityValue value={i}/>;
 return <EditableProperty label="优先级" value={value(priority)} readOnly={locked}><SmartSelect aria-label="优先级" value={priority} onValueChange={v=>onChange(+v)}>{priorityNames.map((n,i)=><SelectOption key={i} value={i}>{value(i)}</SelectOption>)}</SmartSelect></EditableProperty>;
}
export function TaskDateTimeProperties({date,time,locked,retainDate=false,planLocked=false,dateLocked=false,timeLocked=false,dateLabel=null,timeLabel=null,required=false,onDate,onTime,showDate=true,showTime=true}){
 // A pending workspace read must not unmount an open confirmation draft.
 const datePending=retainDate&&locked&&!planLocked&&!dateLocked;
 return <>{showDate&&<EditableProperty label="计划日期" value={dateLabel??(date||'未安排')} readOnly={dateLocked||locked&&!datePending}>{planLocked?<span>{date||'未安排'} · 已锁定</span>:<DatePicker confirm pending={datePending} required={required} value={date} onChange={onDate}/>}</EditableProperty>}
 {showTime&&<EditableProperty label="计划时间" value={timeLabel??(time||'未设置')} readOnly={locked||timeLocked}>{planLocked?<span>{time||'未设置'} · 已锁定</span>:<TimeControl commitOnBlur label="计划时间" value={time} onChange={onTime}/>}</EditableProperty>}</>
}
export function TaskDeadlineProperty({task,locked,patch,label=null}){
 return <EditableProperty label="截止期限" value={label??(task.deadline?.replace('T',' ')||'未设置')} readOnly={locked}><DeadlineProperty task={task} patch={patch} locked={locked}/></EditableProperty>
}
export function TaskDurationProperty({duration,locked,onChange,max=1440}){
 return <EditableProperty label="预计时长" value={duration+' 分钟'} readOnly={locked}><NumberField label="预计分钟" unit="分钟" min={1} max={max} value={duration} onCommit={onChange}/></EditableProperty>
}
export function TaskPointsProperty({points,locked,onChange}){
 return <EditableProperty label="任务积分" value={points+' 分'} readOnly={locked}><NumberField label="任务积分" unit="分" min={-MAX_POINTS} max={MAX_POINTS} value={points} onCommit={onChange}/></EditableProperty>
}
// Shared property presentation: hosts provide options and commands, not storage.
export function TaskListProperty({list,lists,locked=false,disabled=false,onChange,label='清单',controlLabel='清单',className=''}){
 const value=l=><span className="property-list-value"><ListIcon list={l} size={15}/><span>{l?.name||'未归属'}</span></span>;
 return <EditableProperty label={label} value={value(list)} readOnly={locked} className={className}><SearchSelect aria-label={controlLabel} value={list?.id||''} disabled={disabled} onValueChange={onChange}>{lists.map(l=><SelectOption key={l.id} value={l.id} searchText={l.name}>{value(l)}</SelectOption>)}</SearchSelect></EditableProperty>;
}
export function TaskGroupProperty({group,groups,locked=false,disabled=false,onChange,onCreate,onRename,controlLabel='分组'}){
 const value=g=><GroupValue group={g}/>;
 return <EditableProperty label="分组" value={value(group)} readOnly={locked}><div className="property-inline-actions"><SearchSelect aria-label={controlLabel} value={group?.id||''} disabled={disabled} onValueChange={onChange}><SelectOption value="" searchText="未分组">{value(null)}</SelectOption>{groups.map(g=><SelectOption key={g.id} value={g.id} searchText={g.name}>{value(g)}</SelectOption>)}</SearchSelect>{onCreate&&<button type="button" className="icon-button group-inline-action" aria-label="新建分组" title="新建分组" disabled={disabled} onClick={onCreate}><Plus size={14}/></button>}{group&&onRename&&<button type="button" className="icon-button group-inline-action" aria-label="重命名当前分组" title="重命名当前分组" disabled={disabled} onClick={onRename}><Pencil size={14}/></button>}</div></EditableProperty>;
}
export function TaskProgressProperty({task,summary,locked=false,editable,onChange,label="任务进度"}){
 return <EditableProperty label={label} value={<ProgressValue task={task} summary={summary}/>} readOnly={locked}><TaskProgressEditor task={task} summary={summary} editable={editable} onChange={onChange}/></EditableProperty>;
}
export function TaskStatusProperty({status,selected,options,locked=false,disabled=false,onChange}){
 return <EditableProperty label="状态" value={selected?<CustomStatus row={selected}/>:<StatusValue status={status}/>} readOnly={locked}><SmartSelect aria-label="状态" value={selected?.id??status} disabled={disabled} onValueChange={onChange}>{options.map(r=><SelectOption key={r.id} value={r.id}><CustomStatus row={r}/></SelectOption>)}</SmartSelect></EditableProperty>;
}
export function TaskTagRow({tags,action=null,onFilterTag=null}){
 return <div className="inspector-tag-row"><div className="detail-tags">{tags.map(t=>onFilterTag?<button type="button" className="tag-chip chosen" key={t.id} aria-label={`查看标签 ${t.name} 的待办`} onClick={()=>onFilterTag(t.id)}>#{t.name}</button>:<span className="tag-chip chosen" key={t.id}>#{t.name}</span>)}{!tags.length&&<small className="muted"><Tag size={13}/> {action?'添加标签':'无标签'}</small>}</div>{action}</div>;
}
export function TaskTagChoices({tags,selected,disabled=false,maxSelected=Infinity,onToggle,emptyLabel='先在侧栏创建标签'}){
 return <div className="detail-tags">{tags.map(t=><button type="button" key={t.id} className={'tag-chip '+(selected.includes(t.id)?'chosen':'')} aria-pressed={selected.includes(t.id)} disabled={disabled||!selected.includes(t.id)&&selected.length>=maxSelected} onClick={()=>onToggle(t.id)}>#{t.name}</button>)}{!tags.length&&<small>{emptyLabel}</small>}</div>;
}
export function TaskAdvancedPlan({open,onToggle,summary=[],children,after=null}){
 return <AnimatedDetails className="detail-advanced-plan" open={open} onToggle={e=>onToggle(e.currentTarget.open)}><summary>更多时间与任务属性{summary.length>0&&<small>{summary.join(' · ')}</small>}</summary><PropertyGrid>{children}</PropertyGrid>{after}</AnimatedDetails>
}
const verticalOnly=({transform})=>({...transform,x:0,scaleX:1,scaleY:1});
// The original page owns the title, section stack and lifecycle actions for
// both data hosts. The V3 source provides bounded section content and commands;
// it must never mount the legacy storage/attachment/focus handlers.
export function TaskDetail({source=null,...props}){
 return source?<TaskDetailLayout {...source}/>:<LegacyTaskDetail {...props}/>;
}
function TaskDetailLayout({task,locked,compactLayout,detailRef,titleEditor,sectionOrder,sectionCards,sensors,effectiveDensity,changeDensity,reorderSection,revealPlan,finish,reopen,restore,remove,saveTemplate,onClose,notice=null,actionsDisabled=false,completeDisabled=false,reopenDisabled=false,focusAvailable=true,quietActions=false,editStatus=null,quickProperties=null,sectionLabels=null,focusLayout=null,onCompositionStartCapture,onCompositionEndCapture}){
 const titleRow=<div className="detail-title" data-detail-task-id={task.id}><button data-detail-shared="check" className={'task-check p'+task.priority} disabled={actionsDisabled||(task.status==='completed'?reopenDisabled:completeDisabled)||!!task.deletedAt||task.status==='skipped'} aria-label={task.status==='completed'?'取消完成任务':'完成任务'} aria-pressed={task.status==='completed'} onClick={task.status==='completed'?reopen:finish}>{task.status==='completed'?'✓':''}</button>{titleEditor}</div>;
 return <><div className="detail-content" data-inspector="true" ref={detailRef} onCompositionStartCapture={onCompositionStartCapture} onCompositionEndCapture={onCompositionEndCapture} onKeyDown={focusLayout?.onKeyDown}>{notice}
 {focusLayout?<><div className="v3-document-home" hidden={focusLayout.active}>{focusLayout.path}{titleRow}{quickProperties}{focusLayout.content}</div>{focusLayout.view}</>:<>{titleRow}
 <div className="detail-mode-bar"><span className="detail-mode-summary">{locked?'只读详情':'任务概览'}</span>{editStatus}</div>
 {quickProperties}
 {compactLayout&&<DetailNavigation order={sectionOrder} labels={sectionLabels} onReveal={id=>{if(effectiveDensity(id)==='title')changeDensity(id,'full')}}/>}
 <DetailSectionStack sensors={sensors} order={sectionOrder} cards={sectionCards} onReorder={reorderSection}/></>}
 {(!quietActions||task.deletedAt)&&<div className="detail-actions">{task.deletedAt?<button className="secondary" disabled={actionsDisabled} onClick={restore}>恢复任务</button>:<>{locked?<button className="secondary" disabled={actionsDisabled||reopenDisabled} onClick={reopen}>恢复为普通待办</button>:<button className="secondary" disabled={actionsDisabled} onClick={saveTemplate}><Copy size={15}/> 保存模板</button>}<button className="danger" disabled={actionsDisabled} onClick={remove}><Trash2 size={15}/> 移入回收站</button></>}</div>}</div>{compactLayout&&!focusLayout?.active&&<nav className="mobile-detail-actions" aria-label="详情快捷操作"><button type="button" onClick={onClose}><X size={18}/><span>返回列表</span></button>{!locked&&<><button type="button" onClick={e=>focusLayout?.arrange?focusLayout.arrange(e.currentTarget):revealPlan('date')}><CalendarDays size={18}/><span>安排</span></button>{(!quietActions||focusAvailable)&&<button type="button" disabled={!focusAvailable} onClick={()=>revealPlan("focus")}><Clock size={18}/><span>专注</span></button>}<button type="button" className="mobile-detail-primary" disabled={actionsDisabled||completeDisabled} onClick={finish}><CheckCircle2 size={18}/><span>完成</span></button></>}{task.status==='completed'&&!task.deletedAt&&<button type="button" className="mobile-detail-primary" disabled={actionsDisabled||reopenDisabled} onClick={reopen}><CheckCircle2 size={18}/><span>取消完成</span></button>}{task.deletedAt&&<button type="button" className="mobile-detail-primary" disabled={actionsDisabled} onClick={restore}><CheckCircle2 size={18}/><span>恢复</span></button>}</nav>}</>
}
function LegacyTaskDetail({showCustomFields=false,onCustomFieldChange,showTaskPeriods=false,onPeriodChange,showCustomStatuses=false,onStatusChange,showProgress=true,onProgressChange,compactLayout,scope,storage,task,data,updateFocus,onAttachmentActivity,openSeries,patch,remove,finish,restore,reopen,saveTemplate,select,addChild,onCreateGroup,onRenameGroup,onClose}){
 const [item,setItem]=useState(''),[historyOpen,setHistoryOpen]=useState(false),[activityFilter,setActivityFilter]=useState("all"),[activityCount,setActivityCount]=useState(10);
 const [densities,changeDensity,sectionOrder,reorderSection]=useDetailDensity(storage);
 const [attachmentSummary,setAttachmentSummary]=useState(null),[hasNoteAssociation,setHasNoteAssociation]=useState(false);
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
 const locked=task.status!=='pending'||!!task.deletedAt;const list=data.lists.find(l=>l.id===task.listId);
 const seriesLocked=useMemo(()=>seriesSafetyKeys(data.tasks).has(task.seriesId||task.id),[data.tasks,task.seriesId,task.id]);
 const detailRef=useRef(null),titleSession=useRef(null),checkDrag=useRef(null);
 const moveSection=(id,delta)=>{const target=sectionOrder[sectionOrder.indexOf(id)+delta];if(target)reorderSection(id,target)};
 const section=(id,title,icon,children,meta,summary)=><DetailSection key={id} id={id} title={title} icon={icon} meta={meta} summary={summary} density={effectiveDensity(id)} onDensityChange={mode=>changeDensity(id,mode)} onMove={delta=>moveSection(id,delta)}>{children}</DetailSection>;
 const property=(label,value,editor)=><EditableProperty label={label} value={value} readOnly={locked}>{editor}</EditableProperty>;
 const reminderDates=[task.reminderAt,...(task.extraReminders||[]).map(r=>r.at),...(task.relativeReminders||[]).map(r=>relativeReminderAt(task,r))].filter(Boolean);
 const reminderCount=Number(!!task.reminderAt)+(task.extraReminders||[]).length+(task.relativeReminders||[]).length;
 const reminderGroups=[...new Map(reminderDates.slice().sort().map(v=>[v,reminderDates.filter(x=>x===v).length])).entries()];
 const chosenTags=data.tags.filter(t=>task.tags.includes(t.id)),children=descendants(data.tasks,task.id).filter(t=>!t.deletedAt);
 const historyItems=activityTimeline(task),filteredActivity=historyItems.filter(e=>activityMatches(e,activityFilter)),hasSeries=!!(task.seriesId||task.repeat!=='none'||data.tasks.some(t=>t.previousId===task.id));
 const seriesItems=useMemo(()=>hasSeries?seriesTimeline(data.tasks,task):[],[data.tasks,task.id,task.seriesId,hasSeries]);
 const focusSummary=taskFocusSummary(data.sessions,task.id);
 const focusDetails=<InlineFocus task={task} data={data} update={updateFocus} locked={locked} summary={focusSummary}/>;
 const taskGroup=list?.sections?.find(s=>s.id===task.sectionId);
 const status=task.deletedAt?'trash':task.status==='completed'?'completed':task.status==='skipped'?'skipped':task.stage==='doing'?'doing':'todo';
 const checkDone=task.checklist.filter(c=>c.done).length,checkTotal=task.checklist.length;
 const dependentCount=data.tasks.filter(t=>!t.deletedAt&&t.dependsOn?.includes(task.id)).length;
 const relationSummary=[task.parentId?'有父任务':null,(task.dependsOn||[]).length+' 项前置',dependentCount?dependentCount+' 项后续依赖':null,blockers(data.tasks,task).length?'前置任务未完成':null].filter(Boolean).join(' · ');
 const [defaultDensity]=useState(()=>suggestedDetailDensity({childCount:children.length,hasRelations:!!task.parentId||!!task.dependsOn?.length||dependentCount>0,hasLinks:!!task.links?.length,hasSeries}));
 const effectiveDensity=id=>densities[id]||defaultDensity[id]||'full';
 const advancedSummary=advancedPlanSummary(task,{showTaskPeriods});
 const [advancedOpen,setAdvancedOpen]=useState(()=>advancedSummary.length>0||Object.keys(densities).length===8);
 const planSummary=[task.date?task.date+(task.time?' '+task.time:''):'未安排',task.deadline?'截止 '+task.deadline.replace('T',' '):null,reminderCount?reminderCount+' 项提醒':null,reminderGroups[0]?.[0]?.replace('T',' '),seriesLocked?'系列待处理':null,task.repeat!=='none'?repeatLabel(task):null,...advancedSummary,data.timer?.taskId===task.id?'专注计时中':null].filter(Boolean).join(' · ');
 const orgSummary=[list?.name,priorityNames[task.priority],taskGroup?.name,locked?status==='trash'?'回收站':status==='completed'?'已完成':'已跳过':task.stage==='doing'?'进行中':null].filter(Boolean).join(' · ');
 const resourcesSummary=(task.links?.length||0)+' 个链接 · '+(attachmentSummary?.error?'附件读取失败':attachmentSummary?attachmentSummary.count+' 个本机附件':'正在读取本机附件')+(hasNoteAssociation?' · 已关联笔记':'');
 const checkMeta=<span className="inspector-check-count">{checkTotal>0&&<span className="inspector-check-ring" role="progressbar" aria-label="检查清单进度" aria-valuemin={0} aria-valuemax={checkTotal} aria-valuenow={checkDone} style={{'--check-progress':(checkDone/checkTotal*100)+'%'}}/>}<span>{checkDone}/{checkTotal}</span></span>;

 function revealPlan(action){
  changeDensity('plan','full');
  requestAnimationFrame(()=>{const host=detailRef.current?.querySelector('[data-detail-section=plan]');if(!host)return;if(action==='date')host.querySelector('.date-trigger')?.click();else{const el=host.querySelector('.inline-focus');el?.scrollIntoView({block:'nearest'});el?.querySelector('button:not([disabled])')?.focus({preventScroll:true})}});
 }

 const sectionCards=[
 section("plan","时间、提醒与计划",CalendarDays,<><PropertyGrid>
 <TaskDateTimeProperties date={task.date} time={task.time} locked={locked} planLocked={task.planLocked} required={task.repeat!=='none'||!!task.seriesHold} onDate={date=>{const result=scheduleChanges(task,task,{...scheduleSnapshot(task),date},{locked:seriesLocked});if(result.error)return result.error;if(Object.keys(result.fields).length)patch(result.fields)}} onTime={time=>patch({time})}/>
 <TaskDeadlineProperty task={task} patch={patch} locked={locked}/>
 {property('提醒',reminderCount?reminderCount+' 项':'未设置',<ScheduleProperty kind="reminder" task={task} patch={patch} seriesLocked={seriesLocked} value={reminderCount?reminderCount+' 项':'未设置'}/>)}
 {property('重复',repeatLabel(task),<ScheduleProperty kind="repeat" task={task} patch={patch} seriesLocked={seriesLocked} value={repeatLabel(task)}/>)}
 <TaskDurationProperty duration={task.duration} locked={locked} onChange={duration=>patch({duration})}/>
 </PropertyGrid>
 {reminderGroups.length>0&&<div className="detail-reminder-summary">{reminderGroups.map(([v,n])=><div className="inspector-reminder-row" key={v}><Clock size={13}/><span>{v.replace('T',' ')}</span>{n>1&&<small title="同一时间有多个提醒">×{n}</small>}</div>)}</div>}
 <TaskAdvancedPlan open={advancedOpen} onToggle={setAdvancedOpen} summary={advancedSummary} after={<PlanSegments key={task.id} task={task} patch={patch} locked={locked}/>}>
 {showTaskPeriods&&property('任务周期',periodLabel(task.taskPeriod),<TaskPeriod task={task} onChange={onPeriodChange} compact={compactLayout}/>)}
 {property('规划占位',blockMinutes(task)+' 分钟',task.planLocked?<span>{blockMinutes(task)} 分钟 · 已锁定</span>:<NumberField label="规划占位分钟" unit="分钟" min={1} max={1440} value={blockMinutes(task)} onCommit={planMinutes=>patch({planMinutes})}/>)}
 {property('时间块锁定',task.planLocked?'已锁定':'未锁定',<button type="button" className="secondary compact" aria-pressed={!!task.planLocked} onClick={()=>patch({planLocked:!task.planLocked})}>{task.planLocked?'解除锁定':'锁定时间块'}</button>)}
 <TaskPointsProperty points={taskPoints(task)} locked={locked} onChange={points=>patch({points})}/>
 </TaskAdvancedPlan>{task.repeat!=='none'&&(task.repeat!=='workdays'||task.repeatUntil||task.repeatCount>0)&&<div className="inspector-repeat-summary"><Repeat size={13}/><span>{task.repeat==='workdays'?'工作日':(yearlyRepeat(task)?'间隔 '+task.interval/12+' 年':'间隔 '+(task.interval||1))}{task.repeatUntil?' · 截止 '+task.repeatUntil:''}{task.repeatCount?' · 最多 '+task.repeatCount+' 次':''}</span></div>}{focusDetails}</>,null,planSummary),
 section("organization","组织与状态",Layers,<><PropertyGrid>
 <TaskPriorityProperty priority={task.priority} locked={locked} onChange={priority=>patch({priority})}/>
 <TaskListProperty list={list} lists={data.lists} locked={locked} onChange={value=>patch({listId:value,sectionId:null})}/>
 <TaskGroupProperty group={taskGroup} groups={list?.sections||[]} locked={locked} onChange={value=>patch({sectionId:value||null})} onCreate={list?()=>onCreateGroup(list.id):undefined} onRename={taskGroup?()=>onRenameGroup(taskGroup,list.id):undefined}/>
 {showProgress&&<TaskProgressProperty task={task} locked={locked} onChange={onProgressChange}/>}
 <TaskStatusProperty status={status} selected={showCustomStatuses&&!locked?effectiveStatus(task,list):null} options={showCustomStatuses?statusOptions(list):[{id:'todo',stage:'todo',name:'待处理'},{id:'doing',stage:'doing',name:'进行中'}]} locked={locked} onChange={value=>showCustomStatuses?onStatusChange(value,statusSnapshot(task,list)):patch({stage:value,customStage:undefined})}/>
 </PropertyGrid>{showCustomFields&&<TaskCustomFields task={task} lists={data.lists} locked={locked} compact={compactLayout} onChange={onCustomFieldChange}/>}</>,null,orgSummary),
 section("notes","备注与标签",FileText,<><TaskTagRow tags={chosenTags} action={!locked&&<PropertyPopover label="编辑标签" chevron={false} triggerClassName="inspector-add-action" value={<Plus size={15}/>}>{close=><><h4>选择标签</h4><TaskTagChoices tags={data.tags} selected={task.tags} onToggle={id=>patch({tags:task.tags.includes(id)?task.tags.filter(x=>x!==id):[...task.tags,id]})}/><button type="button" className="secondary" onClick={close}>完成</button></>}</PropertyPopover>}/><MarkdownNotes storage={storage} taskId={task.id} value={task.notes} onChange={(notes,expectedNotes)=>patch({notes},expectedNotes===undefined?undefined:{expectedNotes})} locked={locked}/></>,null,[task.notes?.trim()?'有备注':'无备注',chosenTags.length?chosenTags.length+' 个标签':null].filter(Boolean).join(' · ')),
 section("checklist","检查清单",ListChecks,<div className="inspector-checklist">
 <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[verticalOnly]} onDragStart={()=>{checkDrag.current=task.checklist}} onDragCancel={()=>{checkDrag.current=null}} onDragEnd={({active,over})=>{const expected=checkDrag.current;checkDrag.current=null;if(!expected||!over||locked||active.id===over.id)return;const a=expected.findIndex(c=>c.id===active.id),b=expected.findIndex(c=>c.id===over.id);if(a>=0&&b>=0)patch({checklist:arrayMove(expected,a,b)},{expectedChecklist:expected})}}><SortableContext items={task.checklist.map(c=>c.id)} strategy={verticalListSortingStrategy}>
 {task.checklist.map((c,index)=><ChecklistRow key={c.id} id={c.id} disabled={locked}><div className="check-item" data-done={c.done}><CheckInput aria-label={c.text} checked={c.done} disabled={locked} onChange={e=>patch({checklist:task.checklist.map(x=>x.id===c.id?{...x,done:e.target.checked}:x)})}/>{locked?<span className="inspector-check-text">{c.text}</span>:<><EditableText value={c.text} label={"编辑检查项 "+c.text} onCommit={text=>patch({checklist:task.checklist.map(x=>x.id===c.id?{...x,text}:x)},{expectedChecklist:task.checklist})}/><button type="button" className="icon-button checklist-order" aria-label={"上移检查项 "+c.text} disabled={index===0} onClick={()=>patch({checklist:reorderChecklist(task.checklist,c.id,-1)},{expectedChecklist:task.checklist})}>↑</button><button type="button" className="icon-button checklist-order" aria-label={"下移检查项 "+c.text} disabled={index===task.checklist.length-1} onClick={()=>patch({checklist:reorderChecklist(task.checklist,c.id,1)},{expectedChecklist:task.checklist})}>↓</button><button type="button" className="icon-button inspector-check-remove" aria-label="删除检查项" onClick={()=>patch({checklist:task.checklist.filter(x=>x.id!==c.id)})}><X size={14}/></button></>}</div></ChecklistRow>)}</SortableContext></DndContext>
 {locked&&!checkTotal&&<p className="muted small inspector-empty">暂无检查项</p>}
 {!locked&&<form className="check-add" onSubmit={e=>{e.preventDefault();if(item.trim()){patch({checklist:[...task.checklist,{id:id(),text:item.trim(),done:false}]});setItem('')}}}><Plus size={16}/><input aria-label="新检查项" placeholder="添加检查项" value={item} onChange={e=>setItem(e.target.value)}/></form>}
 </div>,checkMeta),
 section("children","子任务",ListTree,<ChildTasks task={task} children={children} select={select} addChild={addChild} locked={locked}/>,<span>{children.length} 项</span>),
 section("relations","关联任务",Link2,<Relations task={task} data={data} patch={patch} select={select} locked={locked}/>,null,relationSummary),
 <DetailSection key="resources" id="resources" title="链接与附件" icon={Paperclip} summary={resourcesSummary} density={effectiveDensity("resources")} onDensityChange={mode=>changeDensity("resources",mode)} onMove={delta=>moveSection("resources",delta)}><TaskLinks task={task} patch={patch} locked={locked} compact/><ObsidianAssociation task={task} storage={storage} locked={locked} onSummary={setHasNoteAssociation}/><ShareTask task={task}/><Attachments scope={scope} taskId={task.id} locked={locked} compact onActivity={onAttachmentActivity} onSummary={setAttachmentSummary}/></DetailSection>,
 <DetailSection key="activity" id="activity" title="活动与系列历史" icon={History} summary={historyItems.length+" 项活动"+(hasSeries?" · "+seriesItems.length+" 个系列实例":"")} density={effectiveDensity("activity")} onDensityChange={mode=>changeDensity("activity",mode)} onMove={delta=>moveSection("activity",delta)}>
 <div className="inspector-subhead"><h3>活动记录 <small>{historyItems.length} 项</small><InfoTip label="活动记录说明">每项任务最多保留最近 {ACTIVITY_LIMIT} 条活动，且不超过 {ACTIVITY_BYTES/1024} KiB。超过容量后淘汰最早的事件。旧任务仅补充已有时间字段可证明的记录。</InfoTip></h3><div className="activity-filter"><SmartSelect className="activity-filter-trigger" aria-label="筛选活动记录" value={activityFilter} onValueChange={v=>{setActivityFilter(v);setActivityCount(10)}}>{[['all','全部'],['property','属性修改'],['schedule','时间安排'],['content','内容变更'],['relation','关联任务'],['lifecycle','生命周期'],['focus','专注']].map(([v,n])=><SelectOption key={v} value={v}>{n}</SelectOption>)}</SmartSelect></div></div>
 <ActivityTimeline entries={filteredActivity.slice(0,activityCount)} label="任务活动时间线" empty="暂无此类记录"/>
 {filteredActivity.length>activityCount&&<button type="button" className="text-link detail-history-toggle" onClick={()=>setActivityCount(n=>n+20)}>查看更多活动（剩余 {filteredActivity.length-activityCount} 项）</button>}
 {activityCount>10&&<button type="button" className="text-link detail-history-toggle" onClick={()=>setActivityCount(10)}>收起活动</button>}

 {hasSeries&&<div className="inspector-series-history"><div className="inspector-subhead"><h3>系列历史 <InfoTip label="系列历史说明">系列实例按照计划日期排列，并非实际完成时间。</InfoTip></h3><small>{seriesItems.length} 个实例</small></div>

 <ActivityTimeline entries={seriesItems.slice(0,historyOpen?12:3)} label="重复系列计划时间线" dateKind="schedule" empty="暂无其他实例"/>
 {seriesItems.length>3&&<button type="button" className="text-link detail-history-toggle" aria-expanded={historyOpen} onClick={()=>setHistoryOpen(v=>!v)}>{historyOpen?'收起历史':'查看更多历史（'+Math.min(seriesItems.length,12)+' 项）'}</button>}
 <button type="button" className="inspector-series-link" onClick={openSeries}><Repeat size={14}/><span>查看重复系列</span><ChevronRight size={14}/></button></div>}
 </DetailSection>
 ];

 return <TaskDetailLayout task={task} locked={locked} compactLayout={compactLayout} detailRef={detailRef} titleEditor={<TaskTitle value={task.title} readOnly={locked} onFocus={()=>{titleSession.current="title:"+crypto.randomUUID()}} onChange={e=>patch({title:e.target.value},{typingSession:titleSession.current})} onBlur={()=>{if(!locked&&!task.title.trim())patch({title:'未命名任务'},{typingSession:titleSession.current});titleSession.current=null}}/>} sectionOrder={sectionOrder} sectionCards={sectionCards} sensors={sensors} effectiveDensity={effectiveDensity} changeDensity={changeDensity} reorderSection={reorderSection} revealPlan={revealPlan} finish={finish} reopen={reopen} restore={restore} remove={remove} saveTemplate={saveTemplate} onClose={onClose}/>;
}
