import type {TaskRecord} from './task-record.ts';
import type {WorkspaceBase,TaskCollection,WorkspaceCatalog} from './workspace.types.ts';
import type {ParsedTask} from './advanced.ts';
type CaptureWorkspace=TaskCollection&Pick<WorkspaceCatalog,'lists'>;
export interface CaptureRow {text:string;line:number;parsed:ParsedTask;error:string}
const bulkFields=['duration','deadline','priority','sectionId','listId'] as const;
type BulkField=typeof bulkFields[number];
export type BulkProperties=Partial<Pick<TaskRecord,BulkField>>;
type BulkRow={id:string;title:string;listId:string;before:Partial<Record<BulkField,TaskRecord[BulkField]|null>>};
import {sameRecord} from './record-equality.ts';
import {quickParse} from './advanced.ts';
import {taskFromCapture} from './task-defaults.ts';
import {migrateState} from './domain.js';
import {validDeadline} from './deadline.ts';
import {blockPatch} from './plan-block.ts';
export function previewCapture(text:string,today:string):CaptureRow[]{
 const lines=String(text).split(/\r?\n/).map((s,i)=>({text:s.trim(),line:i+1})).filter(r=>r.text);
 if(lines.length>100||text.length>50000)throw Error('每批最多100项、50000字符');
 return lines.map(r=>{const parsed=quickParse(r.text,today);return {...r,parsed,error:!parsed.title||parsed.title.length>500?'标题为空或超过500字符':''}});
}
export function captureBatch<W extends CaptureWorkspace>(data:W,rows:readonly CaptureRow[],listId:string,today:string,defaults?:unknown):W{
 const tasks=prepareCapture(data,rows,listId,today,defaults);return appendCapture(data,tasks);
}
export function prepareCapture(data:CaptureWorkspace,rows:readonly CaptureRow[],listId:string,today:string,defaults?:unknown):TaskRecord[]{
 const list=data.lists.find(l=>l.id===listId);
 if(!list||!rows.length||rows.length>100||rows.some(r=>r.error||!r.parsed?.title)||data.tasks.length+rows.length>100000)return [];
 return rows.map(r=>taskFromCapture({parsed:r.parsed,list,today,defaults}));
}
export function appendCapture<W extends CaptureWorkspace>(data:W,tasks:readonly TaskRecord[]):W{
 if(!tasks.length||tasks.length>100||data.tasks.length+tasks.length>100000)return data;
 const ids=new Set(data.tasks.map(t=>t.id));
 if(new Set(tasks.map(t=>t.id)).size!==tasks.length||tasks.some(t=>ids.has(t.id)||!data.lists.some(l=>l.id===t.listId&&(!t.sectionId||l.sections.some(s=>s.id===t.sectionId)))))return data;
 const next={...data,tasks:[...data.tasks,...tasks]};try{migrateState(next);return next}catch{return data}
}
const editable=(t:TaskRecord)=>t.status==='pending'&&!t.deletedAt;
export function previewBulkProperties(data:CaptureWorkspace,ids:readonly string[],fields:BulkProperties):BulkRow[]{
 const keys=Object.keys(fields).filter((k):k is BulkField=>bulkFields.some(v=>v===k));if(!keys.length||keys.length!==Object.keys(fields).length)return [];
 if('duration'in fields&&(typeof fields.duration!=='number'||!Number.isInteger(fields.duration)||fields.duration<1||fields.duration>1440)||'deadline'in fields&&!validDeadline(fields.deadline)||'priority'in fields&&!(fields.priority===0||fields.priority===1||fields.priority===2||fields.priority===3))return [];
 if('listId'in fields&&(!Object.hasOwn(fields,'sectionId')||!data.lists.some(l=>l.id===fields.listId)))return [];
 if(!Array.isArray(ids)||ids.length>100||new Set(ids).size!==ids.length)return [];
 const selected=new Set(ids);
 return data.tasks.filter(t=>selected.has(t.id)&&editable(t)&&blockPatch(t,fields)&&(!Object.hasOwn(fields,'sectionId')||fields.sectionId===null||data.lists.find(l=>l.id===(fields.listId??t.listId))?.sections.some(s=>s.id===fields.sectionId))).map(t=>({id:t.id,title:t.title,listId:t.listId,before:Object.fromEntries(keys.map(k=>[k,t[k]??null]))})).filter(r=>keys.some(k=>r.before[k]!==fields[k]));
}
export function applyBulkProperties<W extends CaptureWorkspace>(data:W,rows:readonly BulkRow[],fields:BulkProperties):W{
 if(!rows.length||JSON.stringify(previewBulkProperties(data,rows.map(r=>r.id),fields))!==JSON.stringify(rows))return data;
 const ids=new Set(rows.map(r=>r.id));return {...data,tasks:data.tasks.map(t=>ids.has(t.id)?{...t,...fields}:t)};
}
export function reorderChecklist<T extends {id:string}>(items:T[],id:string,delta:-1|1):T[]{
 const a=items.findIndex(x=>x.id===id),b=a+delta;if(a<0||![-1,1].includes(delta)||b<0||b>=items.length)return items;
 const next=items.slice();[next[a],next[b]]=[next[b],next[a]];return next;
}
export function workspaceDiff(current:Partial<WorkspaceBase>,incoming:Partial<WorkspaceBase>){
 const fields=['tasks','lists','tags','habits','sessions','templates','calendarEvents'] as const;
 return fields.map(key=>{const a=new Map((current[key]||[]).map(x=>[x.id,x])),b=new Map((incoming[key]||[]).map(x=>[x.id,x]));let added=0,removed=0,changed=0;for(const [id,row] of b){if(!a.has(id))added++;else if(!sameRecord(a.get(id),row))changed++}for(const id of a.keys())if(!b.has(id))removed++;return {key,added,removed,changed,unchanged:b.size-added-changed}});
}

export {noteDraftKey,readNoteDraft,saveNoteDraft,type NoteDraft} from './note-draft.ts';
