import test from 'node:test';
import assert from 'node:assert/strict';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const phone={phone:true,viewport:{width:390,height:844},search:'?ui=mobile',timezoneId:'Asia/Shanghai'};
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const tap=(p,name)=>btn(p,name).tap();
const panel=p=>p.getByRole('region',{name:'检查清单',exact:true});
const open=async p=>{await tap(p,'查看「检查 V3 索引性能」');await panel(p).waitFor()};
const field=p=>p.getByLabel('检查项内容',{exact:true});
const previous='检查任务记录';
const edit=(p,name=previous)=>btn(panel(p),'编辑检查项 '+name);
const box=(p,name)=>panel(p).getByRole('checkbox',{name,exact:true});
const saved=p=>panel(p).getByRole('status').filter({hasText:'已更新检查项'}).waitFor();
const task='40000000-0000-4000-8000-000000000101';
const snapshot=p=>p.evaluate(id=>window.fixture.app.taskDetail(id),task);
const renameElsewhere=(p,text)=>p.evaluate(async({id,text})=>{
 const {app}=window.fixture,row=(await app.taskDetail(id)).checklist[0];
 await app.execute({type:'checklist.edit',id:row.id,baseRevision:row.revision,text:text??row.text,
  done:!row.done,sortKey:row.sortKey});
},{id:task,text});

test('手机修改检查项保留勾选与排序，返回保护未保存内容，还原焦点并保留任务备注',()=>localWorkspace(async p=>{
 await open(p);const before=await snapshot(p);
 const notes=p.getByLabel('任务备注',{exact:true}),entry=p.getByLabel('新检查项',{exact:true});
 await notes.fill('从独立检查项编辑返回');await entry.fill('下一项尚未提交');
 await edit(p).tap();await field(p).waitFor();
 assert.ok(await field(p).evaluate(n=>n===document.activeElement));
 assert.equal(await field(p).inputValue(),previous);
 const save=btn(panel(p),'保存检查项');
 assert.ok(await save.isDisabled());await field(p).fill('  ');
 assert.ok(await save.isDisabled());await panel(p).getByRole('alert').waitFor();
 await field(p).fill('记录本周回归结果');
 assert.ok(await btn(p,'保存').isDisabled());assert.ok(await btn(p,'编辑标签').isDisabled());
 p.once('dialog',dialog=>dialog.dismiss());await tap(p,'返回');
 assert.equal(await field(p).inputValue(),'记录本周回归结果');
 await save.evaluate(el=>{el.click();el.click()});await saved(p);
 const next='记录本周回归结果';
 await edit(p,next).waitFor();assert.ok(await edit(p,next).evaluate(n=>n===document.activeElement));
 assert.ok(await box(p,next).isChecked());assert.equal(await notes.inputValue(),'从独立检查项编辑返回');
 assert.equal(await entry.inputValue(),'下一项尚未提交');
 const after=await snapshot(p);
 assert.equal(after.checklist.length,before.checklist.length);assert.equal(after.checklist[0].text,next);
 for(const key of ['id','taskId','sortKey','done'])assert.equal(after.checklist[0][key],before.checklist[0][key]);
 await entry.fill('');await tap(p,'保存');await p.locator('dialog[open]').waitFor({state:'hidden'});
 await open(p);assert.equal(await notes.inputValue(),'从独立检查项编辑返回');await box(p,next).waitFor();
},{...phone,viewport:{width:320,height:568}}));

test('仅勾选状态变化时保留最新状态，同一个检查项被改名则明确选择保留哪版',()=>localWorkspace(async p=>{
 await open(p);await edit(p).tap();await field(p).fill('记录回归步骤');
 await renameElsewhere(p,null);
 await tap(p,'保存检查项');await tap(panel(p),'重新读取');
 await panel(p).getByRole('alert').waitFor({state:'hidden'});assert.equal(await field(p).inputValue(),'记录回归步骤');
 await tap(p,'保存检查项');await saved(p);
 assert.equal(await box(p,'记录回归步骤').isChecked(),false);
 await edit(p,'记录回归步骤').tap();await field(p).fill('手机上的新步骤');
 await renameElsewhere(p,'另一处最新的步骤');await tap(p,'保存检查项');await tap(panel(p),'重新读取');
 await panel(p).getByText('另一处最新的步骤',{exact:true}).waitFor();assert.ok(await btn(p,'保存检查项').isDisabled());
 await tap(p,'保留我的修改');assert.equal(await field(p).inputValue(),'手机上的新步骤');
 assert.equal((await snapshot(p)).checklist[0].text,'另一处最新的步骤');
 await tap(p,'保存检查项');await saved(p);assert.ok(await box(p,'手机上的新步骤').isChecked());
 await edit(p,'手机上的新步骤').tap();await field(p).fill('我暂时不采用的修改');
 await renameElsewhere(p,'更新后的步骤');await tap(p,'保存检查项');await tap(panel(p),'重新读取');
 await tap(p,'使用最新版');assert.equal(await field(p).inputValue(),'更新后的步骤');
 assert.ok(await btn(p,'保存检查项').isDisabled());await tap(p,'取消修改');await box(p,'更新后的步骤').waitFor();
},phone));

test('检查项改名后丢失回执，重新读取确认结果且只发出一次修改',()=>localWorkspace(async p=>{
 await open(p);await edit(p).tap();await field(p).fill('已写入的文字');
 await p.evaluate(()=>{
  const {app}=window.fixture,save=app.executeFromView;
  window.sent=[];
  app.executeFromView=async(...args)=>{
   window.sent.push(args[0]);await save(...args);throw Error('lost acknowledgement');
  };
 });
 await tap(p,'保存检查项');await panel(p).getByRole('alert').filter({hasText:'无法确认'}).waitFor();
 await tap(p,'重新读取');await saved(p);
 assert.ok(await box(p,'已写入的文字').isChecked());
 assert.equal(await p.evaluate(()=>window.sent.length),1);
},phone));
