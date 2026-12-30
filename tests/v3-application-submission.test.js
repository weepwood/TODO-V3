import assert from 'node:assert/strict';
import test from 'node:test';
import {transactionCommand} from '../src/core/v3/contracts.ts';
import {openV3Application} from '../src/services/v3/application.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const workspaceId='10000000-0000-4000-8000-000000000001',deviceId='20000000-0000-4000-8000-000000000001';
const identity={workspaceId,deviceId,generation:'1'},base={workspaceId,revision:'1'};
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2027-01-12',at=day+'T09:00:00.000Z';
const list={...base,id:id(1),kind:'list',name:'工作',folderId:null};
const task=n=>({...base,id:id(n),kind:'task',listId:list.id,sectionId:null,parentId:null,tagIds:[],dependsOn:[],sortKey:'7fffffffffffffff',
 start:null,deadline:null,durationMinutes:30,points:0,occurrence:null,title:'资料 '+n,notes:'',priority:0,status:'pending',
 completedAt:null,deletedAt:null,createdAt:at,updatedAt:at});

async function setup(t,foreground){
 const store=sqliteFixture(),rows=[list,task(2),task(3)];
 const app=await openV3Application(store,identity,{bootstrap:async()=>({workspaceId,cursor:'0',rows})},
  ()=>at,foreground?{foreground,exclusive:(_,fn)=>fn(),changed:()=>{}}:undefined);
 const repo=createV3Repository(store,identity),version=await repo.catalogVersion();
 const notices=[];
 app.subscribe(kind=>notices.push(kind));
 t.after(async()=>{await app.dispose();store.destroy()});
 return {app,repo,version,notices};
}

const edit=(n,title)=>({type:'task.edit',id:id(n),baseRevision:'1',patch:{title}});
for(const method of ['execute','executeFromView','executeTransaction','capture']){
 test('调用 '+method+' 后复用表单，不改变提交内容或待同步操作',async t=>{
  const {app,repo,version,notices}=await setup(t);
  const op=id(400),edits=[edit(2,'已提交'),edit(3,'批量编辑')],batch=method==='executeTransaction';
  const expected=batch?transactionCommand(edits):structuredClone(edits[0]);
  const result=batch?app.executeTransaction(edits,version,op):
   method==='executeFromView'?app.executeFromView(edits[0],version,op):
   method==='capture'?app.capture(edits[0],op,version):app.execute(edits[0],op);
  edits[0].patch.title='后续输入';
  edits[1].patch.title='后续输入';
  edits.reverse();
  const operation=await result;
  assert.deepEqual(operation.command,expected);
  assert.equal(operation.operationId,op);
  assert.equal((await app.find(id(2))).title,'已提交');
  assert.equal((await app.find(id(3))).title,batch?'批量编辑':task(3).title);
  const {first,pendingCount}=await repo.syncState();
  assert.equal(pendingCount,1);
  assert.deepEqual(first.operation,operation);
  assert.deepEqual(notices,['authority']);
 });
}

test('等待前台读写期间保留原工作流规则，后续草稿不影响保存',async t=>{
 let release;
 const gate=new Promise(resolve=>release=resolve);
 const {app,repo,version,notices}=await setup(t,async fn=>{await gate;return fn()});
 const rules=[{id:id(90),name:'整理',list:'all',condition:'unblocked',action:'tomorrow',enabled:true,trigger:'manual'}];
 const expected=structuredClone(rules);
 const pending=app.saveWorkflow(rules,version);
 rules[0].action='today';rules[0].name='后续输入';
 release();
 await pending;
 assert.deepEqual((await repo.workflowWorkspace()).state.rules,expected);
 assert.deepEqual(notices,['authority']);
});

test('无法复制的输入通过 Promise 报错，关闭后不再读取参数',async t=>{
 const {app,repo,version,notices}=await setup(t);
 const bad=edit(2,()=>0);
 await assert.rejects(app.execute(bad));
 assert.equal(await repo.catalogVersion(),version);
 assert.equal((await repo.syncState()).pendingCount,0);
 assert.deepEqual(notices,[]);
 await app.dispose();
 let accessed=false;
 await assert.rejects(app.execute({get type(){accessed=true;return 'task.edit'}}),/closed/);
 assert.equal(accessed,false);
});

