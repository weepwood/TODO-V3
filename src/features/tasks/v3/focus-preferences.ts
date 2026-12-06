import type {UiPreferences} from './ui-preferences.ts';
import type {FocusCycleConfig} from '../../../core/v3/contracts.ts';
import {validFocusCycleConfig} from '../../../core/v3/contracts.ts';
export const FOCUS_CYCLE_KEY='todo-v3-focus-cycle-v1';
export const defaultFocusCycle:FocusCycleConfig={focusMinutes:25,shortBreakMinutes:5,longBreakMinutes:15,longEvery:4,rounds:4};
export function readFocusCycle(storage:UiPreferences):FocusCycleConfig{
 try{const value=JSON.parse(storage.getItem(FOCUS_CYCLE_KEY)??'null');if(validFocusCycleConfig(value))return value}catch{}
 return {...defaultFocusCycle};
}
export function saveFocusCycle(storage:UiPreferences,value:FocusCycleConfig){
 if(!validFocusCycleConfig(value))throw Error('无效番茄周期设置');
 storage.setItem(FOCUS_CYCLE_KEY,JSON.stringify(value));return value;
}
