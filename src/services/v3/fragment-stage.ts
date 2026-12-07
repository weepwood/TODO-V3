import {counter,exact,nextCounter,validateRow} from '../../core/v3/contracts.ts';
import type {Commit,Cursor,WorkspaceId} from '../../core/v3/contracts.ts';
import {SYNC_FRAME_BYTES,jsonBytes} from '../../core/v3/sync-budget.ts';
import type {CommitFragment} from './transport.ts';

export type FragmentManifest={status:'fragment-required';head:Cursor;from:Cursor;to:Cursor;total:number;fingerprint:string};
export type FragmentProgress=Omit<FragmentManifest,'status'>&{workspaceId:WorkspaceId;offset:number;bytes:number};
export interface FragmentTarget{
 beginFragment(manifest:FragmentManifest):Promise<FragmentProgress>;
 appendFragment(expected:FragmentProgress,page:CommitFragment):Promise<FragmentProgress>;
 stagedCommit(expected:FragmentProgress):Promise<Commit>;
}
export class FragmentBudgetExceeded extends Error{}
export const fragmentMeta='fragment-stage:meta',fragmentRows='fragment-stage:row:',fragmentIds='fragment-stage:id:';
export const fragmentRowKey=(offset:number)=>fragmentRows+String(offset).padStart(4,'0');
export function checkFragmentManifest(m:unknown,from:Cursor):asserts m is FragmentManifest{
 if(!exact(m,['status','head','from','to','total','fingerprint'])||m.status!=='fragment-required'||m.from!==from||m.to!==nextCounter(from,'cursor')||BigInt(counter(m.head,'cursor'))<BigInt(m.to as string)||typeof m.total!=='number'||!Number.isInteger(m.total)||m.total<1||m.total>1000||typeof m.fingerprint!=='string'||!(/^[a-f0-9]{64}$/).test(m.fingerprint))throw Error('invalid fragment manifest');
}
const emptyBytes=(space:WorkspaceId,from:Cursor,to:Cursor)=>jsonBytes({workspaceId:space,from,to,changes:[]});
export function newFragment(space:WorkspaceId,m:FragmentManifest):FragmentProgress{
 return {workspaceId:space,from:m.from,to:m.to,total:m.total,fingerprint:m.fingerprint,head:m.head,offset:0,bytes:emptyBytes(space,m.from,m.to)};
}
export function checkFragmentProgress(p:unknown,space:WorkspaceId):asserts p is FragmentProgress{
 if(!exact(p,['workspaceId','from','to','total','fingerprint','head','offset','bytes'])||p.workspaceId!==space)throw Error('invalid fragment progress');
 const from=counter(p.from,'cursor');
 checkFragmentManifest({status:'fragment-required',from,to:p.to,head:p.head,total:p.total,fingerprint:p.fingerprint},from);
 const min=emptyBytes(space,from,p.to as Cursor);
 if(typeof p.offset!=='number'||!Number.isInteger(p.offset)||p.offset<0||p.offset>(p.total as number)||typeof p.bytes!=='number'||!Number.isSafeInteger(p.bytes)||p.bytes<min||p.bytes>SYNC_FRAME_BYTES||(p.offset===0)!==(p.bytes===min))throw Error('invalid fragment progress');
}
export function matchFragmentManifest(p:FragmentProgress,m:FragmentManifest){
 if(p.from!==m.from||p.to!==m.to||p.total!==m.total||p.fingerprint!==m.fingerprint||BigInt(m.head)<BigInt(p.head))throw Error('fragment manifest changed');
}
export function advanceFragment(p:FragmentProgress,part:CommitFragment):FragmentProgress{
 if(!exact(part,['status','workspaceId','head','from','to','total','fingerprint','offset','next','changes'])||part.status!=='ok'||part.workspaceId!==p.workspaceId||part.from!==p.from||part.to!==p.to||part.total!==p.total||part.fingerprint!==p.fingerprint||part.offset!==p.offset||BigInt(counter(part.head,'cursor'))<BigInt(p.head)||!Array.isArray(part.changes)||part.changes.length<1||part.changes.length>100||p.offset+part.changes.length>p.total)throw Error('invalid commit fragment');
 const offset=p.offset+part.changes.length;
 if(part.next!==(offset===p.total?null:offset))throw Error('invalid fragment continuation');
 let bytes=p.bytes,n=p.offset;
 for(const row of part.changes){
  validateRow(row,p.workspaceId);bytes+=jsonBytes(row)+(n++?1:0);
  if(bytes>SYNC_FRAME_BYTES)throw new FragmentBudgetExceeded('complete commit exceeds frame budget');
 }
 return {...p,offset,bytes,head:part.head};
}
