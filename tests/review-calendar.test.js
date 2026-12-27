import assert from 'node:assert/strict';
import test from 'node:test';
import {reviewPeriod} from '../src/core/task-review.js';
import {previousComparablePeriod} from '../src/core/review-visual.js';
import {readReviewMetrics,readReviewLongTrend} from '../src/services/v3/review-partitions.ts';

test('月报只使用日历标签，跨越本地跳过的日期时不能多出下一月的记录',()=>{
 const before=process.env.TZ;
 try{
  process.env.TZ='Pacific/Kiritimati';
  assert.deepEqual(reviewPeriod('1994-12-20','1995-01-10','month'),{since:'1994-12-01',until:'1994-12-31'});
  assert.deepEqual(reviewPeriod('2024-02-01','2024-03-01','month'),{since:'2024-02-01',until:'2024-02-29'});
  assert.deepEqual(reviewPeriod('2024-02-20','2024-02-23','month'),{since:'2024-02-01',until:'2024-02-23'});
  for(const [until,expected] of [['2024-03-31','2024-02-29'],['2023-03-31','2023-02-28'],['2023-03-16','2023-02-16'],['2024-01-10','2023-12-10']]){
   assert.deepEqual(previousComparablePeriod({since:until.slice(0,7)+'-01',until},'month'),{since:expected.slice(0,7)+'-01',until:expected});
  }
 }finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before}
});

const activity='view-aggregate:month:',points='view-p2-aggregate:task:all:month:';
function monthlyData(){
 const keys=[];
 const get=async key=>{
  keys.push(key);
  if(key.startsWith(activity)){
   const v=Array(93).fill(0);
   for(let i=0;i<31;i++){v[3*i]=1;v[3*i+1]=1;v[3*i+2]=75000}
   return JSON.stringify(v);
  }
  if(key.startsWith(points)){
   const v=Array(217).fill(0);
   for(let i=0;i<31;i++){v[7*i]=1;v[7*i+4]=i%2?0:5;v[7*i+5]=i%2?4:0;v[7*i+6]=1}
   return JSON.stringify(v);
  }
 };
 return {keys,get};
}
for(const [end,monthDays,yearDays,reads] of [
 ['2026-12-31',[31,31,30,31,30,31],365,18],
 ['2024-02-29',[30,31,30,31,31,29],60,12],
 ['2026-01-02',[31,30,31,30,31,2],2,12],
 ['1900-01-02',[0,0,0,0,0,2],2,2],
])test('半年趋势按月读取活动与积分，固定截止日 '+end,async()=>{
 const tx=monthlyData();
 const {months,goalProgress}=await readReviewLongTrend(tx,end);
 assert.deepEqual(months.map(m=>m.completed),monthDays);
 assert.deepEqual(months.map(m=>m.points),monthDays.map(n=>Math.ceil(n/2)*5-Math.floor(n/2)*4));
 assert.deepEqual(months.map(m=>m.focusMinutes),monthDays.map(n=>Math.round(n*1.25)));
 assert.equal(months.at(-1).month,end.slice(0,7));
 assert.deepEqual(goalProgress,{month:end.slice(0,7),monthlyCompleted:monthDays.at(-1),monthlyFocus:Math.round(monthDays.at(-1)*1.25),yearlyCompleted:yearDays,yearlyFocus:Math.round(yearDays*1.25)});
 assert.equal(tx.keys.length,reads);
 assert.equal(new Set(tx.keys).size,reads);
 assert.ok(tx.keys.every(k=>k.startsWith(activity)||k.startsWith(points)));
 assert.ok(!tx.keys.some(k=>k.includes('1899')));
});

test('回顾区间保留效率数据，省去未展示的终身积分读取',async()=>{
 const tx=monthlyData();
 const result=await readReviewMetrics(tx,{since:'2024-01-31',until:'2024-02-03'});
 assert.equal(result.efficiency.planned,4);
 assert.equal(result.points,11);
 assert.equal(result.trend.length,4);
 assert.equal(tx.keys.filter(k=>k.includes('task:all:late:')).length,3);
 assert.ok(!tx.keys.some(k=>k.includes('task:all:year')));
});

test('半年趋势尊重取消信号，不继续探测其余月份，损坏的月向量不能发布',async()=>{
 const controller=new AbortController();
 let reads=0;
 const get=async()=>{reads++;controller.abort()};
 await assert.rejects(readReviewLongTrend({get},'2026-12-31',controller.signal),{name:'AbortError'});
 assert.equal(reads,1);
 for(const prefix of [points,activity]){
  await assert.rejects(readReviewLongTrend({get:async k=>k.startsWith(prefix)?'[0]':undefined},'2024-02-29'),/invalid statistics aggregate bucket/);
 }
});
