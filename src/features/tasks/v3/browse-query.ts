import type {EntityId} from '../../../core/v3/contracts.ts';
import type {BrowseQuery,TaskView} from '../../../core/v3/task-query.ts';
export function browseQuery(view:TaskView='all',text='',listId:EntityId|null=null):BrowseQuery{
 const n=new Date(),day=[n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-');
 return {kind:'browse',view,day,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,text,priority:null,listId,tagId:null};
}
