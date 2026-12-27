import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultFocusCycle,FOCUS_CYCLE_KEY,focusCycleSnapshot,readFocusCycle,saveFocusMinutes} from '../src/features/tasks/v3/focus-preferences.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';

test('手机修改默认专注时间时保留周期参数，其他窗口编辑后拒绝旧写入',async()=>{
 const storage=memoryPreferences(),first=focusCycleSnapshot(storage);
 assert.equal(first.raw,null);assert.deepEqual(first.value,defaultFocusCycle);
 assert.equal(await saveFocusMinutes(storage,first,1),true);
 const edit=focusCycleSnapshot(storage);
 const latest={...defaultFocusCycle,focusMinutes:10,longBreakMinutes:28,rounds:8};
 storage.setItem(FOCUS_CYCLE_KEY,JSON.stringify(latest));
 assert.equal(await saveFocusMinutes(storage,edit,90),false);
 assert.deepEqual(readFocusCycle(storage),latest);
 assert.equal(await saveFocusMinutes(storage,focusCycleSnapshot(storage),180),true);
 assert.deepEqual(readFocusCycle(storage),{...latest,focusMinutes:180});
});

test('手机专注设置拒绝不兼容的存储格式和超限输入，保持原文',async()=>{
 const storage=memoryPreferences();
 for(const raw of ['not-json','null',JSON.stringify({...defaultFocusCycle,rounds:0}),JSON.stringify({...defaultFocusCycle,future:true})]){
  storage.setItem(FOCUS_CYCLE_KEY,raw);assert.throws(()=>focusCycleSnapshot(storage));
  assert.deepEqual(readFocusCycle(storage),defaultFocusCycle);assert.equal(storage.getItem(FOCUS_CYCLE_KEY),raw);
 }
 storage.removeItem(FOCUS_CYCLE_KEY);
 for(const value of [0,1.2,181,NaN]){
  await assert.rejects(saveFocusMinutes(storage,focusCycleSnapshot(storage),value),/无效/);
  assert.equal(storage.getItem(FOCUS_CYCLE_KEY),null);
 }
});
