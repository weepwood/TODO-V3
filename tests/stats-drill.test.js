import test from 'node:test';
import assert from 'node:assert/strict';
import {activityComparison,activityDay,focusDistribution,exactFocusComparison,prepareActivity} from '../src/core/stats-drill.js';
import {initialState,newTask} from '../src/core/domain.js';
test('区间对照严格等长、跨月日期连续、零值保留',()=>{
 const rows=activityComparison('2026-03-03',7,{'2026-03-03':3,'2026-02-24':2});
 assert.equal(rows.length,7);assert.deepEqual(rows.at(-1),{date:'2026-03-03',previousDate:'2026-02-24',current:3,previous:2});assert.equal(rows[0].current,0);assert.equal(rows[0].previousDate,'2026-02-18');assert.deepEqual(activityComparison('bad',7,{}),[]);
});
test('日期明细按完成/专注开始日期与清单过滤，历史删除及休息排除',()=>{
 const d=initialState(),date='2026-11-25',a={...newTask('A','work',date),status:'completed',completedAt:date+'T12:00:00'},b={...a,id:'b',listId:'personal'},c={...a,id:'c',deletedAt:date+'T13:00:00'};
 d.tasks=[a,b,c];d.sessions=[{taskId:a.id,seconds:90,mode:'focus',startedAt:date+'T09:00:00'},{taskId:a.id,seconds:300,mode:'break',startedAt:date+'T10:00:00'},{taskId:'c',seconds:1800,mode:'focus',startedAt:date+'T11:00:00'}];
 assert.equal(activityDay(d,date,'work').tasks.length,1);assert.equal(activityDay(d,date,'work').focusMinutes,2);assert.equal(activityDay(d,date).focusMinutes,32);assert.equal(activityDay(d,date).sessions[1].title,'未绑定或已移除任务');
});

test('区间投入先累计有效秒数再舍入，清单与未绑定来源守恒',()=>{
 const data={tasks:[{id:'a',listId:'work'},{id:'b',listId:'life'},{id:'c',listId:'work',deletedAt:'2026-12-09'}],lists:[{id:'work',name:'Work'},{id:'life',name:'Life'}],sessions:[]};
 const add=(taskId,day,seconds,mode='focus')=>data.sessions.push({taskId,startedAt:day+'T12:00:00',seconds,mode});
 add('a','2026-12-09',31);add('a','2026-12-10',31);add('b','2026-12-10',31);add('c','2026-12-10',20);add(null,'2026-12-10',7);
 add('a','2026-12-03',29);add('a','2026-12-04',29);add('a','2026-12-10',300,'break');
 const all=focusDistribution(data,'2026-12-04','2026-12-10');
 assert.equal(all.seconds,149);assert.equal(all.count,6);
 assert.deepEqual(all.rows.map(r=>[r.id,r.seconds,r.count]),[['work',91,3],['life',31,1],['unknown',27,2]]);
 const work=focusDistribution(data,'2026-12-04','2026-12-10','work');
 const rounded=Object.fromEntries(Object.entries(work.daily).map(([d,s])=>[d,Math.round(s/60)]));
 const rows=activityComparison('2026-12-10',7,rounded);
 assert.equal(rows.reduce((n,r)=>n+r.current,0),2);
 assert.deepEqual(exactFocusComparison(rows,work.daily),{current:2,previous:0});
 const short=focusDistribution(data,'2026-12-09','2026-12-10','work');
 assert.equal(short.seconds,62);assert.equal(Math.round(short.seconds/60),1);
 const noPrior=activityComparison('2026-12-10',7,{'2026-12-09':1,'2026-12-10':1});
 assert.deepEqual(exactFocusComparison(noPrior,{'2026-12-09':31,'2026-12-10':31,'2026-12-02':29,'2026-12-03':29}),{current:1,previous:1});
 assert.equal(activityDay(data,'2026-12-10').sessions.find(s=>s.taskId==='c').availableTask,false);
 assert.equal(activityDay(data,'2026-12-10').sessions.find(s=>s.taskId==='a').availableTask,true);
});


test('日期活动视图与原查询一致，重复日期及范围交互无需重读源数组',()=>{
 const tasks=[],sessions=[],lists=[{id:'work',name:'Work'},{id:'life',name:'Life'}];
 for(let i=0;i<10000;i++){
  const date='2026-12-'+String(i%10+1).padStart(2,'0'),id='t'+i;
  tasks.push({id,title:'Task '+i,listId:i%2?'work':'life',status:i%3?'completed':'pending',completedAt:date+'T12:00:00',deletedAt:i%7===0?date:null});
  sessions.push({id:'s'+i,taskId:i%11===0?null:id,startedAt:date+'T09:00:00',seconds:60+(i%3),mode:i%5===0?'break':'focus'});
 }
 const data={tasks,sessions,lists};
 for(const list of ['all','work','life','missing']){
  const view=prepareActivity(data,list,true);
  for(const date of ['2026-12-01','2026-12-05','2026-12-10','2026-12-11'])assert.deepEqual(view.day(date),activityDay(data,date,list));
  for(const [since,until] of [['2026-12-04','2026-12-10'],['2026-12-01','2026-12-10']]){
   const range=view.range(since,until),original=focusDistribution(data,since,until,list);
   assert.deepEqual(range.investment,original);
   assert.equal(range.completed,tasks.filter(t=>!t.deletedAt&&t.status==='completed'&&(list==='all'||t.listId===list)&&t.completedAt.slice(0,10)>=since&&t.completedAt.slice(0,10)<=until).length);
  }
 }
 let accesses=0;
 const instrument=a=>new Proxy(a,{get(target,key,receiver){if(typeof key==='string'&&/^\d+$/.test(key))accesses++;return Reflect.get(target,key,receiver)}});
 const measured={...data,tasks:instrument(tasks),sessions:instrument(sessions)},dates=Array.from({length:10},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0'));
 for(const date of dates)activityDay(measured,date,'all');
 const before=accesses;accesses=0;const view=prepareActivity(measured,'all',true),initial=accesses;
 for(const date of dates)view.day(date);view.range(dates[0],dates.at(-1));
 assert.equal(before,200000);assert.equal(initial,20000);assert.equal(accesses,initial);
 console.log('V3_ACTIVITY_SOURCE_ACCESSES previous='+before+' prepared='+initial+' after_prepare='+ (accesses-initial));
 const fractional=prepareActivity({tasks:[],lists:[],sessions:[{startedAt:'2026-12-01T09:00:00',seconds:60.001},{startedAt:'2026-12-02T09:00:00',seconds:89.999}]},'all',true);
 assert.equal(fractional.range('2026-12-01','2026-12-02').investment.seconds,150);
 assert.equal(exactFocusComparison([{date:'2026-12-01'},{date:'2026-12-02'}],fractional.daily,true).current,3);
});
