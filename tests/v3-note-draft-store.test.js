import assert from 'node:assert/strict';
import test from 'node:test';
import {createNoteDraftStore} from '../src/components/note-draft-store.ts';
import {noteDraftKey,readNoteDraft,saveNoteDraft} from '../src/core/note-draft.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
import {accountUiPreferences} from '../src/platform/v3/ui-preferences.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const task=id(1),key=noteDraftKey(task),at='2026-03-13T08:00:00Z';
const yes=()=>true,no=()=>false,unexpected=()=>assert.fail('unexpected confirmation');
const peer=(port,text='另一页',base='原文')=>saveNoteDraft(port,task,base,text,at);

test('错过存储通知仍按原始记录拒绝旧的保存、清除与恢复',async()=>{
 const port=memoryPreferences();
 for(const operation of ['save','clear','restore']){
  peer(port,'本页');
  const store=createNoteDraftStore(port,task);
  const state=store.snapshot();
  const raw=JSON.stringify({...state.saved,extra:'新字段'});
  port.setItem(key,raw);
  if(operation==='save')await store.save(state,'原文','新内容',unexpected);
  if(operation==='clear')await store.clear(state,unexpected);
  if(operation==='restore')assert.equal(store.restore(state,'原文','本页',unexpected),null);
  assert.equal(port.getItem(key),raw);
  assert.match(store.snapshot().error,/其他窗口/);
  store.reload();
  await store.clear(state,unexpected);
  assert.equal(port.getItem(key),raw);
 }
});

test('确认框打开期间另一页修改草稿，三个操作均再次核对',async()=>{
 const port=memoryPreferences();
 for(const operation of ['save','clear','restore']){
  peer(port,'已保留');
  const store=createNoteDraftStore(port,task);
  const confirm=()=>{peer(port);return true};
  const state=store.snapshot();
  if(operation==='save')await store.save(state,'原文','新内容',confirm);
  if(operation==='clear')await store.clear(state,confirm);
  if(operation==='restore')assert.equal(store.restore(state,'原文','未应用',confirm),null);
  assert.equal(readNoteDraft(port,task).text,'另一页');
  assert.match(store.snapshot().error,/其他窗口/);
 }
});

test('自己保存的草稿可以连续更新，重新打开后替换与恢复均尊重取消',async()=>{
 const port=memoryPreferences();
 const store=createNoteDraftStore(port,task);
 await store.save(store.snapshot(),'原文','初稿',unexpected);
 await store.save(store.snapshot(),'原文','第二稿',unexpected);
 assert.equal(store.snapshot().saved.text,'第二稿');
 store.reload();
 const state=store.snapshot();
 await store.save(state,'原文','第三稿',no);
 assert.equal(store.restore(state,'原文','未应用',no),null);
 assert.equal(store.restore(state,'原文','未应用',yes),'第二稿');
 assert.equal(store.restore(state,'新的原文','新的原文',unexpected),null);
 await store.save(state,'新原文','第三稿',no);
 await store.clear(state,no);
 assert.equal(readNoteDraft(port,task).text,'第二稿');
 await store.clear(state,yes);
 assert.equal(port.getItem(key),null);
 assert.equal(store.snapshot().saved,null);
});

test('不可读或无效的草稿保留原文，写入或移除异常可重试',async()=>{
 const port=memoryPreferences();
 for(const bad of ['{','null','[]','{"base":"旧文","text":"","at":"?"}']){
  port.setItem(key,bad);
  const store=createNoteDraftStore(port,task);
  await store.save(store.snapshot(),'原文','新内容',unexpected);
  await store.clear(store.snapshot(),unexpected);
  assert.match(store.snapshot().error,/无法读取/);
  assert.equal(port.getItem(key),bad);
 }
 peer(port);
 let failing=true;
 const fail=()=>{if(failing)throw Error('quota')};
 const store=createNoteDraftStore({...port,setItem(k,v){fail();port.setItem(k,v)},removeItem(k){fail();port.removeItem(k)}},task);
 await store.save(store.snapshot(),'原文','第三稿',yes);
 assert.match(store.snapshot().error,/未能确认/);
 store.reload();
 await store.clear(store.snapshot(),yes);
 assert.equal(readNoteDraft(port,task).text,'另一页');
 assert.match(store.snapshot().error,/未能确认/);
 failing=false;
 store.reload();
 await store.clear(store.snapshot(),yes);
 assert.equal(port.getItem(key),null);
});

