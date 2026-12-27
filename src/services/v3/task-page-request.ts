import type {Cursor,EntityId} from '../../core/v3/contracts.ts';
import type {TaskPageQuery} from '../../core/v3/task-query.ts';

export type TaskPageToken={viewVersion:Cursor;anchor:EntityId;query:TaskPageQuery};
type PageArgs=[TaskPageQuery|null,unknown?,(TaskPageToken|null)?,...unknown[]];

// The five page readers share a query and an optional continuation. Copy
// them and optional list exclusions before queueing. Keep AbortSignal live.
export function snapshotPageArgs<A extends PageArgs>(args:A):A{
 const snapshot=[...args] as A;
 snapshot[0]=structuredClone(args[0]);
 if(args.length>2)snapshot[2]=structuredClone(args[2]);
 for(let i=3;i<args.length;i++)if(Array.isArray(args[i]))snapshot[i]=structuredClone(args[i]);
 return snapshot;
}

export function pageRequest<A extends PageArgs,T>(read:(...args:A)=>Promise<T>){
 return async(...args:A)=>read(...snapshotPageArgs(args));
}
