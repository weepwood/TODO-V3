import type {Cursor} from '../../core/v3/contracts.ts';
import type {RecordTransaction} from './record-store.ts';

export type WorkspaceRead=<T>(fn:(t:RecordTransaction)=>Promise<T>)=>Promise<T>;
export type ViewMeta=(t:RecordTransaction)=>Promise<{viewVersion:Cursor}>;

// Wrap only the scoped read supplied by the repository. An in-flight storage
// operation can finish, but cancellation prevents the next one and publication.
export function withReadSignal(read:WorkspaceRead,signal?:AbortSignal):WorkspaceRead{
 if(!signal)return read;
 return async fn=>{
  signal.throwIfAborted();
  const result=await read(async t=>{
   signal.throwIfAborted();
   return fn({...t,
    async get(key){
     signal.throwIfAborted();
     const value=await t.get(key);
     signal.throwIfAborted();
     return value;
    },
    async scan(prefix,limit,after){
     signal.throwIfAborted();
     const rows=await t.scan(prefix,limit,after);
     signal.throwIfAborted();
     return rows;
    }
   });
  });
  signal.throwIfAborted();
  return result;
 };
}
