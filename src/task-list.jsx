import {useScrollMemory} from './components/useScrollMemory.js';
import React,{useEffect,useRef} from 'react';
import {useVirtualizer} from '@tanstack/react-virtual';
import {DndContext,closestCenter,pointerWithin,useDroppable} from '@dnd-kit/core';
import {SortableContext,verticalListSortingStrategy} from '@dnd-kit/sortable';
import {ChevronRight,ChevronDown,Plus} from 'lucide-react';
export function SectionGroup({id,children,enabled}){const {setNodeRef,isOver}=useDroppable({id:'section-drop:'+id,disabled:!enabled});return <section ref={setNodeRef} className={'task-group '+(isOver?'drop-active':'')}>{children}</section>}
export function VirtualTaskList({items,render,rowHeight=48,focusRequest,scrollStorage,scrollScope}){const parent=useRef(null);useScrollMemory(parent,scrollStorage,scrollScope,{enabled:!!scrollStorage&&!!scrollScope});const v=useVirtualizer({count:items.length,getScrollElement:()=>parent.current,estimateSize:()=>rowHeight,overscan:12,getItemKey:i=>items[i].id});useEffect(()=>{if(!focusRequest)return;const i=items.findIndex(t=>t.id===focusRequest.id);if(i<0)return;v.scrollToIndex(i,{align:'auto'});let frame,attempt=0;const focus=()=>{const node=[...parent.current?.querySelectorAll('.task-body[data-task-id]')||[]].find(n=>n.dataset.taskId===focusRequest.id);if(node){node.focus({preventScroll:true});return}if(++attempt<12)frame=requestAnimationFrame(focus)};frame=requestAnimationFrame(focus);return()=>cancelAnimationFrame(frame)},[focusRequest,v]);return <div ref={parent} className="virtual-task-list" aria-label="虚拟任务列表"><div style={{height:v.getTotalSize(),position:'relative'}}>{v.getVirtualItems().map(row=><div key={row.key} data-index={row.index} className="virtual-task-item" ref={v.measureElement} style={{position:'absolute',top:0,left:0,width:'100%',transform:'translateY('+row.start+'px)'}}>{render(items[row.index])}</div>)}</div></div>}

export function WorkspaceHeading({title,headingRef,today,query='',summary,isTasks=true,actions}){
 return <div className="heading" data-task-heading={isTasks||undefined} data-task-search={isTasks&&!!query.trim()||undefined} data-task-actions={isTasks&&!!actions||undefined}><div className="workspace-title"><h1 ref={headingRef} tabIndex={-1}>{title}</h1>{query&&<p className="search-query-summary" title={query}>{query}</p>}<p className="muted">{new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(new Date(today+'T12:00:00'))}{summary}</p></div>{actions&&<div className="view-toolbar">{actions}</div>}</div>
}
export function TaskCaptureBar({draft,onDraft,onSubmit,inputRef,compact,disabled,inputDisabled=false,maxLength,onKeyDown,placeholder,submitLabel='添加',hint=false,menu,onCompositionStart,onCompositionEnd,describedBy}){
 return <div className="task-capture-toolbar"><form className="quick-add" onSubmit={onSubmit}><Plus size={20}/><input ref={inputRef} disabled={inputDisabled} maxLength={maxLength} value={draft} onChange={e=>onDraft(e.target.value)} onKeyDown={onKeyDown} onCompositionStart={onCompositionStart} onCompositionEnd={onCompositionEnd} aria-describedby={describedBy} placeholder={placeholder??(compact?"添加任务…":"添加任务，例如：阅读 明天 09:00 !2")} aria-label="新任务名称"/><button type="submit" disabled={disabled}>{submitLabel}</button>
  {hint&&<kbd title="按 Enter 创建并继续添加">Enter</kbd>}
 </form>{menu}</div>
}
// A group container and its child row overlap geometrically. Pointer drops
// onto a row must resolve that row rather than accidentally append to the
// enclosing group. Keyboard sensors retain the existing center strategy.
function sectionPointerCollision(args){
 if(!args.pointerCoordinates)return closestCenter(args);
 const inside=pointerWithin(args),rows=inside.filter(c=>!String(c.id).startsWith('section-drop:'));
 return rows.length?rows:inside.length?inside:closestCenter(args);
}
export function TaskListGroups({sensors,ids,buckets,renderTask,collapsedBucket,toggleBucket,groupEnabled,groupMenu,query,large,virtualProps,onDragStart,onDragCancel,onDragEnd,preferRowDrop=false}){
 return <DndContext sensors={sensors} collisionDetection={preferRowDrop?sectionPointerCollision:closestCenter} onDragStart={onDragStart} onDragCancel={onDragCancel} onDragEnd={onDragEnd}><SortableContext items={ids} strategy={verticalListSortingStrategy}>{buckets.map(b=><SectionGroup id={b.id} enabled={groupEnabled(b)} key={b.id}><div className={"list-caption"+(b.completed?" completed-list-caption":"")}><button type="button" className="group-collapse" aria-label={(collapsedBucket(b)?'展开分组 ':'折叠分组 ')+b.name} aria-expanded={!collapsedBucket(b)} onClick={()=>toggleBucket(b)} disabled={!!query}>{collapsedBucket(b)?<ChevronRight size={14}/>:<ChevronDown size={14}/>}<span>{b.name}</span><small>{b.items.length}</small></button>{b.section&&groupMenu?.(b)}</div>{!collapsedBucket(b)&&(large&&b.items.length>150?<VirtualTaskList key={virtualProps.key} items={b.items} render={renderTask} scrollStorage={virtualProps.scrollStorage} scrollScope={virtualProps.scrollScope+JSON.stringify(b.id)} focusRequest={virtualProps.focusRequest} rowHeight={virtualProps.rowHeight}/>:b.items.map(renderTask))}</SectionGroup>)}</SortableContext></DndContext>
}
