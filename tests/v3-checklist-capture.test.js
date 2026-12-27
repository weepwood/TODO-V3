import {checklistCapture} from '../src/features/tasks/v3/checklist-capture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

function fixture(){
 const rows=new Map(),calls=[];let n=0;
 const app={
  prepareChecklistAppend:async(taskId,id,text)=>({taskId,id,text}),
  executeFromView:async(c,v)=>{calls.push([c.id,v]);rows.set(c.id,{kind:'checklist',...c});throw Error('lost')},
  find:async id=>rows.get(id),
 };
 return {app,calls,rows,capture:checklistCapture(app,'task',()=>String(++n))};
}

test('核对丢失回执的追加不靠同名文本，主动再次添加相同内容可以生成新项',async()=>{
 const {capture,rows,calls}=fixture();
 await capture.append('读一章','v1');await capture.append('读一章','v2');
 assert.deepEqual(calls,[['1','v1'],['2','v2']]);assert.equal(rows.size,2);
 assert.equal(await capture.reconcile(),null);
});
test('追加后读取失败则下次提交前先核对，切换任务不共用待核对记录',async()=>{
 const {app,capture,calls}=fixture(),read=app.find;
 app.find=async()=>{throw Error('unavailable')};
 await assert.rejects(capture.append('整理','v1'),/unavailable/);
 await assert.rejects(capture.append('整理','v2'),/unavailable/);
 app.find=read;await capture.append('整理','v2');
 assert.deepEqual(calls,[['1','v1']]);
 const other=checklistCapture(app,'task2',()=>String(3));await other.append('整理','v2');
 assert.deepEqual(calls,[['1','v1'],['3','v2']]);
});
test('未写入、内容变更或归属错误均不能被识别为成功，明确版本冲突不另读',async()=>{
 for(const patch of [null,{taskId:'other'},{id:'other'},{kind:'task'},{text:'新版'}]){
  const {app,capture,rows}=fixture();
  app.find=async id=>patch&&{...rows.get(id),...patch};
  await assert.rejects(capture.append('整理','v1'),/lost|已变化/);
 }
 const {app,capture}=fixture();let reads=0;
 app.executeFromView=async()=>{throw Error('view-changed')};
 app.find=async()=>{reads++;return null};
 await assert.rejects(capture.append('整理','v1'),/view-changed/);
 assert.equal(reads,0);
});
