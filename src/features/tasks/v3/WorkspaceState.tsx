import {AlertCircle,LoaderCircle,ListTodo} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
type Props={kind:'empty'|'loading'|'error';title:string;hint?:string;icon?:LucideIcon;onRetry?:()=>void};
export function WorkspaceState({kind,title,hint,icon,onRetry}:Props){
 const Icon=icon??(kind==='error'?AlertCircle:kind==='loading'?LoaderCircle:ListTodo);
 return <div className="v3-workspace-state" data-kind={kind} role={kind==='error'?'alert':kind==='loading'?'status':undefined}>
 <Icon size={kind==='empty'?26:16} aria-hidden="true"/>
 <div><h3>{title}</h3>{hint&&<p>{hint}</p>}</div>
 {onRetry&&<button type="button" className="secondary compact" onClick={onRetry}>重新读取</button>}
 </div>;
}
