import {uuid,validateRow} from '../../core/v3/contracts.ts';
import type {EntityId,WorkspaceId} from '../../core/v3/contracts.ts';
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
