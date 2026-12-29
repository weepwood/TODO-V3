import test from 'node:test';
import assert from 'node:assert/strict';
import {draftFromTask,draftStatus,sameDraft,persistDraft,draftConflict,rebaseDraft} from '../src/features/tasks/v3/task-draft.ts';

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

test('任务详情冲突只允许标题备注重基，其他并发字段明确阻止',()=>{
 const latest={...task,revision:'8',notes:'另一处备注',updatedAt:'2026-12-06T00:00:00.000Z'};
 const conflict=draftConflict(renamed,latest);
 assert.deepEqual(conflict.changed,{title:false,notes:true,other:false});
 assert.deepEqual(conflict.sameAsDraft,{title:false,notes:false});
 const kept=rebaseDraft(renamed,latest,'keep-mine');
 assert.equal(kept.base.revision,'8');
 assert.equal(kept.fields.title,'Changed');
 assert.equal(kept.fields.notes,latest.notes);
 const adopted=rebaseDraft(renamed,latest,'use-latest');
 assert.equal(adopted.fields.title,renamed.fields.title);
 assert.equal(adopted.fields.notes,latest.notes);

 const remotePriority={...task,revision:'8',priority:3};
 assert.deepEqual(draftConflict(renamed,remotePriority).changed,{title:false,notes:false,other:true});
});

test('三方合并镜像场景中仅我改备注时两种选择都保留我的备注和最新版标题',()=>{
 const mine={...initial,fields:{...initial.fields,notes:'我的备注'}};
 const latest={...task,revision:'8',title:'远端标题'};
 const conflict=draftConflict(mine,latest);
 assert.deepEqual(conflict.changed,{title:true,notes:false,other:false});
 for(const choice of ['keep-mine','use-latest']){
  const merged=rebaseDraft(mine,latest,choice);
  assert.equal(merged.fields.title,latest.title);
  assert.equal(merged.fields.notes,mine.fields.notes);
 }
});

test('三方合并两边都改同一字段时按选择取对应版本',()=>{
 const mine={...initial,fields:{...initial.fields,title:'我的标题',notes:'我的备注'}};
 const latest={...task,revision:'8',title:'远端标题',notes:'远端备注'};
 const kept=rebaseDraft(mine,latest,'keep-mine');
 assert.equal(kept.fields.title,'我的标题');
 assert.equal(kept.fields.notes,'我的备注');
 const adopted=rebaseDraft(mine,latest,'use-latest');
 assert.equal(adopted.fields.title,'远端标题');
 assert.equal(adopted.fields.notes,'远端备注');
});

test('冲突重读发现最新版已经等于我的标题备注时可直接采用新版且不重复写入',()=>{
 const latest={...task,revision:'8',title:'Changed',updatedAt:'2026-12-06T00:00:00.000Z'};
 const mine={...renamed,fields:{...renamed.fields,title:'Changed'}};
 const conflict=draftConflict(mine,latest);
 assert.deepEqual(conflict.changed,{title:true,notes:false,other:false});
 assert.deepEqual(conflict.sameAsDraft,{title:true,notes:true});
 for(const choice of ['keep-mine','use-latest']){
  const rebased=rebaseDraft(mine,latest,choice);
  assert.equal(rebased.base.revision,'8');
  assert.equal(rebased.fields.title,'Changed');
  assert.equal(draftStatus(rebased).dirty,false);
 }
});

test('明确保留本机修改后，重试命令使用最新版 revision 和 viewVersion',async()=>{
 const latest={...task,revision:'8',notes:'远端备注'};
 const rebased=rebaseDraft(renamed,latest,'keep-mine');
 const calls=[];
 const result=await persistDraft({async executeFromView(command,version){calls.push([command,version])}},rebased,'latest-view');
 assert.equal(calls.length,1);
 assert.equal(calls[0][0].baseRevision,'8');
 assert.equal(calls[0][1],'latest-view');
 assert.equal(result.savedAgainst,'latest-view');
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
