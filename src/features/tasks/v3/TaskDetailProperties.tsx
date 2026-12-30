import type {ReactNode} from 'react';
import {AlertCircle,Check,Clock} from 'lucide-react';
import {EditableProperty} from '../../../components/EditableProperty.jsx';

type Props={
 studio:boolean;
 date:ReactNode;
 priority:ReactNode;
 list:ReactNode;
 schedule?:ReactNode;
 deadline?:ReactNode;
 reminder?:ReactNode;
 tags?:ReactNode;
};

// Keep the same editors across drawer and panel widths. The sortable layout
// owns its deadline, reminders and tags in the corresponding saved sections.
export function TaskDetailProperties({studio,date,priority,list,schedule,deadline,reminder,tags}:Props){
 return (
  <div className="v3-detail-quick v3-inspector-card" data-detail-section={studio?'properties':undefined} role="group" aria-label="任务快捷属性">
   {date}
   {priority}
   {studio?<><EditableProperty label="安排" value={null}>{schedule}</EditableProperty>
    {deadline}
    {reminder}
    <EditableProperty label="标签" value={null}>{tags}</EditableProperty>
   </>:list}
  </div>
 );
}

type SaveState={
 stale:boolean;waiting:boolean;busy:boolean;failed:boolean;dirty:boolean;
 validNotes:boolean;validDraft:boolean;autoSave:boolean;
};
function saveFeedback({stale,waiting,busy,failed,dirty,validNotes,validDraft,autoSave}:SaveState):[string,typeof Check]{
 if(stale)return ['版本已变化',AlertCircle];
 if(waiting||busy&&dirty)return ['正在保存…',Clock];
 if(failed)return ['保存失败，草稿已保留',AlertCircle];
 if(!dirty)return ['已保存到本机',Check];
 if(!validNotes)return ['请检查任务备注',AlertCircle];
 if(!validDraft)return ['请检查标题或积分',AlertCircle];
 return [autoSave?'等待自动保存…':'有未保存的修改',Clock];
}

export function TaskSaveStatus({state,sync,children}:{state:SaveState|null;sync?:string;children?:ReactNode}){
 const [label,Icon]=state?saveFeedback(state):['只读详情',null];
 return <div className="v3-edit-status" data-warning={Icon===AlertCircle||undefined}>
  <div className="v3-save-message">
   <span role={state?'status':undefined}>{Icon&&<Icon size={15} aria-hidden="true"/>}{label}</span>
   {sync&&<small>{sync}</small>}
  </div>
  {children}
 </div>;
}