test('前台写入排队时保留提交瞬间的值，关闭要等待该事务并拒绝新请求',async t=>{
 let enter,release;
 const entered=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve);
 const {app,repo,notices}=await setup(t,async fn=>{enter();await gate;return fn()});
 const command=edit(2,'初稿');
 const saving=app.execute(command,id(410));
 await entered;
 command.patch.title='后续编辑';
 let drained=false;
 const closing=app.dispose().then(()=>drained=true);
 try{
  await assert.rejects(app.execute(command,id(411)),/closed/);
  assert.equal(drained,false);
 }finally{release()}
 await Promise.all([saving,closing]);
 assert.equal((await repo.find(id(2))).title,'初稿');
 assert.equal((await repo.syncState()).pendingCount,1);
 assert.deepEqual(notices,[]);
});

test('版本过期的排队请求不会覆盖已保存的外部编辑',async t=>{
 let release;
 const gate=new Promise(resolve=>release=resolve);
 const {app,repo,version,notices}=await setup(t,async fn=>{await gate;return fn()});
 const command=edit(2,'过期表单');
 const saving=app.executeFromView(command,version,id(420));
 command.baseRevision='2';
 try{await repo.execute(id(421),edit(2,'外部修改'),at)}finally{release()}
 await assert.rejects(saving,/view-changed/);
 assert.equal((await repo.find(id(2))).title,'外部修改');
 assert.equal((await repo.syncState()).pendingCount,1);
 assert.deepEqual(notices,[]);
});

test('快速录入后立即清空表单，原身份仍可用首次内容重试且只排队一次',async t=>{
 const {app,repo,version}=await setup(t);
 const op=id(433),form={type:'task.create',id:id(44),listId:list.id,title:'买一本书',priority:1,notes:'周末'};
 const first=structuredClone(form);
 const saving=app.capture(form,op,version);
 form.title='';form.notes='';
 const saved=await saving;
 assert.deepEqual(saved.command,first);
 assert.deepEqual(await app.capture(first,op,version),saved);
 await assert.rejects(app.capture({...first,title:'另一件事'},op,version),/identity/);
 assert.equal((await app.captureStatus(op)).phase,'queued');
 assert.equal((await repo.syncState()).pendingCount,1);
 assert.equal((await app.find(first.id)).title,'买一本书');
});

test('保存目标和项目基线时固定任务选择和里程碑日期',async t=>{
 const {app,repo,version}=await setup(t);
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const goal={id:id(500),period:'2027-01',title:'本月目标',listIds:[list.id],taskIds:[id(2)],completed:1,focusMinutes:60};
 const expected=structuredClone(goal);
 const saving=app.saveProjectGoal(goal.id,goal,version);
 goal.taskIds[0]=id(3);goal.title='下一稿';
 await saving;
 const next=await repo.catalogVersion();
 const marks=[{taskId:id(2),date:day}];
 const archiving=app.captureProjectArchive(id(510),list.id,'baseline',zone,marks,'',next);
 marks[0].taskId=id(3);marks[0].date='2027-01-15';
 const baseline=await archiving;
 const actual=await repo.projectGoalModel(expected.period,day,zone,await repo.catalogVersion());
 assert.deepEqual(actual.rows[0].goal,expected);
 assert.deepEqual(actual.history,[{at,action:'create',goal:expected}]);
 assert.deepEqual(baseline.marks,[{taskId:id(2),date:day}]);
});

const node=n=>({key:id(n),title:'准备 {{项目}} '+n,notes:'',priority:2,durationMinutes:30,points:0,
 dayOffset:0,deadlineOffset:null,parent:null,dependencies:[],checklist:[],tagIds:[]});
const bundle=()=>({id:id(600),name:'组合',nodes:[node(601),node(602)]});

test('保存组合模板时保留提交的检查清单',async t=>{
 const {app,repo,version}=await setup(t);
 const template=bundle();
 template.nodes[1].checklist.push('测试');
 const expected=structuredClone(template);
 const saving=app.saveBundleTemplate(template.id,template,version);
 template.nodes[1].checklist[0]='修改后的内容';
 await saving;
 assert.deepEqual((await repo.bundleTemplateModel(await repo.catalogVersion())).rows,[expected]);
});

test('执行组合模板时使用同一次提交的输入和预览',async t=>{
 const {app,repo,version}=await setup(t);
 const template=bundle();
 await repo.saveBundleTemplate(template.id,template,version);
 const next=await repo.catalogVersion();
 const input={templateId:template.id,listId:list.id,anchor:day,project:'一月'};
 const proposal=await repo.previewBundle(input,next);
 const saving=app.executeBundle(input,proposal,next,id(610));
 input.project='二月';proposal.rows[0].title='后续预览';
 const saved=await saving;
 assert.equal(saved.command.type,'transaction.apply');
 assert.deepEqual(saved.command.commands.map(c=>c.title),['准备 一月 601','准备 一月 602']);
 assert.deepEqual((await repo.syncState()).first.operation,saved);
});
