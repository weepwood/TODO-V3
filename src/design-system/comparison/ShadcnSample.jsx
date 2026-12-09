import React,{useState} from 'react';
import './shadcn/generated.css';
import {Button} from './shadcn/button';
import {Input} from './shadcn/input';
import {Switch} from './shadcn/switch';
import {Checkbox} from './shadcn/checkbox';
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from './shadcn/select';
import {ToggleGroup,ToggleGroupItem} from './shadcn/toggle-group';
import {Dialog,DialogTrigger,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter,DialogClose} from './shadcn/dialog';
import {Plus} from 'lucide-react';
export default function Sample(){
 const [notice,setNotice]=useState('尚未执行操作');
 return <div className="lab-sample">
 <div className="lab-section"><p className="lab-label">按钮</p><div className="lab-row"><Button onClick={()=>setNotice('已新建示例任务')}><Plus/>新建任务</Button><Button variant="outline" onClick={()=>setNotice('已取消')}>取消</Button><Button disabled>禁用</Button></div></div>
 <div className="lab-section"><p className="lab-label">搜索输入</p><Input aria-label="搜索任务" placeholder="搜索任务…"/></div>
 <div className="lab-section"><p className="lab-label">优先级</p><Select defaultValue="medium"><SelectTrigger aria-label="优先级" className="w-full"><SelectValue/></SelectTrigger><SelectContent>{[['low','低优先级'],['medium','中优先级'],['high','高优先级']].map(([v,l])=><SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
 <div className="lab-section"><p className="lab-label">布尔选择</p><div className="lab-row"><label><Switch aria-label="自动提醒" defaultChecked/>自动提醒</label><label><Checkbox/>已完成</label></div></div>
 <div className="lab-section"><p className="lab-label">视图切换</p><ToggleGroup aria-label="视图切换" type="single" defaultValue="list" variant="outline">{[['list','列表'],['board','看板'],['matrix','四象限']].map(([v,l])=><ToggleGroupItem key={v} value={v}>{l}</ToggleGroupItem>)}</ToggleGroup></div>
 <div className="lab-section"><p className="lab-label">弹窗</p><Dialog><DialogTrigger asChild><Button variant="outline">打开弹窗</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>新建任务</DialogTitle><DialogDescription>仅用于组件比较。</DialogDescription></DialogHeader><DialogFooter><DialogClose asChild><Button variant="outline">取消</Button></DialogClose><DialogClose asChild><Button onClick={()=>setNotice('已确认')}>确认</Button></DialogClose></DialogFooter></DialogContent></Dialog></div>
 <div className="lab-status" role="status">{notice}</div></div>
}
