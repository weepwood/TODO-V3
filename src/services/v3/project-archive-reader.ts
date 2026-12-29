import {counter,uuid} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId} from '../../core/v3/contracts.ts';
import {validateProjectArchive,PROJECT_ARCHIVE_LIMIT} from '../../core/v3/project-archive.ts';
import type {ProjectArchive} from '../../core/v3/project-archive.ts';
import {get} from './record-json.ts';
import type {RecordTransaction} from './record-store.ts';
import type {WorkspaceRead,ReportMeta} from './workspace-read.ts';

export const projectArchiveKey=(id:EntityId)=>'project-archive:'+id;
export const readProjectArchives=async(t:RecordTransaction)=>{
 // Read small pages and retain only directory metadata; the requested
 // baseline is loaded by ID separately instead of retaining all bodies.
 const entries:({id:EntityId;kind:ProjectArchive['kind'];listId:EntityId;name:string;zone:string;capturedAt:string;taskCount:number})[]=[];
 let after:string|undefined;const baselines=new Set<EntityId>();
 for(;;){const records=await t.scan('project-archive:',4,after);
  for(const [k,raw] of records){const r:unknown=JSON.parse(raw);validateProjectArchive(r);if(k!==projectArchiveKey(r.id))throw Error('项目归档身份不一致');if(r.kind==='baseline'){if(baselines.has(r.listId))throw Error('项目基线重复');baselines.add(r.listId)}
   entries.push({id:r.id,kind:r.kind,listId:r.listId,name:r.name,zone:r.zone,capturedAt:r.capturedAt,taskCount:r.tasks.length});if(entries.length>PROJECT_ARCHIVE_LIMIT)throw Error('项目归档目录超出上限');
  }
  if(records.length<4)break;after=records.at(-1)![0];
 }
 return entries;
};

export function createProjectArchiveReader(read:WorkspaceRead,meta:(t:RecordTransaction)=>Promise<ReportMeta>){
 async function projectArchiveCatalog(version:Cursor){
  counter(version,'cursor');return read(async t=>{const m=await meta(t);if(m.viewVersion!==version)throw Error('view-changed');const rows=await readProjectArchives(t);
   return {viewVersion:version,pendingCount:m.pendingCount,rows:rows.sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt)||a.id.localeCompare(b.id))};
  });
 }
 async function readProjectArchive(id:EntityId,version:Cursor){
  uuid(id,'entity');counter(version,'cursor');return read(async t=>{if((await meta(t)).viewVersion!==version)throw Error('view-changed');const r=await get<unknown>(t,projectArchiveKey(id));validateProjectArchive(r);if(r.id!==id)throw Error('项目归档身份不一致');return r});
 }
 return {projectArchiveCatalog,readProjectArchive};
}
