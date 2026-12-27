import {canonical,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {get,key} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';

export type EntitySource='view:'|'confirmed:';

// A valid row from the same workspace can still be the wrong entity.
export function checkEntityRecord(value:unknown,k:string,space:WorkspaceId,source:EntitySource='view:'){
 validateRow(value,space);
 if(key(source,value.id)!==k)throw Error(source==='view:'?'invalid view row identity':'invalid confirmed row identity');
 return value;
}

export async function lookupEntity(t:RecordTransaction,id:EntityId,space:WorkspaceId,source:EntitySource='view:'){
 uuid(id,'entity');
 const k=key(source,id),value=await get<unknown>(t,k);
 return value===undefined?undefined:checkEntityRecord(value,k,space,source);
}

export async function entityUnlocked(t:RecordTransaction,id:EntityId){
 return await t.get(key('tail:',id))===undefined&&await t.get(key('batch-lock:',id))===undefined;
}

export async function confirmedUnlocked(t:RecordTransaction,row:EntityRow){
 const confirmed=await lookupEntity(t,row.id,row.workspaceId,'confirmed:');
 return !!confirmed&&canonical(confirmed)===canonical(row)&&await entityUnlocked(t,row.id);
}
