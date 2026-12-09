// Shared typed contract over the actual Radix Modal; no second portal or lifecycle.
import type {ComponentType,ReactNode} from 'react';
import {Modal} from '../ui.jsx';
export type DialogProps={
 open:boolean;onClose:()=>void;title:ReactNode;children:ReactNode;
 description?:ReactNode;className?:string;sheet?:boolean;dismissOnOutside?:boolean;
 onCloseAutoFocus?:(event:Event)=>void;onExited?:()=>void;onPresented?:()=>void;
 layout?:'structured';
};
export const SharedDialog=Modal as unknown as ComponentType<DialogProps>;
