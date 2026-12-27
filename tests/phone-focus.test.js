import test from 'node:test';
import assert from 'node:assert/strict';
import {clockText,focusMinutes,timerPresentation} from '../src/features/mobile/v3/phone-focus.ts';

const at=Date.parse('2026-12-27T09:00:00Z');
const timer={startedAt:new Date(at).toISOString(),targetMinutes:25};
test('手机专注时长输入只接受受支持的整数，跨小时按时分秒展示',()=>{
 for(const value of ['0','1.5','1e2','-2','1441','', 'NaN','30 '])assert.equal(focusMinutes(value),null);
 for(const value of ['1','25','1440'])assert.equal(focusMinutes(value),Number(value));
 assert.equal(clockText(3),'00:03');assert.equal(clockText(65),'01:05');
 assert.equal(clockText(3600),'01:00:00');assert.equal(clockText(86400),'24:00:00');
});
test('手机计时扣除暂停，达到目标不会自动保存，不跨越毫秒边界',()=>{
 assert.equal(timerPresentation(timer,at+59999).canFinish,false);
 assert.equal(timerPresentation(timer,at+60000).canFinish,true);
 assert.equal(timerPresentation(timer,at+86400000).canFinish,true);
 assert.equal(timerPresentation(timer,at+86400001).canFinish,false);
 assert.equal(timerPresentation(timer,at+25*60000-1).seconds,1);
 assert.equal(timerPresentation(timer,at+25*60000).label,'已达到目标');
 const paused=new Date(at+72000).toISOString();
 const state=timerPresentation({...timer,clock:{pausedAt:paused,changedAt:paused,pausedMs:15000}},at+5000000);
 assert.deepEqual(state,{active:57000,seconds:1443,paused:true,label:'已暂停',canFinish:false,progress:57000/1500000});
 assert.equal(timerPresentation({startedAt:timer.startedAt},at+1499000).seconds,1499);
});
