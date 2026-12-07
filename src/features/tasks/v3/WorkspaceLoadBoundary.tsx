import {Component} from 'react';
import type {ReactNode} from 'react';
type Props={title:string;children:ReactNode;onBack:()=>void;fallback?:ReactNode};
// Isolate a failed optional module from navigation and the task editor.
// A failed dynamic import is cached by React; do not advertise a fake retry.
export class WorkspaceLoadBoundary extends Component<Props,{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  if(!this.state.failed)return this.props.children;
  if(this.props.fallback!==undefined)return this.props.fallback;
  return <section role="alert" className="v3-workspace-state" data-kind="error"><div><h3>{this.props.title}暂不可用</h3><p>可返回任务列表。请先保存其他编辑，再刷新页面重新加载。</p></div><button className="secondary" onClick={this.props.onBack}>返回任务列表</button></section>;
 }
}
