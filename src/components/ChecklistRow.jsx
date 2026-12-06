import React from 'react';
import {useSortable} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import {GripVertical} from 'lucide-react';
export function ChecklistRow({id,disabled,children}){
 const {setNodeRef,setActivatorNodeRef,attributes,listeners,transform,transition}=useSortable({id,disabled});
 return <div ref={setNodeRef} className="checklist-sort-row" style={{transform:CSS.Translate.toString(transform),transition}}>{!disabled&&<button type="button" ref={setActivatorNodeRef} className="icon-button checklist-drag" aria-label={'拖动检查项 '+id} {...attributes} {...listeners}><GripVertical size={14}/></button>}{children}</div>
}
