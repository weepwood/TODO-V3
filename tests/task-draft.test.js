import test from 'node:test';
import assert from 'node:assert/strict';
import {draftFromTask,draftStatus,sameDraft,persistDraft} from '../src/features/tasks/v3/task-draft.ts';

const id='30000000-0000-4000-8000-000000000012',at='2026-12-05T00:00:00.000Z';
const task={id,kind:'task',revision:'7',status:'pending',title:'Plan',notes:'N'.repeat(100000),priority:1,points:3,manualProgress:50,
 start:{kind:'instant',timestamp:at},deadline:{kind:'date',date:'2026-12-25'},durationMinutes:25,
 listId:'30000000-0000-4000-8000-000000000001',createdAt:at,updatedAt:at,completedAt:null,deletedAt:null};
const initial=draftFromTask(task);
const renamed={...initial,fields:{...initial.fields,title:'Changed'}};
const moved={...initial,timing:{...initial.timing,start:{kind:'floating',dateTime:'2026-12-07T10:00'}}};
const command=async draft=>{
 const calls=[];
 const result=await persistDraft({async executeFromView(c,v){calls.push([c,v])}},draft,'19');
 assert.equal(calls.length,1);assert.equal(calls[0][1],'19');
 assert.equal(result.savedAgainst,'19');
 assert.equal(result.expected.revision,'8');
 assert.equal(result.expected.id,id);
 assert.equal(result.expected.notes,task.notes);
 return {c:calls[0][0],row:result.expected};
};

test('任务草稿保持命令类型，组合更改只提交一次且不重复提交未改的大备注',async()=>{
 assert.equal(draftStatus(initial).dirty,false);
 assert.equal(draftStatus({...initial,points:'003'}).dirty,false);
 assert.equal(await persistDraft({},initial,'19'),null);
 const fields=await command(renamed);
 assert.equal(fields.c.type,'task.edit');assert.deepEqual(fields.c.patch,{title:'Changed'});
 assert.equal(fields.row.title,'Changed');
 const timing=await command(moved);
 assert.equal(timing.c.type,'task.schedule');assert.deepEqual(timing.row.start,moved.timing.start);
 const points=await command({...initial,points:'-7'});
 assert.equal(points.c.type,'task.points');assert.equal(points.row.points,-7);
 const reset=await command({...initial,progress:null});
 assert.deepEqual(reset.c.patch,{manualProgress:null});
 assert.ok(!Object.hasOwn(reset.row,'manualProgress'));
 const combined=await command({...renamed,timing:moved.timing,progress:0,points:'0'});
 assert.equal(combined.c.type,'task.patch');
 assert.deepEqual(combined.c.patch,{title:'Changed',start:moved.timing.start,points:0,manualProgress:0});
 assert.equal(combined.row.manualProgress,0);
 assert.equal(combined.row.deadline.kind,'date');
 assert.equal(task.title,'Plan');
 assert.equal(task.manualProgress,50);
});

test('拒绝错误输入，失败记录按任务、版本和草稿内容比对',async()=>{
 for(const points of ['','-','1.2','100000','-100000','1e2']){
  const draft={...renamed,points};
  assert.equal(draftStatus(draft).valid,false);
  await assert.rejects(persistDraft({},draft,'19'),/积分/);
 }
 assert.equal(draftStatus({...initial,fields:{...initial.fields,title:'   '}}).valid,false);
 assert.ok(sameDraft(structuredClone(renamed),renamed));
 assert.ok(!sameDraft(initial,renamed));
 assert.ok(!sameDraft(renamed,{...renamed,base:{...task,revision:'8'}}));
 assert.ok(!sameDraft(renamed,{...renamed,base:{...task,id:'other'}}));
 assert.ok(!sameDraft(renamed,{...renamed,timing:moved.timing}));
 assert.ok(!sameDraft(renamed,{...renamed,fields:{...renamed.fields,notes:'Changed'}}));
});

test('只在目标任务仍一致时重试一次，时钟字段不决定任务版本',async()=>{
 const attempts=[];
 const app={
  async executeFromView(c,v){attempts.push([c,v]);if(v==='19')throw Error('view-changed')},
  async taskDetail(key){assert.equal(key,id);return {task:{...task,updatedAt:'2026-12-06T00:00:00.000Z'},viewVersion:'20'}},
 };
 const result=await persistDraft(app,renamed,'19');
 assert.equal(result.savedAgainst,'20');
 assert.deepEqual(attempts.map(a=>a[1]),['19','20']);
 assert.deepEqual(attempts[0][0],attempts[1][0]);
 for(const latest of [null,{...task,notes:'remote'},{...task,revision:'8'},{...task,points:4},{...task,status:'completed'}]){
  attempts.length=0;
  await assert.rejects(persistDraft({...app,taskDetail:async()=>latest&&{task:latest,viewVersion:'20'}},renamed,'19'),/view-changed/);
  assert.equal(attempts.length,1);
 }
 attempts.length=0;
 await assert.rejects(persistDraft({...app,async executeFromView(c,v){attempts.push(v);throw Error('view-changed')}},renamed,'19'),/view-changed/);
 assert.deepEqual(attempts,['19','20']);
 await assert.rejects(persistDraft({async executeFromView(){throw Error('write failed')}},renamed,'19'),/write failed/);
});

test('备注校验遵循十万 Unicode 标量上限，非法输入在构造命令前拒绝',async()=>{
 const draftWith=notes=>({...initial,fields:{...initial.fields,notes}});
 const text='🧠'.repeat(100000);
 const allowed=draftWith(text);
 assert.equal(draftStatus(allowed).valid,true);
 let saved;
 await persistDraft({async executeFromView(c){saved=c}},allowed,'19');
 assert.equal(saved.patch.notes===text,true);
 for(const bad of [text+'a','\0','中\ud800','\udfff','\ud800\ud800\udfff']){
  const draft=draftWith(bad);
  assert.equal(draftStatus(draft).validNotes,false);
  assert.equal(draftStatus(draft).valid,false);
  await assert.rejects(persistDraft({},draft,'19'),/请检查任务备注/);
 }
});
