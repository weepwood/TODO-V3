import test from 'node:test';
import assert from 'node:assert/strict';
import {localWorkspace} from './fixtures/local-workspace.mjs';

test('detail failures stay local, late replies cannot reopen an editor or displace a newer selection',()=>localWorkspace(async(page,engine)=>{
 const row=text=>page.locator('.task-body').filter({hasText:text});
 const a=row('整理今天的任务'),b=row('制定本周计划');
 const capture=page.getByRole('textbox',{name:'新任务名称',exact:true});
 const detail=page.locator('.details');
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 const shown=value=>page.waitForFunction(v=>document.querySelector('.details [aria-label="任务标题"]')?.value===v,value);
 const retry=page.getByRole('button',{name:'重试读取详情',exact:true});
 await page.evaluate(()=>{
  const app=window.fixture.app,read=app.taskDetail;
  const probe=window.fixture.detailProbe={fail:true,hold:false,delayed:[]};
  app.taskDetail=async(...args)=>{
   const data=await read(...args);
   if(probe.fail)throw Error('synthetic detail read');
   if(!probe.hold)return data;
   return new Promise((resolve,reject)=>probe.delayed.push({
    id:args[0],publish:()=>resolve(data),fail:()=>reject(Error('late detail error'))
   }));
  };
 });
 await a.click();
 await page.getByRole('alert').filter({hasText:'synthetic detail read'}).waitFor();
 assert.equal(await capture.isEnabled(),true,'a failed inspector read must not lock the entire workspace');
 assert.equal(await detail.count(),0);
 await page.evaluate(()=>{window.fixture.detailProbe.fail=false});
 await retry.click();
 await shown('整理今天的任务');
 const firstId=await a.getAttribute('data-task-id');
 const secondId=await b.getAttribute('data-task-id');
 assert.ok(firstId&&secondId&&firstId!==secondId);
 // A failed switch retains the editor and must not discard later edits on retry.
 await page.evaluate(()=>{window.fixture.detailProbe.fail=true});
 await b.click();
 await retry.waitFor();
 assert.equal(await title.inputValue(),'整理今天的任务');
 assert.equal(await capture.isEnabled(),true);
 await page.evaluate(()=>{window.fixture.detailProbe.fail=false});
 await detail.getByRole('button',{name:/^任务设置：/}).click();
 await detail.getByRole('button',{name:'自动保存：开',exact:true}).click();
 await detail.getByRole('button',{name:'返回任务',exact:true}).click();
 await title.fill('Keep me when retry is cancelled');
 page.once('dialog',d=>d.dismiss());
 await retry.click();
 assert.equal(await title.inputValue(),'Keep me when retry is cancelled');
 assert.equal(await retry.count(),1);
 page.once('dialog',d=>d.accept());
 await retry.click();
 await shown('制定本周计划');
 await retry.waitFor({state:'detached'});
 // A background authority change should never turn a failed refresh into a
 // writeable old view. Retry the same task without remounting the editor.
 const notes=detail.getByRole('textbox',{name:'备注',exact:true});
 await notes.fill('Draft survives a failed background refresh');
 await page.evaluate(async id=>{
  const {app,detailProbe}=window.fixture;
  detailProbe.fail=true;
  const task=await app.find(id);
  await app.executeFromView({type:'task.edit',id,baseRevision:task.revision,patch:{notes:'Synthetic unrelated update'}},await app.catalogVersion());
 },firstId);
 await retry.waitFor();
 await page.waitForFunction(()=>!document.querySelector('[aria-label="新任务名称"]')?.disabled);
 assert.equal(await capture.isEnabled(),true);
 assert.equal(await title.isEditable(),false);
 assert.equal(await notes.inputValue(),'Draft survives a failed background refresh');
 await page.evaluate(()=>{window.fixture.detailProbe.fail=false});
 await retry.click();
 await retry.waitFor({state:'detached'});
 assert.equal(await notes.inputValue(),'Draft survives a failed background refresh');
 await detail.getByRole('button',{name:'保存任务',exact:true}).click();
 await detail.getByText('已保存到本机',{exact:true}).waitFor();
 assert.equal(await page.evaluate(async id=>(await window.fixture.app.find(id)).notes,secondId),'Draft survives a failed background refresh');
 // Start B → A, explicitly return to B while the A read is outstanding.
 await page.evaluate(()=>{window.fixture.detailProbe.hold=true});
 await a.click();
 await page.waitForFunction(id=>window.fixture.detailProbe.delayed.some(d=>d.id===id),firstId);
 await page.evaluate(()=>{window.fixture.detailProbe.hold=false});
 await b.click();
 await page.evaluate(async()=>{window.fixture.detailProbe.delayed.shift().fail();await new Promise(requestAnimationFrame)});
 await shown('制定本周计划');
 assert.equal(await page.getByText(/late detail error/).count(),0);
 // Closing a pending switch must cancel even a successful delayed read.
 await page.evaluate(()=>{window.fixture.detailProbe.hold=true});
 await a.click();
 await page.waitForFunction(id=>window.fixture.detailProbe.delayed.some(d=>d.id===id),firstId);
 await detail.getByRole('button',{name:'关闭详情',exact:true}).click();
 await detail.waitFor({state:'detached'});
 await page.evaluate(async()=>{window.fixture.detailProbe.delayed.shift().publish();await new Promise(requestAnimationFrame)});
 assert.equal(await detail.count(),0);
 await page.waitForFunction(id=>document.activeElement?.dataset.taskId===id,secondId);
 assert.ok(await b.evaluate(node=>node===document.activeElement&&node.closest('[data-row-id]').dataset.rowId===node.dataset.taskId));
 const date=b.locator('..').getByRole('button',{name:'改期 制定本周计划',exact:true});
 await page.keyboard.press('Tab');
 assert.ok(await date.evaluate(node=>node===document.activeElement));
 await page.keyboard.press('Shift+Tab');
 assert.ok(await b.evaluate(node=>node===document.activeElement));
 console.log('V3_DETAIL_READ_LIFECYCLE_OK',engine);
}));

