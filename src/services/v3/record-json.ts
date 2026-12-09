import {canonical} from '../../core/v3/contracts.ts';
import type {RecordTransaction} from './record-store.ts';

// Canonical record encoding shared by repository and projection operations.
export const key=(prefix:string,id:string)=>prefix+id;
export const get=async<T>(t:RecordTransaction,k:string):Promise<T|undefined>=>{const raw=await t.get(k);return raw===undefined?undefined:JSON.parse(raw) as T};
export const put=(t:RecordTransaction,k:string,value:unknown)=>t.put(k,canonical(value));
