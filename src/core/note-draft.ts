import {validText,unicodeLength} from './text-validation.ts';

// Only callers that supply the V3 limit opt into scalar counting.
// Existing draft readers retain their original UTF-16 limits.
export function noteTextIssue(text:string,maxLength?:number){
 if(maxLength===undefined)return text.length<=50000?'':'备注最多可输入 50000 个字符';
 if(validText(text,maxLength))return '';
 return unicodeLength(text)>maxLength?'备注最多可输入 '+maxLength+' 个字符':'备注中包含无效字符';
}

// Explicitly retained local draft. A stale draft can be copied but never applied.
export interface NoteDraft {base:string;text:string;at:string}
export const noteDraftKey=(id:string)=>'todo-note-draft-v1:'+encodeURIComponent(id);

function validRow(value:unknown,maxLength?:number):value is NoteDraft{
 if(!value||typeof value!=='object')return false;
 const row=value as Partial<NoteDraft>;
 return typeof row.base==='string'&&!noteTextIssue(row.base,maxLength)&&typeof row.text==='string'&&!noteTextIssue(row.text,maxLength)
  &&typeof row.at==='string'&&Number.isFinite(Date.parse(row.at));
}

export function parseNoteDraft(raw:string|null,maxLength?:number):NoteDraft|null{
 if(raw===null)return null;
 const row:unknown=JSON.parse(raw);
 if(!validRow(row,maxLength))throw Error('草稿记录无效，原记录保留');
 return row;
}
export function createNoteDraft(base:string,text:string,at:string,maxLength?:number):NoteDraft{
 const row={base,text,at};
 if(!validRow(row,maxLength))throw Error('草稿超出保存范围');
 return row;
}

export function readNoteDraft(storage:Pick<Storage,'getItem'>,id:string,maxLength?:number){
 return parseNoteDraft(storage.getItem(noteDraftKey(id)),maxLength);
}
export function saveNoteDraft(storage:Pick<Storage,'setItem'>,id:string,base:string,text:string,at:string,maxLength?:number){
 const row=createNoteDraft(base,text,at,maxLength);
 storage.setItem(noteDraftKey(id),JSON.stringify(row));
 return row;
}
