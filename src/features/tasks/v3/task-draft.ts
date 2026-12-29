import {canonical,nextCounter,pointsValue,validText,TASK_NOTES_LIMIT} from '../../../core/v3/contracts.ts';
import type {Command,Cursor,TaskFields,TaskRow,TaskTiming} from '../../../core/v3/contracts.ts';
import type {V3Application} from '../../../services/v3/web-session.ts';
import {editTask,patchTask,scheduleTask,taskEditFingerprint,taskFields,taskTiming} from './task-intents.ts';

export type TaskDraft={
 base:TaskRow;
 fields:TaskFields;
 timing:TaskTiming;
 points:string;
 progress:number|null;
};
type Writer=Pick<V3Application,'taskDetail'|'executeFromView'>;

export function draftFromTask(row:TaskRow):TaskDraft{
 return {base:row,fields:taskFields(row),timing:taskTiming(row),points:String(row.points),progress:row.manualProgress??null};
}

function sameFields(a:TaskFields,b:TaskFields){
 return a.title===b.title&&a.priority===b.priority&&a.notes===b.notes;
}
function sameTiming(a:TaskTiming,b:TaskTiming){
 return a===b||a.durationMinutes===b.durationMinutes&&
  (a.start===b.start||canonical(a.start)===canonical(b.start))&&
  (a.deadline===b.deadline||canonical(a.deadline)===canonical(b.deadline));
}

// Compare immutable draft snapshots directly. Re-entering a rejected value
// must not start a retry loop, and typing a title must not encode long notes.
export function sameDraft(a:TaskDraft,b:TaskDraft){
 return a===b||a.base.id===b.base.id&&a.base.revision===b.base.revision&&
  a.points===b.points&&a.progress===b.progress&&sameFields(a.fields,b.fields)&&sameTiming(a.timing,b.timing);
}

export type DraftConflict={
 changed:{title:boolean;notes:boolean;other:boolean};
 sameAsDraft:{title:boolean;notes:boolean};
};

// Revision and server-owned clocks identify the write attempt, while title and
// notes are the only fields this recovery flow lets the user merge. Keep the
// remaining domain facts visible to the caller so a concurrent priority,
// schedule, progress, or lifecycle change can be blocked explicitly.
function concurrentFacts(row:TaskRow){
 const {title,notes,revision,createdAt,updatedAt,completedAt,deletedAt,...facts}=row;
 return canonical(facts);
}

export function draftConflict(draft:TaskDraft,latest:TaskRow):DraftConflict{
 return {
  changed:{
   title:latest.title!==draft.base.title,
   notes:latest.notes!==draft.base.notes,
   other:concurrentFacts(latest)!==concurrentFacts(draft.base),
  },
  sameAsDraft:{title:latest.title===draft.fields.title,notes:latest.notes===draft.fields.notes},
 };
}

function mergeDraftField<T>(base:T,mine:T,latest:T,choice:'keep-mine'|'use-latest'){
 const mineChanged=mine!==base,latestChanged=latest!==base;
 if(!mineChanged)return latest;
 if(!latestChanged)return mine;
 if(mine===latest)return mine;
 return choice==='keep-mine'?mine:latest;
}

export function rebaseDraft(draft:TaskDraft,latest:TaskRow,choice:'keep-mine'|'use-latest'):TaskDraft{
 const fields={...draft.fields,
  title:mergeDraftField(draft.base.title,draft.fields.title,latest.title,choice),
  notes:mergeDraftField(draft.base.notes,draft.fields.notes,latest.notes,choice),
 };
 return {...draft,base:latest,fields};
}

export function draftStatus({base,fields,timing,points,progress}:TaskDraft,validNotes=validText(fields.notes,TASK_NOTES_LIMIT)){
 const validPoints=/^-?[0-9]+$/.test(points)&&pointsValue(Number(points));
 const changes={
  fields:!sameFields(fields,base),
  timing:!sameTiming(timing,base),
  points:!validPoints||Number(points)!==base.points,
  progress:progress!==(base.manualProgress??null),
 };
 const dirty=changes.fields||changes.timing||changes.points||changes.progress;
 return {dirty,changes,validPoints,validNotes,valid:validPoints&&validNotes&&validText(fields.title,1000,true)};
}

function draftCommand(draft:TaskDraft):Command|null{
 const {base,fields,timing,points,progress}=draft;
 const {changes,dirty,validPoints,validNotes,valid}=draftStatus(draft);
 if(!validPoints)throw Error('积分必须为 -99999 至 99999 的整数');
 if(!validNotes)throw Error('请检查任务备注');
 if(!valid)throw Error('请检查任务标题');
 if(!dirty)return null;
 // Keep single-purpose operations eligible for undo and incremental replay.
 if(!changes.progress&&Object.values(changes).filter(Boolean).length===1){
  if(changes.fields)return editTask(base,fields);
  if(changes.timing)return scheduleTask(base,timing);
  return {type:'task.points',id:base.id,baseRevision:base.revision,points:Number(points)};
 }
 return patchTask(base,fields,timing,Number(points),progress);
}

export async function persistDraft(app:Writer,draft:TaskDraft,version:Cursor){
 const command=draftCommand(draft);
 if(!command)return null;
 const {base,fields,timing,points,progress}=draft;
 let savedAgainst=version;
 try{await app.executeFromView(command,version)}
 catch(error){
  if(!(error instanceof Error)||error.message!=='view-changed')throw error;
  // A different task may have advanced the workspace. A conflicting
  // prediction can also have the same revision but different domain facts.
  const latest=await app.taskDetail(base.id);
  if(!latest||taskEditFingerprint(latest.task)!==taskEditFingerprint(base))throw error;
  savedAgainst=latest.viewVersion;
  await app.executeFromView(command,savedAgainst);
 }
 // Never adopt a newer remote task as if it were this write's result.
 const expected:TaskRow={...base,...fields,...timing,points:Number(points),revision:nextCounter(base.revision,'revision')};
 if(progress===null)delete expected.manualProgress;else expected.manualProgress=progress;
 return {expected,savedAgainst};
}
