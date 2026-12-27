import test from 'node:test';
import assert from 'node:assert/strict';
import {baselineComparison,baselineTask,periodBaselineComparison} from '../src/core/v3/plan-baseline.ts';
import {shiftDay} from '../src/core/v3/planning.ts';

const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const at=(date,time)=>date+'T'+time+':00.000Z';
const task=(n,date,extra={})=>({
 id:id(n),revision:'1',status:'pending',title:'任务 '+n,completedAt:null,
 start:{kind:'date',date},deadline:null,durationMinutes:30,...extra
});
function frozen(date,rows,zone='UTC',capturedAt=at(date,'08:00')){
 return {format:1,date,zone,capturedAt,cursor:'0',viewVersion:'1',tasks:rows.map(baselineTask)};
}
function focus(n,date,start,end,seconds=600){
 return {taskId:id(n),startedAt:at(date,start),endedAt:at(date,end),seconds};
}

test('跨日重复计划保留每个任务日，专注只计在完成日且只统计冻结后的完整区间',()=>{
 const first='2026-12-01',second='2026-12-02',third='2026-12-03',last='2026-12-04';
 const a=frozen(first,[task(1,first),task(2,first)]),b=frozen(third,[task(1,third,{durationMinutes:50}),task(3,third)]);
 const period=periodBaselineComparison(first,last,[a,b],[second]);
 const done=task(1,third,{durationMinutes:90,revision:'3',status:'completed',completedAt:at(third,'12:00')});
 period.task(done);period.task(task(2,first));period.task(task(3,third,{status:'deleted'}));
 done.start.date=first;done.completedAt=at(first,'12:00');
 for(const fact of [
  focus(1,first,'08:00','08:10'),focus(1,third,'07:59','08:09'),focus(1,third,'11:59','12:09'),
  focus(1,third,'08:10','08:20',599.999),focus(1,third,'08:00','08:10',599.001),
  focus(2,first,'10:00','10:10'),focus(3,third,'10:00','10:10')
 ])period.focusFact(fact);
 const result=period.result();
 assert.deepEqual(result.dates.map(d=>[d.state,d.planned,d.completed,d.changed,d.missing,d.matched]),[
  ['frozen',2,0,1,0,0],['other-zone',null,null,null,null,null],['frozen',2,1,1,1,1],['missing',null,null,null,null,null]
 ]);
 assert.equal(result.planned,4);assert.equal(result.plannedMinutes,140);
 assert.equal(result.estimated,50);assert.equal(result.recorded,1199/60);
 assert.equal(result.bias,1199/60-50);
 period.focusFact(focus(1,third,'08:05','08:06',60));
 assert.equal(period.result().matched,0);assert.equal(period.result().bias,null);
});

test('纽约时钟回拨日按绝对时刻分辨重复时刻，跨日完成不会回填计划',()=>{
 const date='2026-11-01',zone='America/New_York';
 const base=frozen(date,[task(1,date),task(2,date)],zone,at(date,'04:00'));
 const daily=baselineComparison(base);
 const done=task(1,date,{status:'completed',completedAt:at(date,'06:45')});
 daily.task(done);daily.task(task(2,date,{status:'completed',completedAt:at('2026-11-02','05:00')}));
 done.start.date='2026-10-31';
 daily.focusFact(focus(1,date,'05:20','05:30'));
 daily.focusFact(focus(1,date,'06:20','06:30'));
 const result=daily.result();
 assert.equal(result.rows[0].current.start.date,date);assert.equal(result.rows[0].changed,false);
 assert.equal(result.completed,1);assert.equal(result.recorded,20);assert.equal(result.estimated,30);
 assert.equal(result.rows[1].outcome,'not-completed');
});

test('多日计划的时区投影、任务快照和专注日期转换不随结转天数倍增',()=>{
 const first='2026-01-01',last='2026-01-31';
 const values=Array.from({length:31},(_,i)=>{
  const date=shiftDay(first,i);return frozen(date,[task(1,date)]);
 });
 const Native=Intl.DateTimeFormat,parts=Native.prototype.formatToParts,copy=globalThis.structuredClone;
 let copies=0,dates=0,formatters=0;
 try{
  globalThis.structuredClone=(...args)=>{copies++;return copy(...args)};
  Native.prototype.formatToParts=function(...args){dates++;return parts.apply(this,args)};
  Intl.DateTimeFormat=new Proxy(Native,{construct(target,args){formatters++;return Reflect.construct(target,args)}});
  const period=periodBaselineComparison(first,last,values,[]);
  period.task(task(1,last,{status:'completed',completedAt:at(last,'20:00')}));
  for(let i=0;i<10;i++)period.focusFact(focus(1,last,(10+i)+':00',(10+i)+':10'));
  const result=period.result();
  assert.equal(result.planned,31);assert.equal(result.completed,1);assert.equal(result.recorded,100);
 }finally{globalThis.structuredClone=copy;Intl.DateTimeFormat=Native;Native.prototype.formatToParts=parts}
 assert.ok(copies<=3&&dates<=43&&formatters<=2,JSON.stringify({copies,dates,formatters}));
});

test('冻结区间拒绝重复计数、越界日期、混入其他时区及损坏的任务记录',()=>{
 const first='2026-12-01',last='2026-12-02';
 const a=frozen(first,[task(1,first)]),b=frozen(last,[task(1,last)]);
 const invalid=[
  [first,last,[a,a],[]],[first,last,[a],[first]],[first,last,[a],[last,last]],
  [first,last,[a],['2026-12-03']],[first,first,[a,b],[]],[last,first,[],[]],
  [first,last,[a,{...b,zone:'Asia/Tokyo'}],[]],[first,last,[a,{...b,tasks:a.tasks}],[]],
  [first,'2027-01-01',[],[]]
 ];
 for(const args of invalid)assert.throws(()=>periodBaselineComparison(...args).result(),/baseline|基线/);
});