test('锁获取期间拒绝重复操作，冲突和写后再次变更不会显示保存成功',async()=>{
 for(const written of [true,false]){
  const port=memoryPreferences();
  let release,calls=0;
  const store=createNoteDraftStore({...port,async compareAndSet(k,expected,raw){
   calls++;
   await new Promise(resolve=>{release=resolve});
   if(written)port.setItem(k,raw);
   peer(port);
   return written;
  }},task);
  const pending=store.save(store.snapshot(),'原文','初稿',unexpected);
  assert.ok(store.snapshot().busy);
  store.reload();
  await store.save(store.snapshot(),'原文','重复',unexpected);
  release();
  await pending;
  assert.equal(calls,1);
  assert.equal(store.snapshot().busy,false);
  assert.equal(store.snapshot().message,'');
  assert.match(store.snapshot().error,/其他窗口/);
  assert.equal(readNoteDraft(port,task).text,'另一页');
 }
});

test('有条件清除只作用于指定账号任务并遵守写入许可',async()=>{
 const port=memoryPreferences();
 let writable=true;
 const one=accountUiPreferences(id(3),port,()=>{if(!writable)throw Error('closed')});
 const two=accountUiPreferences(id(4),port);
 peer(one);peer(two);
 saveNoteDraft(one,id(2),'原文','其他任务',at);
 const store=createNoteDraftStore(one,task);
 writable=false;
 await store.clear(store.snapshot(),yes);
 assert.equal(readNoteDraft(one,task).text,'另一页');
 writable=true;
 store.reload();
 await store.clear(store.snapshot(),yes);
 assert.equal(readNoteDraft(one,task),null);
 assert.equal(readNoteDraft(two,task).text,'另一页');
 assert.equal(readNoteDraft(one,id(2)).text,'其他任务');
});

test('条件写入遇到同步存储异常后释放锁，下一次重试立即成功',async()=>{
 const port=memoryPreferences();
 let full=true;
 const scoped=accountUiPreferences(id(6),{...port,setItem(k,v){if(full)throw Error('quota');port.setItem(k,v)}});
 const store=createNoteDraftStore(scoped,task);
 await store.save(store.snapshot(),'原文','初稿',unexpected);
 assert.match(store.snapshot().error,/未能确认/);
 assert.equal(scoped.getItem(key),null);
 full=false;
 store.reload();
 await store.save(store.snapshot(),'原文','重试',unexpected);
 assert.equal(readNoteDraft(scoped,task).text,'重试');
 assert.equal(store.snapshot().error,'');
});

test('显式采用 V3 长度的草稿在边界内往返，默认上限不变且无效输入不覆盖原记录',async()=>{
 const port=memoryPreferences();
 const text='🧠'.repeat(100000),base='中'.repeat(100000);
 const store=createNoteDraftStore(port,task,100000);
 await store.save(store.snapshot(),base,text,unexpected);
 const raw=port.getItem(key);
 assert.equal(store.snapshot().saved.text===text,true);
 assert.throws(()=>readNoteDraft(port,task),/草稿记录无效/);
 assert.throws(()=>saveNoteDraft(port,task,'','a'.repeat(50001),at),/超出/);
 const other=createNoteDraftStore(port,task,100000);
 assert.equal(other.restore(other.snapshot(),base,base,unexpected)===text,true);
 for(const invalid of [base+'a','\0','\udfff','\ud800a']){
  await store.save(store.snapshot(),base,invalid,unexpected);
  assert.match(store.snapshot().message,/超出/);
  assert.equal(port.getItem(key)===raw,true);
  assert.throws(()=>saveNoteDraft(port,task,invalid,'',at,100000),/超出/);
 }
});
