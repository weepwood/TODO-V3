import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {watchReviewIndexes} from '../src/features/workspaces/review-index.ts';

function fixture(){
 const pending=[],published=[];
 let notify=null;
 const close=watchReviewIndexes({
  subscribe(listener){notify=listener;return ()=>{notify=null}},
  indexMaintenanceStatus(){return new Promise((resolve,reject)=>pending.push({resolve,reject}))}
 },index=>published.push(index));
 const finish=(...ready)=>pending.shift().resolve(Array.from({length:12},(_,i)=>ready.includes(i)));
 return {pending,published,close,finish,notify:()=>notify?.()};
}

test('回顾索引通知合并同一批变化，读取期间的新变化保留最后一次检查',async()=>{
 const f=fixture();
 await nextTurn();
 assert.equal(f.pending.length,1);
 for(let i=0;i<12;i++)f.notify();
 f.finish(8,9);await nextTurn();
 assert.equal(f.pending.length,1);
 f.finish(8,9,10);await nextTurn();
 const ready=f.published.at(-1),n=f.published.length;
 assert.ok(ready);
 for(let i=0;i<12;i++)f.notify();
 await nextTurn();assert.equal(f.pending.length,1);
 f.finish(0,1,8,9,10);await nextTurn();
 assert.equal(f.published.length,n);
 f.notify();await nextTurn();f.finish(8,9,10,11);await nextTurn();
 const next=f.published.at(-1);
 assert.notEqual(next.summary,ready.summary);
 assert.notEqual(next.plans,ready.plans);
 assert.equal(next.evidence,ready.evidence);
 f.close();
});

test('并发分区只在最后一项结束后复核一次，退订后丢弃迟到结果',async()=>{
 const f=fixture();await nextTurn();f.finish();await nextTurn();
 const index=f.published[0];
 const a=index.begin(),b=index.begin();
 a();a();await nextTurn();assert.equal(f.pending.length,0);
 b();await nextTurn();assert.equal(f.pending.length,1);
 f.close();f.finish(11);f.notify();await nextTurn();
 assert.equal(f.pending.length,0);assert.equal(f.published.length,1);
});

test('首次状态读取失败允许重试，后续短暂失败保留已确认的就绪状态',async()=>{
 const f=fixture();await nextTurn();
 f.pending.shift().reject(Error(''));await nextTurn();
 assert.match(f.published.at(-1).error,/回顾索引/);
 f.published.at(-1).retry();await nextTurn();
 f.pending.shift().reject(Error('synthetic unavailable'));await nextTurn();
 assert.match(f.published.at(-1).error,/synthetic unavailable/);
 f.published.at(-1).retry();await nextTurn();
 f.finish(10);await nextTurn();const ready=f.published.at(-1);
 assert.ok(!ready.error);
 f.notify();await nextTurn();f.pending.shift().reject(Error('synthetic transient'));await nextTurn();
 assert.equal(f.published.at(-1),ready);
 f.notify();await nextTurn();f.finish(11);await nextTurn();
 assert.notEqual(f.published.at(-1).evidence,ready.evidence);
 f.close();
});
