import {replacePreference} from '../../../core/v3/local-preference.ts';
import type {UiPreferences} from './ui-preferences.ts';
import type {FocusCycleConfig} from '../../../core/v3/contracts.ts';
import {validFocusCycleConfig} from '../../../core/v3/contracts.ts';
export const FOCUS_CYCLE_KEY='todo-v3-focus-cycle-v1';
export const defaultFocusCycle:FocusCycleConfig={focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,longEvery:4,rounds:4};
export function readFocusCycle(storage:UiPreferences):FocusCycleConfig{
 try{return focusCycleSnapshot(storage).value}catch{return {...defaultFocusCycle}}
}
export function saveFocusCycle(storage:UiPreferences,value:FocusCycleConfig){
 if(!validFocusCycleConfig(value))throw Error('无效番茄周期设置');
 storage.setItem(FOCUS_CYCLE_KEY,JSON.stringify(value));return value;
}

export type FocusSnapshot={raw:string|null;value:FocusCycleConfig};

// Settings edits must retain the other fields and cannot silently replace a
// value written by another tab or a format this version cannot read.
export function focusCycleSnapshot(storage:UiPreferences):FocusSnapshot{
 const raw=storage.getItem(FOCUS_CYCLE_KEY);
 if(raw===null)return {raw,value:{...defaultFocusCycle}};
 const value:unknown=JSON.parse(raw);
 if(!validFocusCycleConfig(value))throw Error('无效番茄周期设置');
 return {raw,value};
}
export async function saveFocusMinutes(storage:UiPreferences,snapshot:FocusSnapshot,minutes:number){
 const value={...snapshot.value,focusMinutes:minutes};
 if(!validFocusCycleConfig(value))throw Error('无效番茄周期设置');
 return replacePreference(storage,FOCUS_CYCLE_KEY,snapshot.raw,JSON.stringify(value));
}
