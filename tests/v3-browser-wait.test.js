import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {waitForState} from './v3/fixtures/wait-for-state.mjs';

test('浏览器状态等待会检查异步结果，仅在条件为真时继续',async()=>{
 let reads=0,pending=false;
 const page={evaluate:(fn,arg)=>fn(arg)};
 await waitForState(page,async count=>{
  assert.equal(pending,false);
  pending=true;
  await new Promise(resolve=>setImmediate(resolve));
  pending=false;
  return ++reads===count;
 },3);
 assert.equal(reads,3);
});

test('浏览器状态读取报错直接失败，悬挂查询到期后不再重试',async()=>{
 const failure=Error('fixture read failed');
 await assert.rejects(waitForState({evaluate:()=>Promise.reject(failure)},()=>false),e=>e===failure);
 let reads=0,release;
 const blocked=new Promise(resolve=>release=resolve);
 const page={evaluate:()=>{reads++;return blocked}};
 await assert.rejects(waitForState(page,()=>false,null,{timeout:25}),/Timed out/);
 release(false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,1);
});

test('浏览器用例中的异步条件通过 waitForState 检查',()=>{
 const directory=new URL('./v3/',import.meta.url);
 const matches=[];
 for(const name of readdirSync(directory).filter(n=>n.endsWith('.test.mjs'))){
  const source=readFileSync(new URL(name,directory),'utf8');
  for(const match of source.matchAll(/\.waitForFunction\s*\(\s*async\b/g)){
   matches.push(name+':'+source.slice(0,match.index).split('\n').length);
  }
 }
 assert.deepEqual(matches,[]);
});
