import {exact,instant,uuid,validText,counter} from './contracts.ts';
import type {OperationId,DeviceId,Cursor} from './contracts.ts';

export const conflictStatuses=['unresolved','adopted-local','adopted-remote','merged','ignored'] as const;
export type ConflictStatus=typeof conflictStatuses[number];
export type ResolvedConflictStatus=Exclude<ConflictStatus,'unresolved'>;
export type ConflictResolution={operationId:OperationId;status:ResolvedConflictStatus;eventId:string};
export type ConflictAudit={eventId:string;operationId:OperationId;from:'unresolved';to:ResolvedConflictStatus;actorDeviceId:DeviceId;at:string;basis:string;viewVersion:Cursor;evidenceSha256:string;confirmedOperationId:OperationId|null};
export const resolvedStatus=(v:unknown):v is ResolvedConflictStatus=>typeof v==='string'&&v!=='unresolved'&&conflictStatuses.includes(v as ConflictStatus);
export function validateConflictResolution(v:unknown):asserts v is ConflictResolution{
 if(!exact(v,['operationId','status','eventId'])||!resolvedStatus(v.status))throw Error('invalid conflict resolution');
 uuid(v.operationId,'operation');uuid(v.eventId,'decision');
}
export function validateConflictAudit(v:unknown):asserts v is ConflictAudit{
 if(!exact(v,['eventId','operationId','from','to','actorDeviceId','at','basis','viewVersion','evidenceSha256','confirmedOperationId'])||v.from!=='unresolved'||!resolvedStatus(v.to)||!instant(v.at)||!validText(v.basis,2000,true)||typeof v.evidenceSha256!=='string'||!(/^[0-9a-f]{64}$/).test(v.evidenceSha256))throw Error('invalid conflict audit');
 uuid(v.eventId,'decision');uuid(v.operationId,'operation');uuid(v.actorDeviceId,'device');counter(v.viewVersion,'cursor');
 if(v.to==='adopted-local'||v.to==='merged'){uuid(v.confirmedOperationId,'operation');if(v.confirmedOperationId===v.operationId)throw Error('historical operation cannot be resolution proof')}
 else if(v.confirmedOperationId!==null)throw Error('unexpected resolution operation proof');
}
export function matchConflictAudit(state:ConflictResolution,audit:ConflictAudit,actor:DeviceId|string){
 if(state.operationId!==audit.operationId||state.eventId!==audit.eventId||state.status!==audit.to||audit.actorDeviceId!==actor)throw Error('conflict resolution audit mismatch');
}
