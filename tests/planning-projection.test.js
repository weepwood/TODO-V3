import test from 'node:test';
import assert from 'node:assert/strict';
import {blockSpan,planSegments,planningMatcher,planningProjection} from '../src/core/v3/planning.ts';
import {calendarFacts,calendarDateProjector,calendarFactDate,calendarGestureCommand} from '../src/core/v3/calendar-view.ts';
import {planningDay} from '../src/features/tasks/v3/planning-day.ts';

const date=d=>({kind:'date',date:d});
const floating=dateTime=>({kind:'floating',dateTime});
const instant=timestamp=>({kind:'instant',timestamp});
const task=(id,fields={})=>({id,title:id,status:'pending',listId:'inbox',start:null,deadline:null,durationMinutes:30,...fields});
const zone='America/New_York';
const query=day=>({mode:'day',day,timeZone:zone,listId:null});
function local(run){
 const before=process.env.TZ;
 try{process.env.TZ=zone;run()}finally{if(before===undefined)delete process.env.TZ;else process.env.TZ=before}
}

test('日期投影保留跨午夜边界、夏令时缺失与重复时刻，以及非本地浮动时间',()=>local(()=>{
 const p=planningProjection(zone);
 const start=floating('2026-12-05T23:45');
 assert.deepEqual(p.blockSpan(start,15),{from:'2026-12-05',to:'2026-12-05'});
 assert.deepEqual(blockSpan(start,16,zone),{from:'2026-12-05',to:'2026-12-06'});
 assert.equal(p.timestamp(floating('2026-03-08T02:30')),null);
 assert.equal(p.timestamp(floating('2026-11-01T01:30')),null);
 assert.equal(p.timestamp(floating('2026-03-08T01:30')),Date.parse('2026-03-08T06:30:00.000Z'));
 assert.equal(planningProjection('Asia/Tokyo').timestamp(start),null);
 assert.deepEqual(blockSpan(start,120,'Asia/Tokyo'),{from:'2026-12-05',to:'2026-12-05'});
 const rows=['2026-03-08T02:30','2026-11-01T01:30'].map(dt=>task(dt,{start:floating(dt)}));
 for(const fact of calendarFacts(rows,[],'1',zone)){
  assert.equal(fact.editable,false);assert.equal(fact.allDay,true);
  assert.match(fact.title,/时刻待确认/);
 }
 const row=task('a',{start}),gesture=calendarFacts([row],[],'1',zone)[0].extendedProps.gesture;
 assert.ok(gesture);
 process.env.TZ='UTC';
 assert.throws(()=>calendarGestureCommand(row,gesture,'1',zone,'move',{date:'2026-12-06',time:'10:00',minutes:30,allDay:false}),/时区/);
 assert.equal(planningProjection(zone).timestamp(start),null);
}));

test('日视图保持任务标记顺序、补充段身份与日历事件的排他结束日期',()=>local(()=>{
 const dateKey='2026-12-06',segment={id:'segment',dateTime:'2026-12-05T23:50',minutes:15};
 const carry=task('carry',{start:instant('2026-12-06T04:40:00.000Z'),plan:{minutes:30,segments:[segment]}});
 const rows=[carry,task('span',{start:date('2026-12-05'),deadline:date('2026-12-07')}),
  task('both',{start:date(dateKey),deadline:date(dateKey)}),task('due',{deadline:date(dateKey)}),
  task('completed',{status:'completed',start:date(dateKey),plan:{segments:[segment]}})];
 const events=[{id:'yesterday',start:date('2026-12-05'),end:date(dateKey)},
  {id:'late',start:floating('2026-12-05T23:00'),end:floating('2026-12-06T00:01')}];
 const view=planningDay(rows,events,dateKey,zone);
 assert.deepEqual(view.markers.map(m=>[m.row.id,m.label]),[
  ['span',' · 计划区间'],['both',' · 开始/截止'],['due',' · 截止'],['completed',' · 开始'],
  ['carry',' · 主时间块延续'],['carry',' · 补充段 2026-12-05T23:50 (15 分钟)']
 ]);
 assert.equal(view.markers.at(-1).key,segment.id);
 assert.equal(view.byId.get(carry.id),carry);
 assert.deepEqual(view.events,[events[1]]);
 assert.deepEqual(planSegments(carry,zone),[{...segment,from:'2026-12-05',to:dateKey}]);
 const match=planningMatcher(query(dateKey));
 assert.equal(match.task(carry),true);
 assert.deepEqual(events.map(match.event),[false,true]);
 assert.equal(match.task({...carry,status:'completed'}),false);
 assert.equal(match.task({...carry,status:'deleted'}),false);
}));

test('单次查询、日期网格、日历和年度标记的时区格式化器数量与任务量无关',()=>local(()=>{
 const rows=Array.from({length:80},(_,i)=>task('r'+i,{
  start:floating('2026-12-04T10:00'),
  plan:{minutes:20,segments:Array.from({length:6},(_,j)=>({id:'s'+j,dateTime:'2026-12-05T23:50',minutes:30}))}
 }));
 const Native=Intl.DateTimeFormat;
 let calls=0;
 Intl.DateTimeFormat=new Proxy(Native,{
  apply(target,self,args){calls++;return Reflect.apply(target,self,args)},
  construct(target,args){calls++;return Reflect.construct(target,args)}
 });
 try{
  const selected=rows.filter(planningMatcher(query('2026-12-06')).task);
  assert.equal(selected.length,80);assert.ok(calls<=3,String(calls));calls=0;
  const missed=rows.filter(planningMatcher(query('2026-12-07')).task);
  assert.equal(missed.length,0);assert.ok(calls<=3,String(calls));calls=0;
  const grid=planningDay(rows,[],'2026-12-06',zone);
  assert.equal(grid.markers.length,480);assert.ok(calls<=2,String(calls));calls=0;
  const facts=calendarFacts(rows,[],'1',zone);
  assert.equal(facts.length,560);assert.ok(calls<=2,String(calls));calls=0;
  const days=facts.map(calendarDateProjector(zone));
  assert.equal(calls,1);
  assert.equal(days[0],calendarFactDate(facts[0],zone));
  assert.equal(days.filter(d=>d==='2026-12-05').length,480);
 }finally{Intl.DateTimeFormat=Native}
}));
