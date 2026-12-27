import {canonical,counter,exact,instant} from '../../core/v3/contracts.ts';
import type {Cursor,EntityId,EntityRow} from '../../core/v3/contracts.ts';
import type {RecordTransaction} from './record-store.ts';
import {put} from './record-json.ts';

// Confirmed activity shares the caller's transaction and cursor. Never store field values.
const LIMIT=30;
const activityKey=(id:EntityId,cursor:Cursor)=>observedPrefix(id)+cursor.padStart(19,'0');
const observedFields=['title','notes','priority','listId','sectionId','parentId','tagIds','dependsOn','sortKey','start','deadline','durationMinutes','points','manualProgress','taskPeriod','executionHold','plan','stage','customStage','status','occurrence','completedAt','deletedAt'] as const;
type ObservedField=typeof observedFields[number]|'created';
type ObservedActivity={cursor:Cursor;revision:EntityRow['revision'];at:string;fields:ObservedField[]};
const observedPrefix=(id:EntityId)=>'observed-task:'+id+':';
export async function observeTaskChange(t:RecordTransaction,old:EntityRow|undefined,row:EntityRow,cursor:Cursor){
 const prefix=observedPrefix(row.id);
 if(row.kind==='task-tombstone'){for(const [k] of await t.scan(prefix,LIMIT+1))await t.remove(k);return}
 if(row.kind!=='task')return;
 const fields:ObservedField[]=old?.kind==='task'?observedFields.filter(f=>canonical(old[f]??null)!==canonical(row[f]??null)):['created'];
 if(!fields.length)return;
 // Only metadata; no duplicate historical title/notes or guessed actor. The
 // confirmed task's updatedAt is the authority's last-modified timestamp.
 const value:ObservedActivity={cursor,revision:row.revision,at:row.updatedAt,fields};
 await put(t,activityKey(row.id,cursor),value);
 const recent=await t.scan(prefix,LIMIT+1);
 for(const [k] of recent.slice(0,Math.max(0,recent.length-LIMIT)))await t.remove(k);
}
function readObserved(raw:string):ObservedActivity{
 const value=JSON.parse(raw);
 if(!exact(value,['cursor','revision','at','fields'])||!instant(value.at)||!Array.isArray(value.fields)||value.fields.length<1||value.fields.length>observedFields.length||new Set(value.fields).size!==value.fields.length||!value.fields.every(f=>f==='created'||observedFields.includes(f)))throw Error('invalid observed task activity');
 counter(value.cursor,'cursor');counter(value.revision,'revision');return value as ObservedActivity;
}

export async function readObservedActivity(t:RecordTransaction,id:EntityId,through:Cursor){
 const entries=await t.scan(observedPrefix(id),LIMIT);
 return entries.map(([key,raw])=>{
  const row=readObserved(raw);
  if(key!==activityKey(id,row.cursor)||BigInt(row.cursor)>BigInt(through)){
   throw Error('invalid observed task cursor');
  }
  return row;
 }).reverse();
}
