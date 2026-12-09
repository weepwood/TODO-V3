import type {ReactNode} from 'react';
import type {DialogPresentation} from './useRetainedDialog.ts';
import {useCallback,useEffect,useState} from 'react';
import {PagedOrganizationWorkbench} from '../../../components/OrganizationWorkbench.jsx';
import {ActionButton} from '../../../ui.jsx';
import {SharedDialog as Modal} from '../../../components/TypedDialog.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import type {Cursor,EntityId,TaskRow} from '../../../core/v3/contracts.ts';
import type {BrowseQuery} from '../../../core/v3/task-query.ts';
import type {TaskPageToken} from '../../../services/v3/repository.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readMoveCatalog} from './BulkPropertiesDialog.tsx';
import {bulkPropertyPlan} from './task-intents.ts';
type MoveFields={listId:EntityId;sectionId:EntityId|null};
type Props=DialogPresentation&{app:V3Application;version:Cursor;day:string;timeZone:string;blocked:boolean;onClose:()=>void;run:(work:()=>Promise<unknown>,success?:()=>void)=>Promise<boolean>;onSaved:()=>void};
export async function organizationPage(app:Pick<V3Application,'taskPage'>,version:Cursor,day:string,timeZone:string,source:string,text:string,token:TaskPageToken|null){
 const query:BrowseQuery={kind:'browse',view:'all',day,timeZone,text,priority:null,listId:source==='all'?null:source as EntityId,tagId:null};
 const page=await app.taskPage(query,50,token);
 if(page.status!=='ok'||page.viewVersion!==version)throw Error('工作空间已变化，请重新打开');
 return page;
}
export function OrganizationDialog({app,version,day,timeZone,blocked,onClose,run,onSaved,open,onExited,onPresented}:Props){
 const [catalog,setCatalog]=useState<Awaited<ReturnType<typeof readMoveCatalog>>|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{if(!open)return;const abort=new AbortController();setError('');void readMoveCatalog(app,version,abort.signal).then(c=>{if(!abort.signal.aborted)setCatalog(c)}).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:String(e))});return()=>abort.abort()},[app,version,open,retry]);
 const loadPage=useCallback((source:string,text:string,token:TaskPageToken|null)=>organizationPage(app,version,day,timeZone,source,text,token),[app,version,day,timeZone]);
 const plan=(tasks:TaskRow[],fields:MoveFields)=>{if(!catalog)throw Error('正在读取清单及分组');return bulkPropertyPlan(tasks,fields,catalog.lists,catalog.sections)};
 // The shared workbench always owns the same Modal instance, including
 // while the directory is loading. No loading-dialog -> workbench handoff.
 return <PagedOrganizationWorkbench data={{lists:(catalog?.lists??[]).map(l=>({...l,sections:catalog!.sections.filter(s=>s.kind==='section'&&s.listId===l.id)}))}} ready={!!catalog} loadingContent={<div className="organization-loading" aria-busy={!error}><p role={error?'alert':'status'}>{error||'正在读取清单及分组目录…'}</p>{error&&<ActionButton disabled={!open||blocked} icon={undefined} onClick={()=>setRetry(n=>n+1)}>重新读取</ActionButton>}</div>} open={open} blocked={blocked} loadPage={loadPage} preview={(tasks:TaskRow[],fields:MoveFields)=>plan(tasks,fields).rows} apply={(tasks:TaskRow[],expected:ReturnType<typeof plan>['rows'],fields:MoveFields)=>run(async()=>{if(!open||blocked)throw Error('view-changed');const current=plan(tasks,fields);if(!current.command||canonical(current.rows)!==canonical(expected))throw Error('批量预览已变化，请重新打开');await app.executeFromView(current.command,version)},onSaved)} render={(body:ReactNode,footer:ReactNode)=><Modal open={open} onExited={onExited} onPresented={onPresented} title="跨清单组织任务" className="professional-form-dialog organization-workbench-dialog" layout="structured" onClose={()=>{if(open)onClose()}} description="最多选择50项待办。跨页、切换来源或搜索时保留已选项，确认前显示归属变化，一次原子提交。">{body}{footer}</Modal>}/>;
}
