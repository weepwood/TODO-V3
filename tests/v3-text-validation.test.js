import {textFeedback,checklistFeedback} from '../src/core/v3/form-validation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {validText} from '../src/core/v3/contracts.ts';
import {unicodeLength} from '../src/core/text-validation.ts';

test('文本校验和按 Unicode 标量计数在代理项边界、控制字符、组合标记与空白处保持一致',()=>{
 const units=['','\0','\n',' ','a','界','\ud7ff','\ud800','\udbff','\udc00','\udfff','\ue000','🧠','\u0301'];
 for(const a of units)for(const b of units)for(const c of units){
  const value=a+b+c;
  const scalars=Array.from(value);
  const wellFormed=scalars.every(s=>s!=='\0'&&(s.codePointAt(0)<0xd800||s.codePointAt(0)>0xdfff));
  assert.equal(unicodeLength(value),scalars.length);
  assert.equal(validText(value,scalars.length),wellFormed);
  assert.equal(validText(value,scalars.length,true),wellFormed&&!!value.trim());
  assert.equal(validText(value,scalars.length-1),false);
 }
 assert.equal(validText(null,100),false);
 assert.equal(validText({length:1},100),false);
});

test('模板与规则提示按字符计数，非法输入和第 41 项检查内容保留错误位置',()=>{
 for(const max of [100,200,1000,100000]){
  const exact='🧠'.repeat(max);
  assert.equal(textFeedback('标题',exact,max),'');
  for(const value of [exact+'文','\ud800','\0','\udc00']){
   const error=textFeedback('标题',value,max);
   assert.ok(error.includes('标题')&&error.includes(String(max)));
  }
 }
 const list=Array(40).fill('🧠'.repeat(1000));
 assert.equal(checklistFeedback(list),'');
 list[25]+='超';
 assert.match(checklistFeedback(list),/第 26 项.*1000/);
 assert.match(checklistFeedback([...list,'末项']),/40 项/);
});
