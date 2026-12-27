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

async function editNote(page){
 const {detail}=await open(page);
 await detail.getByRole('button',{name:'展开编辑',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'备注编辑工作台',exact:true});
 const area=dialog.locator('.w-md-editor-text-input');
 await area.waitFor();
 const button=name=>dialog.getByRole('button',{name,exact:true});
 return {dialog,area,keep:button('本机保留草稿'),restore:button('恢复本机草稿'),clear:button('清除本机草稿'),reload:button('重新读取草稿')};
}
const storedNote=page=>page.evaluate(()=>{
 const key=Object.keys(localStorage).find(k=>k.includes(':todo-note-draft-v1:'));
 return key?JSON.parse(localStorage.getItem(key)).text:null;
});
async function respond(page,button,expected,accept){
 const answer=page.waitForEvent('dialog').then(async dialog=>{
  const message=dialog.message();
  if(accept)await dialog.accept();else await dialog.dismiss();
  assert.match(message,expected);
 });
 await Promise.all([answer,button.click()]);
}

test('备注草稿跨页冲突保留编辑内容，重新读取后才能确认替换、恢复或清除',()=>localWorkspace(async(a,engine)=>{
 const opened=a.waitForEvent('popup');
 await a.evaluate(()=>{window.open(location.href)});
 const b=await opened;
 const errors=[];
 b.on('pageerror',e=>errors.push(e.message));
 b.setDefaultTimeout(10000);
 try{
  await b.locator('.task-body').first().waitFor();
  const x=await editNote(a),y=await editNote(b);
  await x.area.fill('甲的本机草稿');
  await y.area.fill('乙的独立编辑');
  await x.keep.click();
  await x.clear.waitFor();
  await y.reload.waitFor();
  assert.equal(await y.keep.isDisabled(),true);
  assert.equal(await storedNote(b),'甲的本机草稿');
  await y.reload.click();
  assert.equal(await y.area.inputValue(),'乙的独立编辑');
  await y.dialog.getByText('查看已保留的草稿',{exact:true}).click();
  assert.equal(await y.dialog.getByLabel('已保留的备注草稿',{exact:true}).inputValue(),'甲的本机草稿');
  await respond(b,y.restore,/替换当前未应用/,false);
  assert.equal(await y.area.inputValue(),'乙的独立编辑');
  await respond(b,y.keep,/替换/,false);
  assert.equal(await storedNote(a),'甲的本机草稿');
  await respond(b,y.keep,/替换/,true);
  await x.reload.waitFor();
  assert.equal(await x.clear.isDisabled(),true);
  assert.equal(await x.restore.isDisabled(),true);
  assert.equal(await storedNote(a),'乙的独立编辑');
  await x.reload.click();
  assert.equal(await x.area.inputValue(),'甲的本机草稿');
  await respond(a,x.restore,/替换当前未应用/,true);
  assert.equal(await x.area.inputValue(),'乙的独立编辑');
  await respond(a,x.clear,/清除已保留/,true);
  await y.reload.waitFor();
  assert.equal(await storedNote(b),null);
  assert.equal(await y.area.inputValue(),'乙的独立编辑');
  await y.reload.click();
  assert.equal(await y.clear.count(),0);
  assert.equal(await y.keep.isEnabled(),true);
  assert.deepEqual(errors,[]);
  console.log('V3_NOTE_DRAFT_CROSS_TAB_OK',engine);
 }finally{
  await b.evaluate(()=>window.fixture.close());
  await b.close();
 }
}));
