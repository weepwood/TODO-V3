import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const open=async page=>{
 const detail=page.locator('.details');
 await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 const close=detail.getByRole('button',{name:'关闭详情',exact:true});
 return {detail,title,close};
};
async function manual(detail){
 await detail.getByRole('button',{name:/^任务设置：/}).click();
 await detail.getByRole('button',{name:'自动保存：开',exact:true}).click();
 await detail.getByRole('button',{name:'返回任务',exact:true}).click();
}
async function holdSaves(page){
 await page.evaluate(()=>{
  const {app}=window.fixture,save=app.executeFromView;
  const probe=window.fixture.hold={attempts:[],release:null};
  app.executeFromView=async(command,version)=>{
   probe.attempts.push(command.type);
   const ok=await new Promise(resolve=>{probe.release=resolve});
   probe.release=null;
   if(!ok)throw Error('Synthetic write declined');
   return save(command,version);
  };
 });
}
const holding=page=>page.waitForFunction(()=>window.fixture.hold.release!==null);
const release=(page,ok)=>page.evaluate(v=>window.fixture.hold.release(v),ok);
const attempts=page=>page.evaluate(()=>window.fixture.hold.attempts);

test('unrelated title input does not serialize a large note and a close waits for the pending manual write',()=>localWorkspace(async(page,engine)=>{
 const {detail,title,close}=await open(page);
 await manual(detail);
 const notes=detail.getByRole('textbox',{name:'备注',exact:true});
 const text='Q'.repeat(100000);
 await notes.fill(text);
 await page.evaluate(()=>{
  const old=JSON.stringify;
  let count=0;
  JSON.stringify=function(value,...args){
   if(typeof value==='string'&&value.length===100000&&value.startsWith('QQQQQQQQ'))count++;
   return old.call(this,value,...args);
  };
  window.fixture.restoreStringify=()=>{JSON.stringify=old;return count};
 });
 for(let i=0;i<12;i++)await title.fill('Unrelated title '+i);
 const calls=await page.evaluate(()=>window.fixture.restoreStringify());
 assert.equal(calls,0,'editing a title must not re-encode the existing long note');
 await holdSaves(page);
 await detail.getByRole('button',{name:'保存任务',exact:true}).click();
 await holding(page);
 await close.click();
 await close.click();
 assert.equal(await detail.count(),1);
 await release(page,true);
 await detail.waitFor({state:'detached'});
 assert.deepEqual(await attempts(page),['task.edit']);
 await page.locator('.task-body').filter({hasText:'Unrelated title 11'}).click();
 await notes.waitFor();
 assert.equal(await notes.inputValue(),text);
 console.log('V3_LONG_NOTE_MANUAL_SAVE_OK',engine,calls);
}));

test('a failed automatic write cancels the requested close, successful retry stays open until the next close',()=>localWorkspace(async(page,engine)=>{
 const {detail,title,close}=await open(page);
 await holdSaves(page);
 await title.fill('Stay if failed');
 await holding(page);
 await close.click();
 await release(page,false);
 await detail.getByText('保存失败，草稿已保留',{exact:true}).waitFor();
 assert.equal(await title.inputValue(),'Stay if failed');
 // Return to the rejected value without submitting it again.
 await title.fill('Different value');
 await title.fill('Stay if failed');
 await detail.getByText('保存失败，草稿已保留',{exact:true}).waitFor();
 await detail.getByRole('button',{name:'重试保存',exact:true}).click();
 await holding(page);
 await release(page,true);
 await detail.getByText('已保存到本机',{exact:true}).waitFor();
 assert.equal(await title.inputValue(),'Stay if failed');
 assert.deepEqual(await attempts(page),['task.edit','task.edit']);
 // Closing while the next automatic write is pending needs no second click.
 await title.fill('Close after saving');
 await holding(page);
 await close.click();
 assert.equal(await detail.count(),1);
 await release(page,true);
 await detail.waitFor({state:'detached',timeout:5000});
 await page.locator('.task-body').filter({hasText:'Close after saving'}).waitFor();
 assert.deepEqual(await attempts(page),['task.edit','task.edit','task.edit']);
 console.log('V3_AUTOSAVE_DEFERRED_CLOSE_OK',engine);
}));

test('saving the title cannot dismiss an unfinished child task when close is pressed during the write',()=>localWorkspace(async(page,engine)=>{
 const {detail,title,close}=await open(page);
 await detail.getByRole('button',{name:'子任务',exact:true}).click();
 const child=detail.getByRole('textbox',{name:'新建子任务',exact:true});
 await child.fill('Keep this separate draft');
 await holdSaves(page);
 await title.fill('Parent title');
 await holding(page);
 await close.click();
 await release(page,true);
 await detail.getByText('已保存到本机',{exact:true}).waitFor();
 assert.equal(await child.inputValue(),'Keep this separate draft');
 assert.deepEqual(await attempts(page),['task.edit']);
 page.once('dialog',dialog=>dialog.dismiss());
 await close.click();
 assert.equal(await child.inputValue(),'Keep this separate draft');
 await child.fill('');
 await close.click();
 await detail.waitFor({state:'detached'});
 console.log('V3_RETAIN_CHILD_ON_SAVE_OK',engine);
}));
