import {lazy,createElement,useRef} from 'react';
import type {ComponentType,ComponentProps} from 'react';
/** A single import shared by intent preloading and React.lazy. Settled
 * failures remain cached so the existing local error boundary handles them. */
export function deferredWorkspace<T extends ComponentType<any>>(factory:()=>Promise<{default:T}>){
 let promise:Promise<{default:T}>|undefined,settled=false,resolved:T|undefined;
 const load=()=>promise??=(factory().then(value=>{settled=true;resolved=value.default;return value},error=>{settled=true;throw error}));
 const Lazy=lazy(load);
 const Component=(props:ComponentProps<T>)=>createElement(useRef(resolved??Lazy).current as ComponentType<ComponentProps<T>>,props);
 return {load,get settled(){return settled},Component};
}
