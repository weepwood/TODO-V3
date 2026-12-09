import React,{useState} from 'react';
import '@radix-ui/themes/styles.css';
import {Theme,Button,TextField,Select,Switch,Checkbox,SegmentedControl,Dialog,Flex} from '@radix-ui/themes';
import {Plus,Search} from 'lucide-react';
export default function Sample({dark}){
 const [notice,setNotice]=useState('尚未执行操作');
 return <Theme appearance={dark?'dark':'light'} accentColor="indigo" radius="medium" scaling="100%">
 <div className="lab-sample">
 <div className="lab-section"><p className="lab-label">按钮</p><div className="lab-row"><Button size="2" onClick={()=>setNotice('已新建示例任务')}><Plus size={16}/>新建任务</Button><Button size="2" variant="soft" onClick={()=>setNotice('已取消')}>取消</Button><Button size="2" disabled>禁用</Button></div></div>
 <div className="lab-section"><p className="lab-label">搜索输入</p><TextField.Root aria-label="搜索任务" placeholder="搜索任务…" size="2"><TextField.Slot><Search size={16}/></TextField.Slot></TextField.Root></div>
 <div className="lab-section"><p className="lab-label">优先级</p><Select.Root defaultValue="medium" size="2"><Select.Trigger aria-label="优先级"/><Select.Content>{[['low','低优先级'],['medium','中优先级'],['high','高优先级']].map(([v,l])=><Select.Item key={v} value={v}>{l}</Select.Item>)}</Select.Content></Select.Root></div>
 <div className="lab-section"><p className="lab-label">布尔选择</p><div className="lab-row"><label><Switch aria-label="自动提醒" defaultChecked/>自动提醒</label><label><Checkbox/>已完成</label></div></div>
 <div className="lab-section"><p className="lab-label">视图切换</p><SegmentedControl.Root aria-label="视图切换" defaultValue="list">{[['list','列表'],['board','看板'],['matrix','四象限']].map(([v,l])=><SegmentedControl.Item key={v} value={v}>{l}</SegmentedControl.Item>)}</SegmentedControl.Root></div>
 <div className="lab-section"><p className="lab-label">弹窗</p><Dialog.Root><Dialog.Trigger><Button variant="soft">打开弹窗</Button></Dialog.Trigger><Dialog.Content><Dialog.Title>新建任务</Dialog.Title><Dialog.Description>仅用于组件比较。</Dialog.Description><Flex gap="3" justify="end" mt="4"><Dialog.Close><Button variant="soft">取消</Button></Dialog.Close><Dialog.Close><Button onClick={()=>setNotice('已确认')}>确认</Button></Dialog.Close></Flex></Dialog.Content></Dialog.Root></div>
 <div className="lab-status" role="status">{notice}</div></div></Theme>
}
