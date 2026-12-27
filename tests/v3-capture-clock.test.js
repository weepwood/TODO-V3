import {strict as assert} from 'node:assert';
import test from 'node:test';
import {parseSingleCapture} from '../src/core/v3/capture.ts';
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
