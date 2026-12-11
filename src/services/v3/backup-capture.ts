import {canonical,uuid} from '../../core/v3/contracts.ts';
import type {BackupSource} from '../../core/v3/backup-registry.ts';
import type {BackupCaptureLease} from './backup-export.ts';

const ownerLock=(owner:string)=>{if(owner!=='guest')uuid(owner,'account');return 'todo-v3-backup-owner:'+owner};
export type BackupWriter={assertHeld():void;close():Promise<void>};
// A shared writer lifetime, not a check-then-write flag. Synchronous
// preference writes can be guarded by this lease without async races.
export async function openBackupWriter(owner:string,locks:LockManager|undefined=globalThis.navigator?.locks):Promise<BackupWriter>{
 if(!locks)throw Error('backup capture lock unavailable');
 let release!:()=>void,resolve!:(v:BackupWriter)=>void,reject!:(e:unknown)=>void,active=false;
 const ready=new Promise<BackupWriter>((r,j)=>{resolve=r;reject=j});
 const held=new Promise<void>(r=>{release=r});
 const request=locks.request(ownerLock(owner),{mode:'shared',ifAvailable:true},async lock=>{
  if(!lock)throw Error('backup capture in progress');
  active=true;resolve({assertHeld(){if(!active)throw Error('backup writer lease closed')},async close(){active=false;release();await request}});
  await held;active=false;
 });
 void request.catch(reject);return ready;
}
// Exclusive owner lease covers account preferences and all workspaces; also
// acquire the preexisting workspace lease to reject older session writers.
export function webBackupCaptureLease(owner:string,source:BackupSource,locks:LockManager|undefined=globalThis.navigator?.locks):BackupCaptureLease{
 return {async run(work){
  if(!locks)throw Error('backup capture lock unavailable');
  return locks.request(ownerLock(owner),{mode:'exclusive',ifAvailable:true},async ownerLease=>{
   if(!ownerLease)throw Error('close all workspace writer sessions before backup');
   return locks.request('todo-v3-session:'+canonical([owner,source.workspaceId,source.deviceId]),{mode:'exclusive',ifAvailable:true},async sessionLease=>{
    if(!sessionLease)throw Error('close older workspace sessions before backup');
    let active=true;try{return await work(async()=>{if(!active)throw Error('backup capture lease lost')})}finally{active=false}
   });
  });
 }};
}
