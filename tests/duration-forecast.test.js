import test from 'node:test';
import assert from 'node:assert/strict';
import {durationSamples,durationForecast,durationDiagnostics} from '../src/core/duration-forecast.js';
import {shiftDay} from '../src/core/domain.js';
const today='2026-11-26';
test('时长样本排除无效、休息、未来及完成后记录，保留清单范围',()=>{
 const t={id:'a',status:'completed',listId:'work',duration:30,completedAt:today+'T12:00:00'};
 const s={taskId:'a',mode:'focus',seconds:3600,startedAt:today+'T09:00:00'};
 const data={tasks:[t,{...t,id:'b',deletedAt:today}],sessions:[s,{...s,mode:'break'},{...s,startedAt:today+'T11:30:00'},{...s,startedAt:'2026-11-27T09:00:00'},{...s,taskId:'b'}]};
 assert.equal(durationSamples(data,today)[0].actual,60);assert.equal(durationSamples(data,today,'other').length,0);
});
test('预测样本门槛、经验分位数、时间回测及基线',()=>{
 const rows=Array.from({length:12},(_,i)=>({date:shiftDay(today,i-11),estimate:30,actual:60}));
 assert.equal(durationForecast(rows.slice(0,9),30),null);
 assert.deepEqual(durationForecast(rows,20),{count:12,median:40,low:40,high:40});
 const d=durationDiagnostics(rows);assert.equal(d.evaluated,2);assert.equal(d.coverage,100);assert.equal(d.mae,0);assert.equal(d.baselineMae,30);
 assert.equal(durationDiagnostics(rows.map(r=>({...r,date:today}))).evaluated,0);
});

test('正向计时与番茄钟均纳入，预测采用最近500项',()=>{
 const task={id:'a',status:'completed',duration:30,completedAt:today+'T12:00:00'};
 const data={tasks:[task],sessions:[{taskId:'a',mode:'stopwatch',seconds:600,startedAt:today+'T09:00:00'},{taskId:'a',mode:'focus',seconds:1200,startedAt:today+'T10:00:00'}]};
 assert.equal(durationSamples(data,today)[0].actual,30);
 const samples=[...Array.from({length:501},()=>({actual:1,estimate:30})),...Array.from({length:500},()=>({actual:60,estimate:30}))];
 assert.equal(durationForecast(samples,30).median,60);assert.equal(durationForecast(samples,30).count,500);
});

test('真实结束时刻与有效时长分离，暂停跨越任务完成时间不纳入，重叠墙钟区间排除',()=>{
 const task={id:'a',status:'completed',duration:30,completedAt:today+'T12:00:00'};
 const paused={taskId:'a',mode:'focus',seconds:600,startedAt:today+'T09:00:00',endedAt:today+'T10:00:00'};
 const after={...paused,startedAt:today+'T11:30:00',endedAt:today+'T12:30:00'};
 const data={tasks:[task],sessions:[],forecastSessions:[paused,after]};
 assert.equal(durationSamples(data,today)[0].actual,10);
 assert.equal(durationSamples({...data,forecastSessions:[paused,{...paused,startedAt:today+'T09:30:00',endedAt:today+'T09:40:00'}]},today).length,0);
 for(const malformed of [{...paused,endedAt:null},{...paused,endedAt:'bad'},{...paused,seconds:3601}])assert.equal(durationSamples({...data,forecastSessions:[malformed]},today).length,0);
});

test('冻结估时样本只采用完成当日且不晚于首个专注的基线，拒绝晚冻结及其他日期',async()=>{
 const {frozenDurationSamples}=await import('../src/core/duration-forecast.js');
 const samples=Array.from({length:12},(_,i)=>({id:'t'+i,date:shiftDay(today,i-11),firstFocus:Date.parse(shiftDay(today,i-11)+'T10:00:00'),estimate:90,actual:60}));
 const frozenEstimates=samples.map(s=>({id:s.id,date:s.date,capturedAt:s.date+'T08:00:00',estimate:30}));
 const selected=frozenDurationSamples({frozenEstimates},samples);
 assert.equal(selected.length,12);assert.equal(durationForecast(selected,20).median,40);assert.equal(durationDiagnostics(selected).evaluated,2);
 assert.equal(samples[0].estimate,90);
 const b=frozenEstimates.slice();b[0]={...b[0],capturedAt:b[0].date+'T11:00:00'};b[1]={...b[1],date:'2026-01-01'};
 assert.equal(frozenDurationSamples({frozenEstimates:b},samples).length,10);
 assert.equal(durationForecast(frozenDurationSamples({frozenEstimates:b.slice(0,11)},samples),20),null);
 assert.deepEqual(frozenDurationSamples({},samples),[]);
});
