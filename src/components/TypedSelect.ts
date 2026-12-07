// A typed facade over the existing SmartSelect; no new rendering tree.
import type {ComponentType,ReactNode} from 'react';
import {SmartSelect,SelectOption} from './SmartSelect.jsx';
export const V3Select=SmartSelect as unknown as ComponentType<{value:string|number;onValueChange:(value:string)=>void;children:ReactNode;disabled?:boolean;'aria-label'?:string}>;
export const V3Option=SelectOption as unknown as ComponentType<{value:string|number;children:ReactNode;disabled?:boolean}>;
