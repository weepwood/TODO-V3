import test from 'node:test';
import assert from 'node:assert/strict';
import {nextActions} from '../src/core/v3/next-action.ts';
import {rowScheduleCommand,scheduleUndoReceipt,undoRowSchedule} from '../src/features/tasks/v3/row-presentation.ts';
import type {TaskRow} from '../src/core/v3/contracts.ts';
const id=(n:number)=>('30000000-0000-4000-8000-'+String(n).padStart(12,'0')) as TaskRow['id'];
const base={kind:'task',id:id(2),workspaceId:id(1),revision:'1',listId:id(1),sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',start:{kind:'date',date:'2026-12-09'},deadline:null,durationMinutes:30,points:0,occurrence:null,title:'task',notes:'',priority:0,status:'pending',completedAt:null,deletedAt:null,createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z'} as TaskRow;
const task=(n:number,patch:Partial<TaskRow>={})=>({...base,id:id(n),...patch});
test('next action excludes history and future tasks and never ranks blocked tasks as ready',()=>{
 const rows=[{task:task(2),blockers:[]},{task:task(3,{dependsOn:[id(9)],priority:3}),blockers:[id(9)]},{task:task(4,{start:{kind:'date',date:'2026-12-10'}}),blockers:[]},{task:task(5,{status:'completed'}),blockers:[]},{task:task(6,{start:null}),blockers:[]},{task:task(7,{durationMinutes:120,priority:3}),blockers:[]},{task:task(8,{stage:'doing'}),blockers:[]}];
 const result=nextActions(rows,'2026-12-09','Asia/Tokyo',60);
 assert.deepEqual(result.filter(r=>r.group==='ready'&&r.fits).map(r=>r.task.id),[id(8),id(2)]);
 assert.equal(result.find(r=>r.task.id===id(3))?.group,'blocked');
 assert.equal(result.find(r=>r.task.id===id(6))?.group,'backlog');
 assert.equal(result.find(r=>r.task.id===id(7))?.fits,false);
 assert.equal(result.length,5);
 assert.throws(()=>nextActions(rows,'2026-12-09','Asia/Tokyo',0));
});
test('schedule compensation preserves exact timing and rejects changed task or revision',()=>{
 const original=task(2,{start:{kind:'floating',dateTime:'2026-12-09T14:30'},deadline:{kind:'date',date:'2026-12-15'},points:5});
 const command=rowScheduleCommand(original,'2026-12-10');
 assert.ok(command?.type==='task.schedule');
 const receipt=scheduleUndoReceipt(original,command);
 const after={...original,start:command.start,revision:'2' as TaskRow['revision']};
 assert.deepEqual(undoRowSchedule(receipt,after),{type:'task.schedule',id:original.id,baseRevision:'2',start:original.start,deadline:original.deadline,durationMinutes:original.durationMinutes});
 assert.throws(()=>undoRowSchedule(receipt,{...after,title:'later change'}),/不能安全撤销/);
 assert.throws(()=>undoRowSchedule(receipt,{...after,revision:'3' as TaskRow['revision']}),/不能安全撤销/);
 assert.throws(()=>rowScheduleCommand({...original,plan:{minutes:30,segments:[],locked:true}},'2026-12-10'));
});

test('waiting follows up without silently releasing; snoozed tasks resurface without changing dates',()=>{
 const rows=[
  {task:task(2,{executionHold:{kind:'waiting',date:'2026-12-09',reason:'reply'}}),blockers:[]},
  {task:task(3,{executionHold:{kind:'waiting',date:'2026-12-10',reason:'reply'}}),blockers:[]},
  {task:task(4,{executionHold:{kind:'snoozed',date:'2026-12-10',reason:''}}),blockers:[]},
  {task:task(5,{start:null,executionHold:{kind:'snoozed',date:'2026-12-09',reason:''}}),blockers:[]},
  {task:task(6,{start:{kind:'date',date:'2026-12-11'},executionHold:{kind:'snoozed',date:'2026-12-09',reason:''}}),blockers:[]},
  {task:task(7,{executionHold:{kind:'snoozed',date:'2026-12-09',reason:''}}),blockers:[id(9)]}
 ];
 const before=structuredClone(rows);
 const groups=(day:string)=>Object.fromEntries(nextActions(rows,day,'Asia/Tokyo',60).map(r=>[r.task.id,r.group]));
 assert.deepEqual(groups('2026-12-09'),{[id(2)]:'followup',[id(3)]:'waiting',[id(4)]:'snoozed',[id(5)]:'ready',[id(7)]:'blocked'});
 assert.equal(groups('2026-12-10')[id(2)],'followup');assert.equal(groups('2026-12-10')[id(4)],'ready');
 assert.deepEqual(rows,before);
});
