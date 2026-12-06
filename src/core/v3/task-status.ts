import type {ListRow,StatusConfig,TaskRow,PendingStage} from './contracts.ts';
export type StatusOption={id:string;name:string;stage:PendingStage;color?:string};
export function invalidStatusBinding(row:TaskRow,config:StatusConfig|undefined){
 return !!row.customStage&&(row.customStage.listId!==row.listId||!config?.rows.some(r=>r.id===row.customStage?.id&&r.stage===(row.stage??'todo')));
}
export function statusOptions(list:ListRow):StatusOption[]{
 const c=list.statusConfig,rows=c?.rows??[],def=rows.find(r=>r.id===c?.defaultId);
 return [def??{id:'todo',name:'待处理',stage:'todo'},{id:'doing',name:'进行中',stage:'doing'},...rows.filter(r=>r!==def)];
}
export function effectiveStatus(row:TaskRow,list:ListRow):StatusOption|null{
 if(row.status!=='pending')return null;
 const options=statusOptions(list);
 return options.find(r=>r.id===row.customStage?.id&&!invalidStatusBinding(row,list.statusConfig))??options.find(r=>r.id===(row.stage==='doing'?'doing':list.statusConfig?.defaultId??'todo'))??options[0];
}
