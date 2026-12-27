import type {DialogPresentation} from './useRetainedDialog.ts';
import {useEffect,useState} from 'react';
import {BulkProperties} from '../../../components/ProfessionalCapture.jsx';
import {canonical} from '../../../core/v3/contracts.ts';
import type {Cursor,TaskRow} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {readMoveCatalog} from './move-catalog.ts';
import {bulkPropertyPlan} from './task-intents.ts';
import type {BulkPropertyFields} from './task-intents.ts';

export type BulkSelection={tasks:TaskRow[];version:Cursor};
type Props=DialogPresentation&{app:V3Application;selection:BulkSelection;blocked:boolean;onClose:()=>void;run:(work:()=>Promise<unknown>,success?:()=>void)=>Promise<boolean>;onSaved:()=>void};
export function BulkPropertiesDialog({app,selection,blocked,onClose,run,onSaved,open,onExited,onPresented}:Props){
 const [catalog,setCatalog]=useState<Awaited<ReturnType<typeof readMoveCatalog>>|null>(null),[error,setError]=useState('');
 useEffect(()=>{if(!open)return;const abort=new AbortController();void readMoveCatalog(app,selection.version,abort.signal).then(c=>{if(!abort.signal.aborted)setCatalog(c)}).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:String(e))});return()=>abort.abort()},[app,selection.version,open]);
 const plan=(fields:BulkPropertyFields)=>{if(error)throw Error(error);if(!catalog)throw Error('正在读取清单及分组');return bulkPropertyPlan(selection.tasks,fields,catalog.lists,catalog.sections)};
 const lists=(catalog?.lists??[]).map(l=>({...l,sections:catalog!.sections.filter(s=>s.kind==='section'&&s.listId===l.id)}));
 return <BulkProperties open={open} data={{lists,tasks:[]}} ids={selection.tasks.map(t=>t.id)} blocked={blocked||!catalog||!!error} onClose={onClose} onApply={undefined} onExited={onExited} onPresented={onPresented} v3={{defaultList:selection.tasks[0].listId,preview:(fields:BulkPropertyFields)=>plan(fields).rows,apply:(expected:ReturnType<typeof plan>['rows'],fields:BulkPropertyFields)=>run(async()=>{if(!open||blocked)throw Error('view-changed');const current=plan(fields);if(!current.command||canonical(current.rows)!==canonical(expected))throw Error('批量预览已变化，请重新打开');await app.executeFromView(current.command,selection.version)},onSaved)}}/>;
}
