import {FeedbackField} from '../design-system/FieldFeedback.jsx';
import type {ButtonHTMLAttributes,ComponentType,InputHTMLAttributes,ReactNode,Ref,SVGProps} from 'react';
import {ActionButton} from '../ui.jsx';
import {CheckInput,DraftNumberField,SearchField,Segmented} from '../design-system/Controls.jsx';
import {DateControl} from './DatePicker.jsx';
import {DateTimeControl} from './DateTimeControl.jsx';
import {TimeControl} from './TimeControl.jsx';

type TextControl={label:string;value:string;onChange:(value:string)=>void;disabled?:boolean};
export const SharedDateControl=DateControl as unknown as ComponentType<TextControl&{draftMode?:boolean}>;
export const SharedDateTimeControl=DateTimeControl as unknown as ComponentType<TextControl&{required?:boolean;defaultDate?:string}>;
export const SharedTimeControl=TimeControl as unknown as ComponentType<TextControl&{required?:boolean;inline?:boolean;commitOnBlur?:boolean}>;
export const SharedDraftNumber=DraftNumberField as unknown as ComponentType<{label:string;value:string;onValueChange:(value:string)=>void;min:number;max:number;unit?:string;disabled?:boolean}>;
export const SharedSearch=SearchField as unknown as ComponentType<Omit<InputHTMLAttributes<HTMLInputElement>,'value'|'onChange'|'className'>&{value:string;onValueChange:(value:string)=>void;className?:string;inputRef?:Ref<HTMLInputElement>;clearLabel?:string}>;
export const SharedSegment=Segmented as unknown as ComponentType<{label:string;className?:string;continuous?:boolean;value:string;options:{value:string;label:ReactNode;disabled?:boolean}[];onValueChange:(value:string)=>void}>;
export const SharedAction=ActionButton as unknown as ComponentType<ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'primary'|'secondary'|'danger'|'ghost'|'outline-action';compact?:boolean;icon?:ComponentType<SVGProps<SVGSVGElement>&{size?:number|string}>}>;
export const SharedCheck=CheckInput as unknown as ComponentType<InputHTMLAttributes<HTMLInputElement>>;
export const SharedFeedbackField=FeedbackField as unknown as ComponentType<{label:ReactNode;children:ReactNode;error?:string;help?:string;success?:string;required?:boolean;announce?:boolean;layout?:'default'|'stable'}>;
