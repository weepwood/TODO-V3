import assert from 'node:assert/strict';
import test from 'node:test';
import {buildReview} from '../src/core/task-review.js';
import {goalProgressAt} from '../src/core/review-insights.js';
import {makeVisual,reviewTrend} from '../src/core/review-visual.js';

const date='2024-02-29',period={since:date,until:date};
const local=(h,m)=>new Date(2024,1,29,h,m).toISOString();
function reportData(offset=0){
 const tasks=[{id:'one',listId:'a',title:'Bound',date,status:'completed',completedAt:local(12,0),points:4,duration:10}];
 const sessions=[64996,64996,64996,64996,64996,65020+offset].map((ms,i)=>{
  const startedAt=local(9,2*i);
  return {id:String(i),taskId:'one',mode:'stopwatch',startedAt,endedAt:new Date(Date.parse(startedAt)+ms).toISOString(),seconds:ms/1000};
 });
 return {tasks,sessions,lists:[{id:'a',name:'List'}],habits:[],calendarEvents:[],reviewEvidence:'v3'};
}
for(const [offset,expected] of [[-1,6],[0,7],[1,7]])test('V3 回顾以整毫秒汇总后取整，六分半边界 '+offset+' ms',()=>{
 const data=reportData(offset);
 for(const sessions of [data.sessions,[...data.sessions].reverse()]){
  const input={...data,sessions};
  const report=buildReview(input,period,new Set()),visual=makeVisual(input,report);
  assert.equal(report.focusMinutes,expected);
  assert.equal(visual.metrics.focusMinutes,expected);
  assert.equal(visual.trend[0].focusMinutes,expected);
  assert.deepEqual(reviewTrend(input,period),visual.trend);
  assert.equal(visual.lists[0].actual,expected);
  assert.equal(visual.months.at(-1).focusMinutes,expected);
  assert.equal(visual.insights.yearlyFocus,expected);
  assert.equal(visual.insights.monthlyFocus,expected);
  assert.equal(goalProgressAt(input,date).monthlyFocus,expected);
  assert.equal(visual.insights.matched,1);
  assert.equal(visual.insights.actual,expected);
  assert.equal(visual.insights.bias,expected-10);
  assert.equal(visual.insights.medianError,3.5);
 }
});

test('V3 任务完成后的专注计入当日与目标，只将完成前结束的部分纳入估时偏差',()=>{
 const data=reportData();
 data.sessions.push({taskId:'one',mode:'focus',seconds:60,startedAt:local(11,59),endedAt:local(12,1)});
 data.sessions.push({taskId:'one',mode:'break',seconds:60,startedAt:local(10,30),endedAt:local(10,31)});
 const v=makeVisual(data,buildReview(data,period,new Set()));
 assert.equal(v.metrics.focusMinutes,8);
 assert.equal(v.insights.monthlyFocus,8);
 assert.equal(v.insights.actual,7);
 assert.equal(v.insights.bias,-3);
});

test('旧报告保留秒精度，不把无结束时间的记录套用 V3 偏差筛选',()=>{
 const data=reportData();
 delete data.reviewEvidence;
 data.sessions=[{taskId:'one',mode:'focus',seconds:89.9999,startedAt:local(10,30)}];
 const v=makeVisual(data,buildReview(data,period,new Set()));
 assert.equal(v.metrics.focusMinutes,1);
 assert.equal(v.insights.yearlyFocus,1);
 assert.equal(v.insights.actual,1);
 assert.equal(v.insights.matched,1);
});

test('多任务偏差按原始时长汇总，偶数个样本的中位误差保留一位小数',()=>{
 const data=reportData();
 data.tasks.push({...data.tasks[0],id:'two',duration:2});
 data.sessions=[
  {taskId:'one',mode:'focus',seconds:619.2,startedAt:local(9,0),endedAt:local(9,11)},
  {taskId:'two',mode:'focus',seconds:136.8,startedAt:local(9,15),endedAt:local(9,18)},
 ];
 const r=makeVisual(data,buildReview(data,period,new Set()));
 assert.equal(r.insights.matched,2);
 assert.equal(r.insights.actual,13);
 assert.equal(r.insights.estimated,12);
 assert.equal(r.insights.bias,1);
 assert.equal(r.insights.medianError,0.3);
});
