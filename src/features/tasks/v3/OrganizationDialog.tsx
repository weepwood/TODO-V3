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
type Props={app:V3Application;version:Cursor;day:string;timeZone:string;blocked:boolean;onClose:()=>void;run:(work:()=>Promise<unknown>,success?:()=>void)=>Promise<boolean>;onSaved:()=>void};
export async function organizationPage(app:Pick<V3Application,'taskPage'>,version:Cursor,day:string,timeZone:string,source:string,text:string,token:TaskPageToken|null){
 const query:BrowseQuery={kind:'browse',view:'all',day,timeZone,text,priority:null,listId:source==='all'?null:source as EntityId,tagId:null};
 const page=await app.taskPage(query,50,token);
 if(page.status!=='ok'||page.viewVersion!==version)throw Error('工作空间已变化，请重新打开');
 return page;
}
export function OrganizationDialog({app,version,day,timeZone,blocked,onClose,run,onSaved}:Props){
 const [catalog,setCatalog]=useState<Awaited<ReturnType<typeof readMoveCatalog>>|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;void readMoveCatalog(app,version).then(c=>{if(live)setCatalog(c)}).catch(e=>{if(live)setError(e instanceof Error?e.message:String(e))});return()=>{live=false}},[app,version]);
 const loadPage=useCallback((source:string,text:string,token:TaskPageToken|null)=>organizationPage(app,version,day,timeZone,source,text,token),[app,version,day,timeZone]);
 if(!catalog)return <Modal open title="跨清单组织任务" className="professional-form-dialog" onClose={onClose} description="读取清单及分组目录。" onExited={undefined} onPresented={undefined} onCloseAutoFocus={undefined}><p role={error?'alert':'status'}>{error||'正在读取…'}</p><ActionButton icon={undefined} onClick={onClose}>关闭</ActionButton></Modal>;
 const plan=(tasks:TaskRow[],fields:MoveFields)=>bulkPropertyPlan(tasks,fields,catalog.lists,catalog.sections);
 return <PagedOrganizationWorkbench data={{lists:catalog.lists.map(l=>({...l,sections:catalog.sections.filter(s=>s.kind==='section'&&s.listId===l.id)}))}} blocked={blocked} onClose={onClose} loadPage={loadPage} preview={(tasks:TaskRow[],fields:MoveFields)=>plan(tasks,fields).rows} apply={(tasks:TaskRow[],expected:ReturnType<typeof plan>['rows'],fields:MoveFields)=>run(async()=>{if(blocked)throw Error('view-changed');const current=plan(tasks,fields);if(!current.command||canonical(current.rows)!==canonical(expected))throw Error('批量预览已变化，请重新打开');await app.executeFromView(current.command,version)},onSaved)}/>;
}
