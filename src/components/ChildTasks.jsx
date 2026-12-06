import React,{useState} from 'react';
import {Plus} from 'lucide-react';
export function ChildTasks({task,children,select,addChild,locked,asyncCreate=false}){
 const [child,setChild]=useState('');
 return <div className="inspector-child-tasks">
 {children.map(t=><button type="button" key={t.id} className="relation-row inspector-child-row" onClick={()=>select(t.id)}><span>{t.parentId===task.id?'↳':'　↳'} {t.title}</span><small>{t.status==='completed'?'已完成':t.status==='skipped'?'已跳过':'待办'}</small></button>)}
 {!children.length&&locked&&<p className="muted small inspector-empty">暂无子任务</p>}
 {!locked&&<form className="check-add" onSubmit={e=>{e.preventDefault();if(child.trim()){const value=child.trim();if(asyncCreate)Promise.resolve(addChild(value)).then(ok=>{if(ok)setChild(current=>current.trim()===value?'':current)});else{addChild(value);setChild('')}}}}><Plus size={14}/><input aria-label="新建子任务" placeholder="新建子任务" value={child} onChange={e=>setChild(e.target.value)}/></form>}
 </div>
}
