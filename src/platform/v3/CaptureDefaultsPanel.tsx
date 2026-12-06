import {useEffect,useState} from 'react';
import type {ComponentType} from 'react';
import type {ListRow,EntityId} from '../../core/v3/contracts.ts';
import type {V3Application} from '../../services/v3/web-session.ts';
import type {UiPreferences} from '../../features/tasks/v3/ui-preferences.ts';
import {readCaptureDefaults,saveCaptureDefaults} from '../../features/tasks/v3/task-defaults.ts';
import {ListDefaults} from '../../components/ListDefaults.jsx';
const Original=ListDefaults as unknown as ComponentType<Record<string,unknown>>;
export function CaptureDefaultsPanel({app,storage}:{app:V3Application;storage:UiPreferences}){
 const [lists,setLists]=useState<ListRow[]>([]),[more,setMore]=useState(false),[config,setConfig]=useState(()=>readCaptureDefaults(storage)),[error,setError]=useState('');
 useEffect(()=>{let active=true;app.listCatalog('list',101).then(rows=>{if(active){setLists(rows.filter((r):r is ListRow=>r.kind==='list').slice(0,100));setMore(rows.length>100)}}).catch(e=>{if(active)setError(String(e))});return()=>{active=false}},[app]);
 return <>{error&&<p role="alert">{error}</p>}{more&&<p className="muted small">当前显示前100个清单；更多清单配置尚未接入。</p>}<Original basicOnly lists={lists} viewPrefs={{taskDefaults:config,setTaskDefaults:(id:EntityId,value:unknown)=>{try{setConfig(saveCaptureDefaults(storage,id,value));setError('')}catch(e){setError(String(e))}}}}/>{!lists.length&&<p>没有已读取的清单。</p>}<p className="muted small">默认提醒和分组尚未接入 V3；配置仅保存在当前账号的本机，不同步。</p></>;
}
