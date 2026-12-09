import {Draggable} from '@fullcalendar/react/interaction';
// Shared UI-only adapter. No data writes, no storage; the host owns the gesture.
export function createCalendarAgendaDrag(element,options){return new Draggable(element,options)}
export function writeAgendaDragData(transfer,type,id){transfer.setData(type,id);transfer.effectAllowed='move'}
