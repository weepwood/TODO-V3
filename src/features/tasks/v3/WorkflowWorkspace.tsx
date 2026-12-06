import {useEffect,useMemo,useState} from 'react';
import {WorkflowRules} from '../../../components/WorkflowRules.jsx';
import type {WorkflowRule} from '../../../core/workflow.types.ts';
import type {WorkflowWorkspace as Model,WorkflowPreview} from '../../../core/v3/workflow.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Cursor,OperationId} from '../../../core/v3/contracts.ts';
import type {Run} from './TaskOrganization.tsx';
import {canonical} from '../../../core/v3/contracts.ts';
export function WorkflowWorkspace({app,version,busy,run,onClose,onDirty,today,timeZone}:{app:V3Application;version:Cursor|undefined;busy:boolean;run:Run;onClose:()=>void;onDirty:(dirty:boolean)=>void;today:string;timeZone:string}){
 const [model,setModel]=useState<Model|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const [clock,setClock]=useState({day:today,zone:timeZone});const {day,zone}=clock;
 useEffect(()=>{const update=()=>{const now=new Date(),day=String(now.getFullYear()).padStart(4,'0')+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');setClock({day,zone:Intl.DateTimeFormat().resolvedOptions().timeZone})};const timer=window.setInterval(update,30000);window.addEventListener('focus',update);return()=>{clearInterval(timer);window.removeEventListener('focus',update)}},[]);
 useEffect(()=>{
  if(version===undefined)return;let active=true;setError('');
  app.workflowWorkspace().then(next=>{if(active){if(next.viewVersion!==version)throw Error('view-changed');setModel(next)}}).catch(e=>{if(active)setError(String(e))});
  return()=>{active=false};
 },[app,version,attempt]);
 const preview=useMemo(()=>(rules:WorkflowRule[],fence:string,signal:AbortSignal)=>app.previewWorkflow(rules,day,zone,fence as Cursor,signal),[app,day,zone]);
 const locked=busy||version===undefined||model?.viewVersion!==version||!!error;
 if(!model)return <section className="workspace-surface" aria-label="任务工作流自动化"><p role={error?'alert':'status'}>{error||'正在读取自动化规则与执行记录…'}</p>{error&&<button className="secondary" onClick={()=>retry(n=>n+1)}>重试</button>}<button className="secondary" onClick={onClose}>返回</button></section>;
 return <>
 {error&&<p role="alert">{error}<button className="secondary" onClick={()=>retry(n=>n+1)}>重试</button></p>}
 <WorkflowRules state={model.state} data={{lists:model.lists,tags:model.tags}} today={day} localOnly={false} blocked={locked} error={undefined} page onDirtyChange={onDirty} onClose={onClose}
  v3={{version:locked?undefined:model.viewVersion,preview,logs:model.logs}}
  onSave={(rules:WorkflowRule[])=>run(()=>{if(locked)throw Error('view-changed');return app.saveWorkflow(rules,model.viewVersion)},()=>{setModel(m=>m?{...m,state:{...m.state,rules}}:m)})}
  onRun={(_rows:WorkflowPreview['rows'],rules:WorkflowRule[])=>{if(locked||canonical(rules)!==canonical(model.state.rules))return;void run(()=>app.executeWorkflow(rules,day,zone,model.viewVersion))}}
  onUndo={(id:string)=>{if(!locked)void run(()=>app.undoWorkflow(id as OperationId,model.viewVersion))}}/>
 </>;
}
