import test from 'node:test';
import assert from 'node:assert/strict';
import {durationSamples,durationForecast,durationDiagnostics} from '../src/core/duration-forecast.js';
import {shiftDay} from '../src/core/civil-date.ts';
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

test('同一完成日只读取一次训练比例，按各任务原估时缩放后再舍入',()=>{
 let reads=0;
 const history=Array.from({length:500},()=>Object.freeze({
  date:'2024-12-29',estimate:7,get actual(){reads++;return 3}
 }));
 const today=Array.from({length:200},(_,i)=>Object.freeze({date:'2024-12-30',estimate:7*(i+1),actual:3*(i+1)}));
 const rows=Object.freeze([...history,...today]);
 const result=durationDiagnostics(rows);
 assert.equal(result.evaluated,200);
 assert.equal(result.coverage,100);
 assert.equal(result.mae,0);
 assert.equal(result.baselineMae,402);
 assert.deepEqual(result.weeks,[
  {week:'2024-12-23',count:500,estimated:3500,actual:1500},
  {week:'2024-12-30',count:200,estimated:140700,actual:60300}
 ]);
 assert.ok(reads<=history.length*3,'相同训练区间重复读取了历史样本 '+reads+' 次');
});

test('回测在跨日、跨周和闰日只采用更早日期，逐项对照最近 200 次独立预测',()=>{
 const days=['2024-02-18','2024-02-19','2024-02-28','2024-02-29','2024-03-01','2024-03-04'];
 const rows=days.flatMap((date,i)=>Array.from({length:[494,6,10,82,85,98][i]},(_,j)=>({
  date,estimate:2+(j*17+i)%101,actual:(5+(j*237+i*41)%799)/10
 })));
 const expected=rows.slice(-200).map(row=>{
  const forecast=durationForecast(rows.filter(other=>other.date<row.date),row.estimate);
  assert.equal(forecast.count,500);
  return {covered:row.actual>=forecast.low&&row.actual<=forecast.high,
   error:Math.abs(row.actual-forecast.median),baseline:Math.abs(row.actual-row.estimate)};
 });
 const mean=(key,factor=1)=>Math.round(expected.reduce((n,s)=>n+Number(s[key]),0)*factor*10/expected.length)/10;
 const d=durationDiagnostics(rows);
 assert.equal(d.evaluated,expected.length);
 assert.equal(d.coverage,mean('covered',100));
 assert.equal(d.mae,mean('error'));
 assert.equal(d.baselineMae,mean('baseline'));
 assert.deepEqual(d.weeks.map(w=>[w.week,w.count]),[['2024-02-12',494],['2024-02-19',6],['2024-02-26',177],['2024-03-04',98]]);
});

test('预测先截取最近 500 项再检查有效比例，样本不足时不回填较早记录',()=>{
 const valid={date:'2024-05-27',actual:60,estimate:30};
 const recent=Array.from({length:500},(_,i)=>i<9?valid:{...valid,estimate:0});
 const rows=[valid,...recent];
 assert.equal(durationForecast(rows,20),null);
 const next={...valid,date:'2024-05-28'};
 assert.equal(durationDiagnostics([...rows,next,next]).evaluated,0);
 recent[9]=valid;
 assert.deepEqual(durationForecast([valid,...recent],20),{count:10,median:40,low:40,high:40});
 assert.equal(durationDiagnostics([valid,...recent,next,next]).evaluated,2);
});

test('估时逐条读取和完整统计使用相同的180天窗口，重复生成结果不重复累计',async()=>{
 const {durationSampleAccumulator}=await import('../src/core/duration-samples.ts');
 const stream=durationSampleAccumulator(today),tasks=[],forecastSessions=[];
 for(const [i,n] of [179,180,0,-1,0].entries()){
  const date=shiftDay(today,-n),id='sample-'+i,completedAt=date+'T12:00';
  tasks.push({id,status:'completed',duration:30,completedAt});
  stream.completed(id,Date.parse(completedAt),30);
  const focus={taskId:id,mode:'focus',startedAt:date+'T08:00',endedAt:date+'T10:00',seconds:2400.499};
  const running={taskId:id,mode:'stopwatch',startedAt:date+'T10:00',seconds:600.001};
  forecastSessions.push(running,focus);stream.session(running);stream.session(focus);
 }
 const first=stream.result();
 assert.deepEqual(first.map(r=>r.id),['sample-0','sample-2','sample-4']);
 assert.ok(first.every(s=>Math.abs(s.actual-3000.5/60)<1e-9));
 assert.deepEqual(first,durationSamples({tasks,forecastSessions,sessions:[]},today));
 assert.deepEqual(stream.result(),first);
 stream.session(forecastSessions[0]);
 assert.deepEqual(stream.result().map(r=>r.id),['sample-2','sample-4']);
 assert.equal(first.length,3);
});
