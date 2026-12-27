import {strict as assert} from 'node:assert';
import test from 'node:test';
import {parseCaptureParts,parseSingleCapture} from '../src/core/v3/capture.ts';
const today='2026-12-31';

test('a Chinese clock prefix has the same date and intent as numeric input',()=>{
 for(const [clock,expected] of [
  ['下午三点','15:00'],['下午两点半','14:30'],['上午九点零五分','09:05'],
  ['凌晨十二点','00:00'],['中午十一点三十分','11:30'],['晚上十点五十九分','22:59'],
  ['上午十点十分','10:10'],['下午3点二十五分','15:25'],['中午十二点钟','12:00']
 ]){
  const parsed=parseSingleCapture('明天'+clock+'开会 !3 积分2',today);
  assert.deepEqual(parsed,{title:'开会',date:'2027-01-01',time:expected,priority:3,points:2},clock);
 }
});
test('ambiguous prose, ranges and invalid times stay literal',()=>{
 for(const raw of ['明天的计划','明天下午三点到四点开会','明天下午三点一刻开会','明天下午三点六十分开会',
  '明天下午三点九十九分开会','明天下午十三点开会','明天上午十二点开会','明天晚上十二点开会','明天中午九点开会',
  '明天下午三点三十开会','明天下午三点—四点开会','明天下午3点99分整理','明天下午三点零五分到四点开会']){
  assert.deepEqual(parseSingleCapture(raw,today),{title:raw,date:'',time:'',priority:0},raw);
 }
});

test('单独时刻跟随选中的日期，正文写明的日期不会被覆盖',()=>{
 for(const text of ['09:00 和同事讨论','晚上安排 09:00 !1','10:05 积分3 资料归档']){
  const {parsed,usesClockDay}=parseCaptureParts(text,today,'2028-02-29');
  assert.equal(usesClockDay,true);assert.equal(parsed.date,'2028-02-29');
  assert.deepEqual(parseSingleCapture(text,today,'2028-02-29'),parsed);
 }
 for(const text of ['今天 09:30 核对','今天上午九点核对','2026-12-31 11:00 核对']){
  const {parsed,usesClockDay}=parseCaptureParts(text,today,'2028-02-29');
  assert.equal(usesClockDay,false);assert.equal(parsed.date,today);
 }
 assert.equal(parseCaptureParts('普通任务',today).usesClockDay,false);
 assert.equal(parseSingleCapture('09:45 电话',today).date,today);
});

test('快速录入按所选清单、日期、标签和优先级创建，识别指定日期或保留原文后仍可核对',async()=>{
 const {captureIntent}=await import('../src/features/tasks/v3/task-defaults.ts');
 const {memoryPreferences}=await import('../src/features/tasks/v3/ui-preferences.ts');
 const store=memoryPreferences();
 const list='40000000-0000-4000-8000-000000000031',tag='40000000-0000-4000-8000-000000000032';
 const intent=(text,literal=false,date='2028-02-29')=>captureIntent(store,list,today,text,literal,Date.parse(today+'T09:00:00Z'),{tagId:tag,priority:2,startDate:date});
 const command=plan=>plan.build('40000000-0000-4000-8000-000000000033',()=>{throw Error('unexpected reminder')});
 const raw='09:30 复核月报';
 const timed=command(intent(raw));
 assert.deepEqual(timed.initial.start,{kind:'floating',dateTime:'2028-02-29T09:30'});
 assert.equal(timed.title,'复核月报');assert.equal(timed.priority,2);
 assert.deepEqual(timed.initial.tagIds,[tag]);
 assert.notEqual(intent(raw).fingerprint,intent(raw,false,'2028-03-01').fingerprint);
 const recognized=command(intent('明天下午三点开会 !3'));
 assert.equal(recognized.initial.start.dateTime,'2027-01-01T15:00');
 assert.equal(recognized.priority,3);
 const plain=command(intent(raw,true));
 assert.equal(plain.title,raw);assert.equal(plain.initial.startDate,'2028-02-29');
 assert.deepEqual(plain.initial.tagIds,[tag]);assert.equal(plain.priority,2);
});
