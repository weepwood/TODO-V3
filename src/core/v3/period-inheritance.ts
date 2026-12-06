import {validPeriodDays,validExecutionPeriod} from './contracts.ts';
import type {ExecutionPeriod} from './contracts.ts';
import {civilDay} from './recurrence.ts';
import {shiftDay} from '../civil-date.ts';
// null means a rule has no period. undefined means an invalid anchor/window.
export function inheritedPeriod(days:number|undefined,anchor:string|undefined):ExecutionPeriod|null|undefined{
 if(days===undefined)return null;
 if(!validPeriodDays(days)||!civilDay(anchor))return undefined;
 const result={start:anchor,end:shiftDay(anchor,days-1)};
 return validExecutionPeriod(result)?result:undefined;
}
export function periodFields(days:number|null|undefined,prior?:number):{periodDays?:number}{
 const value=days===undefined?prior:days;return value===null||value===undefined?{}:{periodDays:value};
}
