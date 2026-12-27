import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const panel=p=>p.getByRole('region',{name:'检查清单',exact:true});
const open=p=>btn(p,'查看「检查 V3 索引性能」').tap();
const field=p=>p.getByLabel('新检查项',{exact:true});
const item=(p,name)=>panel(p).getByRole('checkbox',{name,exact:true});

async function loseAcknowledgement(p,reads=0){
 await p.evaluate(reads=>{
  const {app}=window.fixture,write=app.executeFromView,read=app.find;
  window.submissions=[];
  app.executeFromView=async(command,...args)=>{
   if(command.type!=='checklist.append')return write(command,...args);
   window.submissions.push(command.id);
   await write(command,...args);
   app.find=async(...args)=>{
    if(args[0]===command.id&&reads-->0)throw Error('read unavailable');
    return read(...args);
   };
   throw Error('acknowledgement lost');
  };
 },reads);
}

test('检查项写入回执丢失时按原标识核对，输入法回车和连点都不会重复创建',()=>localWorkspace(async p=>{
 await open(p);await field(p).waitFor();await loseAcknowledgement(p);
 await field(p).fill(' 核对导出记录 ');await field(p).dispatchEvent('compositionstart');
 await field(p).press('Enter');await field(p).dispatchEvent('compositionend');
 assert.deepEqual(await p.evaluate(()=>window.submissions),[]);
 await btn(panel(p),'添加检查项').evaluate(el=>{el.click();el.click()});
 await panel(p).locator('[role="alert"],[role="status"]').first().waitFor();
 assert.equal(await field(p).inputValue(),'');
 assert.equal(await item(p,'核对导出记录').count(),1);
 assert.equal(await p.evaluate(()=>window.submissions.length),1);
 await field(p).fill('核对导出记录');await field(p).press('Enter');
 await item(p,'核对导出记录').nth(1).waitFor();
 assert.equal(await p.evaluate(()=>new Set(window.submissions).size),2);
},phone));

test('首轮核对失败后只重读，恢复时清除已写入的文本并保留任务草稿',()=>localWorkspace(async p=>{
 await open(p);await field(p).waitFor();await loseAcknowledgement(p,2);
 await p.getByLabel('任务备注',{exact:true}).fill('不能被检查项刷新覆盖');
 await field(p).fill('保存前检查');await field(p).press('Enter');
 const retry=btn(panel(p),'重新读取');
 await retry.waitFor();assert.equal(await field(p).inputValue(),'保存前检查');
 await retry.tap();await panel(p).getByText(/无法核对/).waitFor();
 assert.ok(await btn(panel(p),'添加检查项').isDisabled());
 await retry.tap();await item(p,'保存前检查').waitFor();
 assert.equal(await field(p).inputValue(),'');
 assert.equal(await p.getByLabel('任务备注',{exact:true}).inputValue(),'不能被检查项刷新覆盖');
 assert.equal(await p.evaluate(()=>window.submissions.length),1);
},phone));

test('核对上一次检查项时，之后输入的下一条文本仍可继续添加',()=>localWorkspace(async p=>{
 await open(p);await field(p).waitFor();await loseAcknowledgement(p,1);
 await field(p).fill('第一条');await field(p).press('Enter');
 const retry=btn(panel(p),'重新读取');await retry.waitFor();
 await field(p).fill('第二条');await retry.tap();await item(p,'第一条').waitFor();
 assert.equal(await field(p).inputValue(),'第二条');
 await field(p).press('Enter');await item(p,'第二条').waitFor();
 assert.equal(await p.evaluate(()=>window.submissions.length),2);
},{...phone,viewport:{width:320,height:568}}));

test('桌面连续录入也核对丢失回执的原标识，核对成功清空文本并继续录入',()=>localWorkspace(async p=>{
 await btn(p.locator('.sidebar'),'今天').click();
 await p.locator('.task-body').filter({hasText:'检查 V3 索引性能'}).click();
 await field(p).waitFor();await loseAcknowledgement(p);
 for(const text of ['核对测试记录','对照最新修改']){
  await field(p).fill(text);await field(p).press('Enter');
  await p.getByRole('textbox',{name:'编辑检查项 '+text,exact:true}).waitFor();
  await p.waitForFunction(()=>document.querySelector('.check-add input')?.value==='');
 }
 assert.equal(await p.evaluate(()=>new Set(window.submissions).size),2);
 assert.equal(await p.locator('.v3-direct-step').count(),5);
},{search:'?ui=desktop'}));
