import {AlertCircle,LoaderCircle,ListTodo,Search,Sun,Trash2,Filter,Kanban} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
type Props={kind:'empty'|'loading'|'error';title:string;hint?:string;icon?:LucideIcon;onRetry?:()=>void;action?:string;onAction?:()=>void;disabled?:boolean};
export function WorkspaceState({kind,title,hint,icon,onRetry,action,onAction,disabled}:Props){
 const Icon=icon??(kind==='error'?AlertCircle:kind==='loading'?LoaderCircle:ListTodo);
 return <div className="v3-workspace-state" data-kind={kind} role={kind==='error'?'alert':kind==='loading'?'status':undefined}>
 <Icon size={kind==='empty'?36:16} aria-hidden="true"/>
 <div role={kind==='empty'?'status':undefined}><h3>{title}</h3>{hint&&<p>{hint}</p>}</div>
 {action&&onAction&&<button type="button" className="primary" disabled={disabled} onClick={onAction}>{action}</button>}
 {onRetry&&<button type="button" className="secondary compact" onClick={onRetry}>重新读取</button>}
 </div>;
}

type EmptyProps={disabled:boolean;today:boolean;list:boolean;trash:boolean;smart:boolean;filtered:boolean;completed:boolean;partial:boolean;
 clear:()=>void;all:()=>void;add?:()=>void;create?:()=>void};
export function TaskEmpty({disabled,today,list,trash,smart,filtered,completed,partial,clear,all,add,create}:EmptyProps){
 if(partial)return <WorkspaceState kind="empty" title="本页暂无匹配任务" hint="试试其他页面。"/>;
 if(trash)return <WorkspaceState kind="empty" icon={Trash2} title="回收站为空" hint="已删除任务将在这里显示。"/>;
 if(filtered||smart||completed)return <WorkspaceState kind="empty" disabled={disabled}
  icon={filtered?Search:smart?Filter:ListTodo} title={completed&&!filtered?'还没有已完成的任务':'本页暂无匹配任务'}
  hint={completed&&!filtered?'完成的任务会出现在这里。':'换个条件，或回到任务列表。'}
  action={filtered?'清除条件':'查看所有任务'} onAction={filtered?clear:all}/>;
 return <WorkspaceState kind="empty" disabled={disabled} icon={today?Sun:ListTodo}
  title={today?'今天没有待办':list?'清单里还没有待办':'暂无任务'}
  hint={create?'先建一份清单，再记下任务。':today?'给今天安排一件小事吧。':'记下下一件要做的事。'}
  action={create?'新建清单':'添加任务'} onAction={create??add}/>;
}

export function BoardEmpty({disabled,scoped,open}:{disabled:boolean;scoped:boolean;open:()=>void}){
 return <WorkspaceState kind="empty" icon={Kanban} title="看板上还没有任务" hint="在清单里添加任务，就能在这里跟进进度。"
  action={scoped?'打开清单':'查看所有任务'} onAction={open} disabled={disabled}/>;
}
