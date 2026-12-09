import React,{useState} from 'react';
import '@mantine/core/styles.css';
import {MantineProvider,Button,TextInput,Select,Switch,Checkbox,SegmentedControl,Modal,Group} from '@mantine/core';
import {Plus,Search} from 'lucide-react';
export default function Sample({dark}){
 const [open,setOpen]=useState(false),[notice,setNotice]=useState('尚未执行操作');
 return <MantineProvider forceColorScheme={dark?'dark':'light'} theme={{primaryColor:'indigo',defaultRadius:'md'}}>
 <div className="lab-sample">
 <div className="lab-section"><p className="lab-label">按钮</p><div className="lab-row"><Button size="sm" leftSection={<Plus size={16}/>} onClick={()=>setNotice('已新建示例任务')}>新建任务</Button><Button size="sm" variant="light" onClick={()=>setNotice('已取消')}>取消</Button><Button size="sm" disabled>禁用</Button></div></div>
 <div className="lab-section"><p className="lab-label">搜索输入</p><TextInput aria-label="搜索任务" placeholder="搜索任务…" leftSection={<Search size={16}/>}/></div>
 <div className="lab-section"><p className="lab-label">优先级</p><Select aria-label="优先级" defaultValue="medium" allowDeselect={false} data={[{value:'low',label:'低优先级'},{value:'medium',label:'中优先级'},{value:'high',label:'高优先级'}]}/></div>
 <div className="lab-section"><p className="lab-label">布尔选择</p><div className="lab-row"><Switch label="自动提醒" defaultChecked/><Checkbox label="已完成"/></div></div>
 <div className="lab-section"><p className="lab-label">视图切换</p><SegmentedControl aria-label="视图切换" defaultValue="list" data={[{value:'list',label:'列表'},{value:'board',label:'看板'},{value:'matrix',label:'四象限'}]}/></div>
 <div className="lab-section"><p className="lab-label">弹窗</p><Button variant="light" onClick={()=>setOpen(true)}>打开弹窗</Button></div>
 <Modal opened={open} onClose={()=>setOpen(false)} title="新建任务" centered><p>仅用于组件比较。</p><Group justify="end" mt="md"><Button variant="light" onClick={()=>setOpen(false)}>取消</Button><Button onClick={()=>{setNotice('已确认');setOpen(false)}}>确认</Button></Group></Modal>
 <div className="lab-status" role="status">{notice}</div></div></MantineProvider>
}
