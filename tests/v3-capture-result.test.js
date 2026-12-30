import assert from 'node:assert/strict';
import test from 'node:test';
import {submitCaptureRequest} from '../src/features/tasks/v3/capture-result.ts';
import {captureIntent,saveCaptureDefaults} from '../src/features/tasks/v3/task-defaults.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
import {openV3Application} from '../src/services/v3/application.ts';
import {createV3Repository} from '../src/services/v3/repository.ts';
import {sqliteFixture} from './v3/sqlite-fixture.mjs';

const scope={workspaceId:'10000000-0000-4000-8000-000000000001',deviceId:'20000000-0000-4000-8000-000000000001',generation:'1'};
const list={id:'30000000-0000-4000-8000-000000000001',kind:'list',name:'收集箱',workspaceId:scope.workspaceId,revision:'1',folderId:null};
const draft={title:'明天下午三点核对草稿 !3',listId:list.id,literal:false};
const at='2026-12-28T01:00:00.000Z';
const intent=(storage=memoryPreferences())=>captureIntent(storage,list.id,at.slice(0,10),draft.title,draft.literal,Date.parse(at));

async function lostAcknowledgement(t){
 const store=sqliteFixture(),repo=createV3Repository(store,scope);
 const app=await openV3Application(store,scope,{bootstrap:async()=>({workspaceId:scope.workspaceId,cursor:'0',rows:[list]})},()=>at);
 t.after(async()=>{await app.dispose();store.destroy()});
 const version=await app.catalogVersion(),attempts=[],checks=[];
 const capture=app.capture,read=app.captureStatus;
 app.capture=async(...args)=>{
  attempts.push(structuredClone(args));
  const operation=await capture(...args);
  if(attempts.length===1)throw Error('lost acknowledgement');
  return operation;
 };
 app.captureStatus=async id=>{checks.push(id);return read(id)};
 const first=await submitCaptureRequest(app,draft,intent(),version);
 assert.equal(first.kind,'unknown');
 assert.deepEqual(checks,[]);
 const operationId=attempts[0][1];
 assert.equal((await read(operationId)).phase,'queued');
 return {app,repo,version,first,operationId,attempts,checks};
}

test('已保存但丢失回执，同一身份重试必须识别此后发生的终态冲突',async t=>{
 const {app,repo,first,version,operationId,attempts,checks}=await lostAcknowledgement(t);
 await repo.receiveReceipt({...scope,operationId,status:'conflict',cursor:'0',reason:'revision-conflict',entityRevision:null});
 const result=await submitCaptureRequest(app,draft,first,version);
 assert.equal(result.kind,'conflict');
 assert.match(result.message,/冲突记录/);
 assert.deepEqual(attempts,[attempts[0],attempts[0]]);
 assert.deepEqual(checks,[operationId]);
 assert.equal((await repo.syncState()).pendingCount,1);
 assert.equal((await submitCaptureRequest(app,draft,result,version)).kind,'conflict');
 assert.equal(attempts.length,2);
});

test('重试再次丢失回执也核对终态，冲突优先于网络错误',async t=>{
 const {app,repo,first,version,operationId,checks}=await lostAcknowledgement(t);
 const capture=app.capture;
 app.capture=async(...args)=>{await capture(...args);throw Error('offline')};
 const second=await submitCaptureRequest(app,draft,first,version);
 assert.equal(second.kind,'unknown');
 await repo.receiveReceipt({...scope,operationId,status:'conflict',cursor:'0',reason:'revision-conflict',entityRevision:null});
 assert.equal((await submitCaptureRequest(app,draft,second,version)).kind,'conflict');
 assert.deepEqual(checks,[operationId,operationId]);
});

test('同身份重试沿用原命令，排队、等待确认和已确认都只保存一份',async t=>{
 const {app,repo,first,version,operationId,attempts,checks}=await lostAcknowledgement(t);
 const id=attempts[0][0].id;
 const retry=async()=>{
  const result=await submitCaptureRequest(app,draft,first,version);
  assert.equal(result.kind,'saved');assert.equal(result.id,id);
  assert.deepEqual(attempts.at(-1),attempts[0]);
 };
 await retry();
 await repo.receiveReceipt({...scope,operationId,status:'accepted',cursor:'1',reason:null,entityRevision:'1'});
 await retry();
 await repo.receiveCommit({workspaceId:scope.workspaceId,from:'0',to:'1',changes:[await repo.find(id)]});
 await retry();
 assert.deepEqual(checks,[operationId,operationId,operationId]);
 assert.equal((await repo.syncState()).pendingCount,0);
 assert.deepEqual((await app.listTasks(list.id)).map(row=>row.id),[id]);
});

test('重试核对异常、状态缺失或未知都不可当作成功，可用原身份再次核对',async t=>{
 const {app,first,version,attempts,operationId}=await lostAcknowledgement(t);
 const check=app.captureStatus;
 let issue=first;
 for(const read of [async()=>{throw Error('offline')},async()=>null,async()=>({phase:'unexpected'})]){
  app.captureStatus=read;
  issue=await submitCaptureRequest(app,draft,issue,version);
  assert.equal(issue.kind,'unknown');assert.doesNotMatch(issue.message,/冲突/);
 }
 app.captureStatus=check;
 assert.equal((await submitCaptureRequest(app,draft,issue,version)).kind,'saved');
 assert.deepEqual(attempts.map(a=>a[1]),Array(5).fill(operationId));
});

