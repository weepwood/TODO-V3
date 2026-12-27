import {uuid} from '../../core/v3/contracts.ts';
import type {RecordTransaction} from './record-store.ts';
export const activeImageKey='image-active',retiredImageKey='image-retired';
export const imagePrefixes=['confirmed:','confirmed-business:','view:','view-','wallet:'] as const;
export const imagePrefix=(id:string)=>'image:'+uuid(id,'image')+':';
export const imageKey=(key:string,id:string|null)=>id!==null&&imagePrefixes.some(p=>key.startsWith(p))?imagePrefix(id)+key:key;
export async function activeImage(t:RecordTransaction):Promise<string|null>{
 const raw=await t.get(activeImageKey);return raw===undefined?null:uuid(JSON.parse(raw),'image');
}
export function imageTransaction(t:RecordTransaction,id:string|null):RecordTransaction{
 if(id===null)return t;
 const prefix=imagePrefix(id);
 const mapped=(k:string)=>imageKey(k,id);
 return {
  get:k=>t.get(mapped(k)),put:(k,b)=>t.put(mapped(k),b),remove:k=>t.remove(mapped(k)),
  async scan(p,limit,after){
   const physical=mapped(p),rows=await t.scan(physical,limit,after===undefined?undefined:mapped(after));
   if(physical===p)return rows;
   return rows.map(([k,b])=>{
    if(!k.startsWith(physical))throw Error('invalid image scan key');
    return [k.slice(prefix.length),b] as const;
   });
  }
 };
}
