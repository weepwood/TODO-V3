import React,{useId,useRef,useCallback} from 'react';
import {ChevronUp,ChevronDown,GripVertical} from 'lucide-react';
import {SortableContext,verticalListSortingStrategy,useSortable} from '@dnd-kit/sortable';
import {DndContext,closestCenter} from '@dnd-kit/core';
import {CSS} from '@dnd-kit/utilities';
import {useDisclosureMotion} from './useDisclosureMotion.js';
import {nextDetailDensity} from '../core/detail-density.js';
export function DetailSection({id,title,icon:Icon,children,meta,summary,density='full',onDensityChange,onMove}){
 const bodyId=useId(),expanded=density==='full';
 const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id});
 const node=useRef(null),{prepare}=useDisclosureMotion(node,expanded,{enabled:!isDragging&&!transform,bodySelector:'.detail-section-body',triggerSelector:'.detail-section-toggle'});
 const bind=useCallback(el=>{node.current=el;setNodeRef(el)},[setNodeRef]);
 const ActionIcon=expanded?ChevronUp:ChevronDown;
 return <section ref={bind} style={{transform:CSS.Translate.toString(transform),transition,opacity:isDragging?.55:undefined}} className="detail-group detail-section-card" data-detail-section={id} data-density={density} data-dragging={isDragging||undefined}>
  <header className="detail-section-heading"><div className="detail-section-title"><button ref={setActivatorNodeRef} {...attributes} {...listeners} type="button" className="icon-button detail-section-drag" aria-label={'拖动 '+title} title={'拖动 '+title+'（方向键移动）'} aria-keyshortcuts="ArrowUp ArrowDown" onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();onMove?.(e.key==='ArrowUp'?-1:1)}}}><GripVertical size={15}/></button><h3><Icon size={16}/>{title}</h3></div><div className="detail-section-header-actions">{meta!=null&&<div className="detail-section-meta">{meta}</div>}{onDensityChange&&<button type="button" className="icon-button detail-section-toggle" aria-label={(expanded?'折叠':'展开')+title} title={expanded?'折叠':'展开'} aria-controls={bodyId} aria-expanded={expanded} onClick={()=>{prepare();onDensityChange(nextDetailDensity(density))}}><ActionIcon size={15}/></button>}</div></header>
  {!expanded&&summary&&<div className="detail-folded-summary">{summary}</div>}
  <div id={bodyId} className="detail-section-body" hidden={!expanded} inert={!expanded?true:undefined} aria-hidden={!expanded?true:undefined}>{children}</div>
 </section>
}

const detailVerticalOnly=({transform})=>({...transform,x:0,scaleX:1,scaleY:1});
export function DetailSectionStack({sensors,order,cards,onReorder}){
 return <DndContext sensors={sensors} modifiers={[detailVerticalOnly]} collisionDetection={closestCenter} onDragEnd={({active,over})=>{if(over)onReorder(active.id,over.id)}}><SortableContext items={order} strategy={verticalListSortingStrategy}><div className="detail-section-stack">{order.map(id=>cards.find(card=>card.key===id))}</div></SortableContext></DndContext>
}