test('原文、清单、解析选择或应用已变时，不向新输入提交旧请求或套用其状态',async t=>{
 const {app,first,version,attempts,checks}=await lostAcknowledgement(t);
 for(const change of [{title:draft.title+' '},{listId:crypto.randomUUID()},{literal:true},{priority:2},{tagId:crypto.randomUUID()},{date:'tomorrow'}]){
  assert.equal((await submitCaptureRequest(app,{...draft,...change},first,version)).kind,'mismatch');
 }
 assert.equal((await submitCaptureRequest({...app},draft,first,version)).kind,'mismatch');
 assert.equal(attempts.length,1);assert.deepEqual(checks,[]);
});

test('首次本机保存无需等待同步，重试不能使用其他操作、命令或回执',async()=>{
 let response;
 const app={
  async capture(command,operationId){
   if(response==='lost')throw Error('lost acknowledgement');
   if(response==='id')return {command,operationId:crypto.randomUUID()};
   if(response==='command')return {command:{...command,title:'另一个任务'},operationId};
   return {command,operationId};
  },
  async captureStatus(){
   assert.equal(response,'receipt');
   return {phase:'confirmed',receipt:{operationId:crypto.randomUUID()}};
  }
 };
 assert.equal((await submitCaptureRequest(app,draft,intent())).kind,'saved');
 response='lost';
 const issue=await submitCaptureRequest(app,draft,intent());
 assert.equal(issue.kind,'unknown');
 for(response of ['id','command','receipt']){
  assert.equal((await submitCaptureRequest(app,draft,issue)).kind,'mismatch');
 }
});

test('首次版本过期可重新确认，默认值变化后重试不会重建任务或默认提醒',async()=>{
 const stale={capture:async()=>{throw Error('view-changed')}};
 assert.equal((await submitCaptureRequest(stale,draft,intent(),'0')).kind,'retryable');
 const store=memoryPreferences(),attempts=[];
 saveCaptureDefaults(store,list.id,{date:'tomorrow',reminderTime:'12:00'});
 const app={
  async capture(command,operationId){
   attempts.push({command,operationId});
   if(attempts.length===1)throw Error('offline');
   return {command,operationId};
  },
  async captureStatus(){return {phase:'queued',receipt:null}}
 };
 const first=await submitCaptureRequest(app,draft,intent(store));
 assert.equal(first.kind,'unknown');
 saveCaptureDefaults(store,list.id,null);
 assert.equal((await submitCaptureRequest(app,draft,first)).kind,'saved');
 assert.equal(attempts[0].command.type,'transaction.apply');
 assert.deepEqual(attempts[1],attempts[0]);
});

test('默认分组不存在时首次明确拒绝可修正，保留草稿重提仅写入一个任务',async t=>{
 const store=sqliteFixture(),repo=createV3Repository(store,scope),prefs=memoryPreferences();
 const app=await openV3Application(store,scope,{bootstrap:async()=>({workspaceId:scope.workspaceId,cursor:'0',rows:[list]})},()=>at);
 t.after(async()=>{await app.dispose();store.destroy()});
 const version=await app.catalogVersion(),sectionId='40000000-0000-4000-8000-000000000002';
 for(const reminderTime of ['', '12:30']){
  saveCaptureDefaults(prefs,list.id,{sectionId,reminderTime,duration:75});
  const result=await submitCaptureRequest(app,draft,intent(prefs),version);
  assert.equal(result.kind,'retryable');assert.equal(result.reason,'section-not-found');
  assert.match(result.message,/默认分组.*任务默认属性/);
  assert.equal(await app.catalogVersion(),version);
  assert.equal(await repo.nextPush(),null);
 }
 saveCaptureDefaults(prefs,list.id,{sectionId:null,reminderTime:'12:30',duration:75});
 const result=await submitCaptureRequest(app,draft,intent(prefs),version);
 assert.equal(result.kind,'saved');
 const [created]=await app.listTasks(list.id);
 assert.equal(created.id,result.id);assert.equal(created.sectionId,null);assert.equal(created.durationMinutes,75);
 assert.equal((await app.listChildren(created.id,'reminder')).length,1);
 assert.equal((await app.syncState()).pendingCount,1);
});

test('已保留请求重试遇到分组错误仍须核对原操作，不能改用新身份',async()=>{
 const prefs=memoryPreferences(),attempts=[];
 saveCaptureDefaults(prefs,list.id,{sectionId:'40000000-0000-4000-8000-000000000002'});
 const app={
  async capture(...args){attempts.push(args);throw Error(attempts.length===1?'offline':'section-not-found')},
  async captureStatus(){return null}
 };
 const first=await submitCaptureRequest(app,draft,intent(prefs));
 assert.equal(first.kind,'unknown');
 saveCaptureDefaults(prefs,list.id,null);
 const second=await submitCaptureRequest(app,draft,first);
 assert.equal(second.kind,'unknown');assert.deepEqual(second.pending,first.pending);
 assert.deepEqual(attempts,[attempts[0],attempts[0]]);
});
