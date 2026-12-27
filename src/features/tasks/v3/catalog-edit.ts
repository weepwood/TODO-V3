import type {CatalogRow,Command,Cursor,EntityId,ListAppearance,ListRow,TransactionMember} from '../../../core/v3/contracts.ts';
import {newEntityId} from './task-intents.ts';

export type CatalogDialog={
 kind:'list'|'folder'|'tag'|'section';
 listId?:EntityId;
 mode:'create'|'rename'|'move'|'appearance';
 row?:ListRow|CatalogRow;
 version:Cursor;
};
export type CatalogInput={name:string;folder:EntityId|null;appearance?:ListAppearance|null;firstTask:string};
type CatalogEdit={
 version:Cursor;
 commands:[Command]|[TransactionMember,TransactionMember];
 destination?:{listId:EntityId;taskId?:EntityId};
};

// Capture the opening version and the target IDs together. A first task must
// commit with its list, and navigation must use exactly the committed IDs.
export function planCatalogEdit(dialog:CatalogDialog,input:CatalogInput):CatalogEdit{
 const {kind,row,mode,version,listId}=dialog;
 const {name,folder,appearance,firstTask}=input;
 const single=(command:Command):CatalogEdit=>({version,commands:[command]});
 if(mode==='create'){
  const id=newEntityId();
  if(kind==='list'){
   const create={type:'list.create' as const,id,name,...(appearance?{appearance}:{})};
   if(!firstTask)return {...single(create),destination:{listId:id}};
   const taskId=newEntityId();
   return {version,commands:[create,{type:'task.create',id:taskId,listId:id,title:firstTask,notes:'',priority:0}],destination:{listId:id,taskId}};
  }
  if(kind==='section'){
   if(!listId)throw Error('invalid catalog action');
   return single({type:'section.create',id,listId,name});
  }
  return single({type:kind==='folder'?'folder.create':'tag.create',id,name,...(appearance?{color:appearance.color}:{})});
 }
 if(!row||kind!==row.kind)throw Error('invalid catalog action');
 const target={id:row.id,baseRevision:row.revision};
 if(mode==='rename')return single({type:'catalog.rename',...target,name});
 if(mode==='move'&&row.kind==='list')return single({type:'list.organize',...target,folderId:folder});
 if(mode==='appearance'){
  if(row.kind==='list')return single({type:'list.appearance',...target,appearance:appearance??null});
  if(row.kind==='folder'||row.kind==='tag')return single({type:'catalog.color',...target,color:appearance?.color??null});
 }
 throw Error('invalid catalog action');
}
