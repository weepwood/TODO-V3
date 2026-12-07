import {counter,exact,uuid,validateRow} from '../../core/v3/contracts.ts';
import type {Bootstrap,Cursor,EntityId,EntityRow,WorkspaceId} from '../../core/v3/contracts.ts';
import {SYNC_SNAPSHOT_BYTES,jsonBytes} from '../../core/v3/sync-budget.ts';
import type {SnapshotManifest,SnapshotPage} from './transport.ts';
export type SnapshotProgress=SnapshotManifest&{count:number;bytes:number;afterId:EntityId|null;complete:boolean};
export interface SnapshotTarget{
 bootstrap(image:Bootstrap):Promise<void>;
 snapshotProgress():Promise<SnapshotProgress|null>;
 beginSnapshot(manifest:SnapshotManifest):Promise<SnapshotProgress>;
 appendSnapshot(expected:SnapshotProgress,page:SnapshotPage):Promise<SnapshotProgress>;
 discardSnapshot(expected:SnapshotProgress):Promise<void>;
 publishSnapshot(expected:SnapshotProgress):Promise<void>;
}
export function checkSnapshotManifest(m:unknown,space:WorkspaceId,minimum:Cursor):asserts m is SnapshotManifest{
 if(!exact(m,['workspaceId','snapshotId','cursor','total'])||m.workspaceId!==space||BigInt(counter(m.cursor,'cursor'))<BigInt(minimum)||typeof m.total!=='number'||!Number.isInteger(m.total)||m.total<0||m.total>100000)throw Error('invalid snapshot manifest');
 uuid(m.snapshotId,'snapshot');
}
export function checkSnapshotProgress(p:unknown,space:WorkspaceId):asserts p is SnapshotProgress{
 if(!exact(p,['workspaceId','snapshotId','cursor','total','count','bytes','afterId','complete']))throw Error('invalid snapshot progress');
 checkSnapshotManifest({workspaceId:p.workspaceId,snapshotId:p.snapshotId,cursor:p.cursor,total:p.total},space,counter('0','cursor'));
 const {count,bytes,afterId,complete}=p;
 if(typeof count!=='number'||!Number.isInteger(count)||count<0||count>(p.total as number)||typeof bytes!=='number'||!Number.isSafeInteger(bytes)||bytes<0||bytes>SYNC_SNAPSHOT_BYTES||typeof complete!=='boolean'||(count===0)!==(afterId===null)||(count===0)!==(bytes===0)||complete&&count!==p.total||!complete&&count===p.total&&count!==0)throw Error('invalid snapshot progress');
 if(afterId!==null)uuid(afterId,'entity');
}
export function advanceSnapshot(p:SnapshotProgress,page:SnapshotPage):SnapshotProgress{
 if(!exact(page,['status','workspaceId','snapshotId','cursor','total','rows','next'])||page.status!=='ok'||page.workspaceId!==p.workspaceId||page.snapshotId!==p.snapshotId||page.cursor!==p.cursor||page.total!==p.total||!Array.isArray(page.rows)||page.rows.length>100||p.count+page.rows.length>p.total)throw Error('invalid snapshot page');
 let afterId=p.afterId,bytes=p.bytes;const count=p.count+page.rows.length;
 for(const row of page.rows){
  validateRow(row,p.workspaceId);if(afterId!==null&&row.id<=afterId)throw Error('snapshot order mismatch');
  bytes+=jsonBytes(row)+2;if(bytes>SYNC_SNAPSHOT_BYTES)throw Error('snapshot byte budget exceeded');
  afterId=row.id;
 }
 if(page.next===null?count!==p.total:!page.rows.length||count>=p.total||uuid(page.next,'entity')!==afterId)throw Error('invalid snapshot continuation');
 return {...p,count,bytes,afterId,complete:page.next===null};
}
export const snapshotRows='snapshot-stage:row:';
export const snapshotMeta='snapshot-stage:meta';
