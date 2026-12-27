import test from 'node:test';
import assert from 'node:assert/strict';
import {monthDay,calendarGrid,rangeAnchor,agendaByDay} from '../src/features/mobile/v3/phone-calendar.ts';
const fact=(id,start,end,allDay=false)=>({id,title:id,start,end,allDay,extendedProps:{task:false}});
test('手机日历在闰年、跨年和月末保留最接近的日期',()=>{
 assert.equal(monthDay('2024-01-31',1),'2024-02-29');
 assert.equal(monthDay('2023-03-31',-1),'2023-02-28');
 assert.equal(monthDay('2026-12-27',1),'2027-01-27');
 assert.equal(monthDay('2027-01-01',-1),'2026-12-01');
 assert.equal(monthDay('1900-01-20',-1),null);
 assert.equal(monthDay('9998-12-12',1),null);
 const grid=calendarGrid(rangeAnchor('2026-12-01',false),'Asia/Shanghai','month');
 const week=calendarGrid(rangeAnchor('2027-01-03',true),'Asia/Shanghai','week');
 assert.equal(week.days[0],'2026-12-28');assert.equal(week.days.at(-1),'2027-01-03');
 assert.equal(grid.days[0],'2026-11-30');assert.equal(grid.days.at(-1),'2027-01-10');
 assert.equal(grid.days.length,42);assert.equal(new Set(grid.days).size,42);
});
test('手机日程在本地日界分组、按实际时刻排序，午夜结束不占用第二天',()=>{
 const facts=[
  fact('跨过午夜','2026-12-27T15:50:00.000Z','2026-12-27T16:25:00.000Z'),
  fact('到零点','2026-12-27T14:30:00.000Z','2026-12-27T16:00:00.000Z'),
  fact('全天','2026-12-27','2026-12-28',true),
  fact('只在28日','2026-12-27T16:00:00.000Z','2026-12-27T17:00:00.000Z'),
  fact('跨年','2022-01-01','2026-12-27',true)
 ];
 const result=agendaByDay(['2026-12-27','2026-12-28','2026-12-29'],facts,'Asia/Shanghai');
 const names=key=>result.get(key).map(r=>[r.fact.id,r.label]);
 assert.deepEqual(names('2026-12-27'),[['全天','全天'],['到零点','22:30'],['跨过午夜','23:50']]);
 assert.deepEqual(names('2026-12-28'),[['跨过午夜','跨日'],['只在28日','00:00']]);
 assert.deepEqual(names('2026-12-29'),[]);
});
test('夏令时切换日不把本地一天当作固定的 24 小时',()=>{
 const zone='America/New_York';
 const spring=agendaByDay(['2026-03-07','2026-03-08','2026-03-09'],[
  fact('短日','2026-03-08T05:00:00.000Z','2026-03-09T04:00:00.000Z')
 ],zone);
 assert.deepEqual([...spring.values()].map(items=>items.length),[0,1,0]);
 const fall=agendaByDay(['2026-11-01','2026-11-02'],[
  fact('回拨后','2026-11-01T06:30:00.000Z','2026-11-01T07:00:00.000Z'),
  fact('回拨前','2026-11-01T05:30:00.000Z','2026-11-01T06:00:00.000Z')
 ],zone);
 assert.deepEqual(fall.get('2026-11-01').map(i=>[i.fact.id,i.label]),[['回拨前','01:30'],['回拨后','01:30']]);
});

import {captureIntent,saveCaptureDefaults} from '../src/features/tasks/v3/task-defaults.ts';
import {memoryPreferences} from '../src/features/tasks/v3/ui-preferences.ts';
test('日历选择覆盖清单默认日期，保留优先级、时长和默认提醒，文字中的日期优先',()=>{
 const prefs=memoryPreferences(),list='00000000-0000-4000-8000-000000000010',id=list.slice(0,-1)+'1';
 saveCaptureDefaults(prefs,list,{duration:45,points:2,priority:1,date:'tomorrow',reminderTime:'11:30'});
 const build=(text,startDate,literal=false)=>captureIntent(prefs,list,'2026-12-27',text,literal,Date.parse('2026-12-23T00:00:00Z'),{startDate}).build(id,()=>list.slice(0,-1)+'2');
 const day='2027-01-03';
 const intent=build('整理文档',day);
 assert.equal(intent.type,'transaction.apply');
 const [task,reminder]=intent.commands;
 assert.deepEqual(task.initial,{startDate:day,durationMinutes:45,points:2});
 assert.equal(task.priority,1);
 assert.equal(Date.parse(reminder.when.timestamp),new Date(2027,0,3,11,30).getTime());
 const start=(text,literal=false)=>build(text,day,literal).commands[0].initial;
 assert.equal(start('上午阅读 !3').startDate,day);
 assert.equal(start('09:30 预约').start.dateTime,day+'T09:30');
 assert.equal(start('今天 09:30 预约').start.dateTime,'2026-12-27T09:30');
 assert.equal(start('明天下午三点预约').start.dateTime,'2026-12-28T15:00');
 assert.equal(start('明天下午三点预约',true).startDate,day);
 assert.equal(start('2027-06-15 出发').startDate,'2027-06-15');
 assert.equal(build('未计划 !2',null).initial.startDate,null);
 assert.equal(build('清单默认',undefined).commands[0].initial.startDate,'2026-12-28');
 assert.throws(()=>build('无效日期','2027-02-29'),/无效录入日期/);
});
