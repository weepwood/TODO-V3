import assert from 'node:assert/strict';
import test from 'node:test';
import {accountUiPreferences} from '../src/platform/v3/ui-preferences.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
import {FOCUS_QUEUE_KEY as key,readQueue} from '../src/features/tasks/v3/focus-queue.ts';
import {createFocusQueueStore} from '../src/features/tasks/v3/focus-queue-store.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const day='2027-01-12';
const queue=(...ids)=>({date:day,items:ids.map(n=>({id:id(n),skipped:false}))});
const text=(...ids)=>JSON.stringify(queue(...ids));

test('两个页面从空队列开始编辑，旧页面不能覆盖另一页的顺序或启动旧任务',async()=>{
 const storage=memoryPreferences();
 const a=createFocusQueueStore(storage,day),b=createFocusQueueStore(storage,day);
 const initial=b.snapshot();
 await a.save(a.snapshot(),queue(3,2));
 await b.save(initial,queue(4));
 assert.deepEqual(readQueue(storage,day),queue(3,2));
 assert.match(b.snapshot().error,/重新读取/);
 assert.equal(b.current(initial),false);
 b.reload();
 assert.equal(b.snapshot().error,'');
 assert.deepEqual(b.snapshot().queue,queue(3,2));
 await b.save(b.snapshot(),queue(3,2,4));
 assert.equal(a.current(a.snapshot()),false);
 assert.deepEqual(a.snapshot().queue,queue(3,2,4));
 assert.deepEqual(readQueue(storage,day),queue(3,2,4));
});

test('前台保存尚未结束时不重复提交，锁内比较失败后保留最新内容',async()=>{
 const port=memoryPreferences();
 let release,calls=0;
 const hold=new Promise(resolve=>release=resolve);
 const storage={...port,async compareAndSet(k,expected,next){
  calls++;
  await hold;
  if(port.getItem(k)!==expected)return false;
  port.setItem(k,next);
  return true;
 }};
 const store=createFocusQueueStore(storage,day),initial=store.snapshot();
 const pending=store.save(initial,queue(3));
 assert.equal(store.snapshot().saving,true);
 await store.save(initial,queue(4));
 assert.equal(calls,1);
 port.setItem(key,text(5));
 release();
 await pending;
 assert.equal(store.snapshot().saving,false);
 assert.match(store.snapshot().error,/未执行/);
 assert.deepEqual(store.snapshot().queue,queue(5));
 assert.equal(port.getItem(key),text(5));
});

test('订阅时补读漏掉的变更，忽略重复通知，取消后停止更新',()=>{
 const port=memoryPreferences();
 let watcher,notifications=0;
 const storage={...port,subscribe(k,fn){assert.equal(k,key);watcher=fn;return ()=>watcher=null}};
 const store=createFocusQueueStore(storage,day);
 port.setItem(key,text(3));
 const off=store.subscribe(()=>notifications++);
 assert.deepEqual(store.snapshot().queue,queue(3));
 watcher();
 assert.equal(notifications,1);
 port.removeItem(key);
 watcher();
 assert.deepEqual(store.snapshot().queue,queue());
 assert.equal(notifications,2);
 off();
 assert.equal(watcher,null);
});

test('无效队列、存储读取和写入异常不触发重置，恢复后可以继续使用',async()=>{
 const storage=memoryPreferences();
 for(const raw of ['', 'bad-json',text(2,2),JSON.stringify({...queue(3),date:'2027-01-13'})]){
  storage.setItem(key,raw);
  const store=createFocusQueueStore(storage,day);
  assert.match(store.snapshot().error,/保留/);
  await store.save(store.snapshot(),queue(9));
  assert.equal(storage.getItem(key),raw);
  storage.setItem(key,text(3));
  store.reload();
  assert.equal(store.snapshot().error,'');
  assert.deepEqual(store.snapshot().queue,queue(3));
 }
 let readable=false,writable=false;
 const store=createFocusQueueStore({
  ...storage,getItem(k){if(!readable)throw Error('read failed');return storage.getItem(k)},
  setItem(k,value){if(!writable)throw Error('quota');storage.setItem(k,value)}
 },day);
 assert.match(store.snapshot().error,/读取/);
 readable=true;
 store.reload();
 await store.save(store.snapshot(),queue(9));
 assert.match(store.snapshot().error,/保存/);
 assert.deepEqual(readQueue(storage,day),queue(3));
 writable=true;
 store.reload();
 await store.save(store.snapshot(),queue(9));
 assert.deepEqual(readQueue(storage,day),queue(9));
});

test('账户级条件写入遵循原键白名单、账户隔离和写入许可',async()=>{
 const port=memoryPreferences();
 let allowed=true;
 const a=accountUiPreferences(id(1),port,()=>{if(!allowed)throw Error('closed')});
 const b=accountUiPreferences(id(2),port);
 assert.equal(await a.compareAndSet(key,null,text(2)),true);
 assert.equal(await a.compareAndSet(key,null,text(3)),false);
 assert.equal(a.getItem(key),text(2));
 assert.equal(b.getItem(key),null);
 assert.throws(()=>a.subscribe('unrelated',()=>{}),/unsupported/);
 await assert.rejects(a.compareAndSet('unrelated',null,'x'),/unsupported/);
 allowed=false;
 await assert.rejects(a.compareAndSet(key,text(2),text(4)),/closed/);
 assert.equal(a.getItem(key),text(2));
});
