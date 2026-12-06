import {canonical,counter,exact,instant,uuid,validateRow} from './contracts.ts';
import type {Cursor,WorkspaceId,EntityRow} from './contracts.ts';
import {businessKey} from './life-domain.ts';
import {relationshipError} from './task-domain.ts';
export const ARCHIVE_LIMIT=24*1024*1024,ARCHIVE_ROWS=100000;
export type ContentImage={workspaceId:WorkspaceId;cursor:Cursor;viewVersion:Cursor;pendingCount:number;rows:EntityRow[]};
export type ContentArchive={format:'todo-v3-content';version:1;createdAt:string;image:ContentImage;sha256:string};
const bytes=(value:string)=>new TextEncoder().encode(value);
async function digest(value:unknown){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(canonical(value)))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function validateContentImage(v:unknown):asserts v is ContentImage{
 if(!exact(v,['workspaceId','cursor','viewVersion','pendingCount','rows'])||!Number.isSafeInteger(v.pendingCount)||Number(v.pendingCount)<0||!Array.isArray(v.rows)||v.rows.length>ARCHIVE_ROWS)throw Error('无效 V3 内容归档');
 const space=uuid(v.workspaceId,'workspace');counter(v.cursor,'cursor');counter(v.viewVersion,'cursor');
 const ids=new Map<string,EntityRow>(),business=new Set<string>();
 for(const row of v.rows){validateRow(row,space);if(ids.has(row.id))throw Error('重复归档记录');ids.set(row.id,row);const key=businessKey(row);if(key){if(business.has(key))throw Error('重复业务记录');business.add(key)}}
 const visited=new Set<EntityRow['id']>();for(const row of ids.values()){const issue=relationshipError(row,id=>ids.get(id),visited);if(issue)throw Error('归档引用错误：'+issue)}
 // Occurrence predecessors are separate from ordinary dependency edges.
 const checked=new Set<string>();for(const r of ids.values()){if(r.kind!=='task'||r.occurrence?.mode!=='completion')continue;let row:EntityRow|undefined=r;const path=new Set<string>();while(row?.kind==='task'&&row.occurrence?.mode==='completion'&&!checked.has(row.id)){if(path.has(row.id))throw Error('归档重复实例循环');path.add(row.id);row=row.occurrence.previousId?ids.get(row.occurrence.previousId):undefined}for(const id of path)checked.add(id)}
}
export async function createContentArchive(image:ContentImage,createdAt:string):Promise<string>{
 validateContentImage(image);if(!instant(createdAt))throw Error('无效归档时间');
 const payload={format:'todo-v3-content' as const,version:1 as const,createdAt,image};
 const text=canonical({...payload,sha256:await digest(payload)});
 if(bytes(text).byteLength>ARCHIVE_LIMIT)throw Error('归档超过 24 MiB 安全上限，未导出部分数据');
 return text;
}
export async function inspectContentArchive(text:string):Promise<ContentArchive>{
 if(bytes(text).byteLength>ARCHIVE_LIMIT)throw Error('归档超过 24 MiB 安全上限');
 const v:unknown=JSON.parse(text);
 if(!exact(v,['format','version','createdAt','image','sha256'])||v.format!=='todo-v3-content'||v.version!==1||!instant(v.createdAt)||typeof v.sha256!=='string'||!/^[0-9a-f]{64}$/.test(v.sha256))throw Error('不支持此归档格式');
 validateContentImage(v.image);const {sha256,...payload}=v;
 if(await digest(payload)!==sha256)throw Error('归档 SHA-256 校验失败');
 return v as ContentArchive;
}
export function compareContent(current:ContentImage,incoming:ContentImage){
 if(current.workspaceId!==incoming.workspaceId)throw Error('不同工作空间不能按记录 ID 比较');
 const before=new Map(current.rows.map(r=>[r.id,r])),after=new Map(incoming.rows.map(r=>[r.id,r])),counts=new Map<string,{kind:string;added:number;removed:number;changed:number;unchanged:number}>();
 const count=(kind:string,key:'added'|'removed'|'changed'|'unchanged')=>{const c=counts.get(kind)??{kind,added:0,removed:0,changed:0,unchanged:0};c[key]++;counts.set(kind,c)};
 for(const [id,r] of before){const next=after.get(id);count(r.kind,!next?'removed':canonical(r)===canonical(next)?'unchanged':'changed')}
 for(const [id,r] of after)if(!before.has(id))count(r.kind,'added');
 return [...counts.values()].sort((a,b)=>a.kind.localeCompare(b.kind));
}