test('上一次关闭动画结束时，新的搜索选择仍能完成并取得焦点',()=>localWorkspace(async page=>{
 const first='整理今天的任务',second='制定本周计划';
 await page.locator('.task-body').filter({hasText:first}).press('Enter');
 await page.locator('.details [aria-label="任务标题"]').waitFor();
 await page.getByRole('button',{name:'关闭详情',exact:true}).evaluate((button,expectedTitle)=>{
  // Hold only the timers installed synchronously by this close gesture.
  const schedule=window.setTimeout,callbacks=[];
  window.setTimeout=(fn,ms,...args)=>{
   if(ms>0){callbacks.push(()=>fn(...args));return -callbacks.length}
   return schedule(fn,ms,...args);
  };
  try{button.click()}finally{window.setTimeout=schedule}
  window.fixture.finishExit=()=>callbacks.forEach(run=>run());
  const {app}=window.fixture,read=app.taskDetail;
  app.taskDetail=async(...args)=>{
   const detail=await read(...args);
   if(detail.task.title===expectedTitle){
    app.taskDetail=read;
    await new Promise(resolve=>{window.fixture.publishDetail=resolve});
   }
   return detail;
  };
 },second);
 await page.locator('.details.detail-exit').waitFor({state:'attached'});
 await page.getByRole('button',{name:'全局搜索',exact:true}).click();
 const palette=page.getByRole('dialog',{name:'命令面板',exact:true});
 await palette.getByRole('combobox').fill(second);
 await palette.getByRole('option').filter({hasText:second}).click();
 await page.waitForFunction(()=>!!window.fixture.publishDetail);
 await page.evaluate(()=>window.fixture.finishExit());
 await page.locator('.details').waitFor({state:'detached'});
 await page.evaluate(()=>window.fixture.publishDetail());
 await palette.waitFor({state:'detached'});
 const target=page.locator('.task-body').filter({hasText:second});
 await page.waitForFunction(id=>document.activeElement?.dataset.taskId===id,await target.getAttribute('data-task-id'));
 assert.equal(await page.locator('.details [aria-label="任务标题"]').inputValue(),second);
},{reducedMotion:'no-preference'}));
