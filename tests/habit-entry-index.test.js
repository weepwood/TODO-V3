import test from 'node:test';
import assert from 'node:assert/strict';
import {habitEntryIndex,habitEntryBounds,HABIT_AMOUNT_MAX} from '../src/features/tasks/v3/habit-entry-ui.ts';
import {HABIT_JOURNAL_LIMIT} from '../src/core/v3/contracts.ts';

test('逐笔数量只汇总一次，保留更正、删除、专注与旧总量的边界',()=>{
 const entries=[
  {revision:'1',kind:'manual',delta:7},
  {revision:'2',kind:'manual',delta:2},
  {revision:'3',kind:'adjust',source:'1',delta:-2},
  {revision:'4',kind:'adjust',source:'2',delta:-2},
  {revision:'5',kind:'focus',source:'focus',delta:4},
  {revision:'6',kind:'correction',delta:-10}
 ];
 const row={amount:2,journal:{base:3,entries}};
 const find=habitEntryIndex(row);
 assert.deepEqual(find('1'),{amount:5,bounds:{min:3,max:HABIT_AMOUNT_MAX,previous:5}});
 assert.deepEqual(find('2'),{amount:0,bounds:null});
 for(const id of ['3','4','5','6','7'])assert.equal(find(id),null);
 assert.equal(habitEntryBounds(row,'2'),null);
 assert.equal(habitEntryIndex({amount:42})('1'),null);
 const newer={...row,amount:HABIT_AMOUNT_MAX,journal:{...row.journal,entries:[...entries,{revision:'7',kind:'manual',delta:HABIT_AMOUNT_MAX-2}]}};
 assert.deepEqual(habitEntryBounds(newer,'1'),{min:0,max:5,previous:5});
 assert.equal(find('7'),null);
});

test('流水接近上限时所有单笔共享一次遍历，满额仍显示数量且不能编辑',()=>{
 let visits=0;
 const entries=Array.from({length:HABIT_JOURNAL_LIMIT},(_,i)=>({
  revision:String(i+1),get kind(){visits++;return 'manual'},delta:1
 }));
 for(const n of [HABIT_JOURNAL_LIMIT-1,HABIT_JOURNAL_LIMIT]){
  visits=0;
  const row={amount:n,journal:{base:0,entries:entries.slice(0,n)}};
  const find=habitEntryIndex(row);
  for(let i=1;i<=n;i++){
   const item=find(String(i));
   assert.equal(item.amount,1);
   assert.equal(item.bounds===null,n===HABIT_JOURNAL_LIMIT);
  }
  assert.equal(visits,n);
 }
});
