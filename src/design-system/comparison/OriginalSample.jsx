import React,{useState} from 'react';
import '../../app-styles.js';
import {ActionButton,Modal,Field} from '../../ui.jsx';
import {CheckInput,Switch,Segmented,SearchField} from '../Controls.jsx';
import {SmartSelect,SelectOption} from '../../components/SmartSelect.jsx';
import {Plus,Search} from 'lucide-react';
export default function Sample(){
 const [query,setQuery]=useState(''),[priority,setPriority]=useState('medium'),[enabled,setEnabled]=useState(true),[checked,setChecked]=useState(false),[mode,setMode]=useState('list'),[open,setOpen]=useState(false),[notice,setNotice]=useState('尚未执行操作');
 return <div className="lab-sample">
 <div className="lab-section"><p className="lab-label">按钮</p><div className="lab-row"><ActionButton variant="primary" icon={Plus} onClick={()=>setNotice('已新建示例任务')}>新建任务</ActionButton><ActionButton onClick={()=>setNotice('已取消')}>取消</ActionButton><ActionButton disabled>禁用</ActionButton></div></div>
 <div className="lab-section"><p className="lab-label">搜索输入</p><SearchField aria-label="搜索任务" value={query} onValueChange={setQuery} placeholder="搜索任务…"/></div>
 <div className="lab-section"><p className="lab-label">优先级</p><SmartSelect aria-label="优先级" value={priority} onValueChange={setPriority}>{[['low','低优先级'],['medium','中优先级'],['high','高优先级']].map(([v,l])=><SelectOption key={v} value={v}>{l}</SelectOption>)}</SmartSelect></div>
 <div className="lab-section"><p className="lab-label">布尔选择</p><div className="lab-row"><label><Switch aria-label="自动提醒" checked={enabled} onCheckedChange={setEnabled}/>自动提醒</label><label><CheckInput checked={checked} onChange={e=>setChecked(e.target.checked)}/>已完成</label></div></div>
 <div className="lab-section"><p className="lab-label">视图切换</p><Segmented label="视图切换" continuous value={mode} onValueChange={setMode} options={[{value:'list',label:'列表'},{value:'board',label:'看板'},{value:'matrix',label:'四象限'}]}/></div>
 <div className="lab-section"><p className="lab-label">弹窗</p><ActionButton onClick={()=>setOpen(true)}>打开弹窗</ActionButton></div>
 <Modal open={open} onClose={()=>setOpen(false)} title="新建任务" description="仅用于组件比较。"><div className="dialog-actions"><ActionButton onClick={()=>setOpen(false)}>取消</ActionButton><ActionButton variant="primary" onClick={()=>{setOpen(false);setNotice('已确认')}}>确认</ActionButton></div></Modal>
 <div className="lab-status" role="status">{notice}</div></div>
}
