// Explicitly retained local draft. A stale draft can be copied but never applied.
export interface NoteDraft {base:string;text:string;at:string}
export const noteDraftKey=(id:string)=>'todo-note-draft-v1:'+encodeURIComponent(id);

function validRow(value:unknown):value is NoteDraft{
 if(!value||typeof value!=='object')return false;
 const row=value as Partial<NoteDraft>;
 return typeof row.base==='string'&&row.base.length<=50000&&typeof row.text==='string'&&row.text.length<=50000
  &&typeof row.at==='string'&&Number.isFinite(Date.parse(row.at));
}

export function parseNoteDraft(raw:string|null):NoteDraft|null{
 if(raw===null)return null;
 const row:unknown=JSON.parse(raw);
 if(!validRow(row))throw Error('草稿记录无效，原记录保留');
 return row;
}
export function createNoteDraft(base:string,text:string,at:string):NoteDraft{
 const row={base,text,at};
 if(!validRow(row))throw Error('草稿超出保存范围');
 return row;
}

export function readNoteDraft(storage:Pick<Storage,'getItem'>,id:string){
 return parseNoteDraft(storage.getItem(noteDraftKey(id)));
}
export function saveNoteDraft(storage:Pick<Storage,'setItem'>,id:string,base:string,text:string,at:string){
 const row=createNoteDraft(base,text,at);
 storage.setItem(noteDraftKey(id),JSON.stringify(row));
 return row;
}
