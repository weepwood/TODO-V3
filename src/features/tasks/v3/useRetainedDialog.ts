import {useState} from 'react';
import {useDialogPresence} from '../../../design-system/useDialogPresence.js';

/** The active business payload becomes null immediately on close. Retain
 * only its visual session until Radix has unmounted the closing portal. */
export function useRetainedDialog<T>(value:T|null){
 const open=value!==null,presence=useDialogPresence(open,{requireMount:true});
 const [last,setLast]=useState<T|null>(value);
 if(value!==null&&value!==last)setLast(value);
 else if(!presence.present&&last!==null)setLast(null);
 return {value:presence.present?(value??last):null,open,session:presence.session,onExited:presence.onExited,onPresented:presence.onPresented};
}
export type DialogPresentation={open:boolean;onExited:()=>void;onPresented:()=>void};
