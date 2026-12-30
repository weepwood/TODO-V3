import assert from 'node:assert/strict';
import test from 'node:test';
import {localWorkspace} from './fixtures/local-workspace.mjs';

const first='整理今天的任务',second='制定本周计划';
async function selection(page){
 const palette=page.getByRole('dialog',{name:'命令面板',exact:true});
 const input=palette.getByRole('combobox',{name:'搜索命令与任务'});
 const detail=page.locator('.details');
 const recent=()=>page.evaluate(()=>JSON.parse(Object.entries(localStorage).find(([k])=>k.endsWith(':todo-command-recent-v1'))?.[1]??'[]'));
 await page.evaluate(()=>{
  const app=window.fixture.app,resolve=app.resolveSearchHit;
  const pending=window.fixture.resolutions=[];
  app.resolveSearchHit=async(id,version)=>{
   const row=await resolve(id,version);
   await new Promise((release,reject)=>pending.push({id,release,reject}));
   return row;
  };
 });
 const open=async()=>{
  await page.getByRole('button',{name:'全局搜索',exact:true}).click();
  await input.waitFor();
 };
 const select=async(text,n)=>{
  await input.fill(text);
  await palette.getByRole('option').filter({hasText:text}).click();
  await page.waitForFunction(n=>window.fixture.resolutions.length===n,n);
 };
 const settle=async(index,failed=false)=>page.evaluate(async([i,fail])=>{
  const req=window.fixture.resolutions[i];
  if(fail)req.reject(Error('late selection'));else req.release();
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
 },[index,failed]);
 return {open,select,settle,detail,palette,input,recent};
}

test('an invalidated search selection cannot navigate, remember the hit, or disable a fresh query',()=>localWorkspace(async(page,engine)=>{
 const {open,select,settle,detail,palette,input,recent}=await selection(page);
 await open();await select(first,1);
 await page.evaluate(async()=>{
  const {app,resolutions}=window.fixture;
  const {id}=resolutions[0],row=await app.find(id);
  await app.execute({type:'task.edit',id,baseRevision:row.revision,patch:{title:'Changed during selection'}});
 });
 await palette.getByText('没有匹配结果',{exact:true}).waitFor();
 assert.equal(await input.isEnabled(),true);
 await page.waitForFunction(()=>document.activeElement?.matches('.palette-search input'));
 assert.equal(await input.inputValue(),first);
 assert.equal(await detail.count(),0);
 await settle(0);
 assert.equal(await palette.isVisible(),true);
 assert.deepEqual(await recent(),[]);
 assert.equal(await detail.count(),0);
 await select(second,2);
 await settle(1);
 await palette.waitFor({state:'hidden'});
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 assert.equal(await title.inputValue(),second);
 assert.equal((await recent()).length,1);
 console.log('V3_SEARCH_INVALIDATED_OK',engine);
}));

test('Escape cancels a pending selection, its late error cannot interrupt a new selection',()=>localWorkspace(async(page,engine)=>{
 const {open,select,settle,detail,palette,input,recent}=await selection(page);
 await open();
 await select(first,1);
 await page.keyboard.press('Escape');
 await palette.waitFor({state:'hidden',timeout:4500});
 assert.equal(await detail.count(),0);
 await open();
 await select(second,2);
 await settle(0,true);
 assert.equal(await input.isEnabled(),false);
 assert.equal(await palette.getByRole('alert').count(),0);
 assert.deepEqual(await recent(),[]);
 await settle(1);
 await palette.waitFor({state:'hidden'});
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 assert.equal(await title.inputValue(),second);
 assert.equal((await recent()).length,1);
 console.log('V3_SEARCH_CANCEL_REOPEN_OK',engine);
}));

test('wrong-version results cannot be selected, retry and keyboard navigation recover without losing the query',()=>localWorkspace(async(page,engine)=>{
 const {open,palette,input,detail,recent,settle}=await selection(page);
 await page.evaluate(()=>{
  const app=window.fixture.app,read=app.searchCommands;
  let wrong=true;
  app.searchCommands=async(...args)=>{
   const result=await read(...args);
   if(wrong&&args[0]){wrong=false;return {...result,viewVersion:'999998'}}
   return result;
  };
 });
 await open();
 await input.fill(first);
 await palette.getByRole('alert').filter({hasText:'搜索结果已变化'}).waitFor();
 assert.equal(await palette.getByRole('option').count(),0);
 await input.press('Enter');
 assert.equal(await page.evaluate(()=>window.fixture.resolutions.length),0);
 await palette.getByRole('button',{name:'重试',exact:true}).click();
 await palette.getByRole('option').filter({hasText:first}).waitFor();
 assert.equal(await input.inputValue(),first);
 await page.waitForFunction(()=>document.activeElement?.matches('.palette-search input'));
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.fixture.resolutions.length===1);
 await settle(0,true);
 await palette.getByRole('alert').filter({hasText:'late selection'}).waitFor();
 assert.deepEqual(await recent(),[]);
 await page.waitForFunction(()=>document.activeElement?.matches('.palette-search input'),null,{timeout:3000});
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.fixture.resolutions.length===2);
 await settle(1);
 await palette.waitFor({state:'hidden'});
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 assert.equal(await title.inputValue(),first);
 console.log('V3_SEARCH_RETRY_KEYBOARD_OK',engine);
}));

test('a cancelled or stale resolution never asks to discard the current editor draft',()=>localWorkspace(async(page,engine)=>{
 const {open,select,settle,palette,detail,recent}=await selection(page);
 await page.locator('.task-body').filter({hasText:first}).click();
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 await detail.getByRole('button',{name:/^任务设置：/}).click();
 await detail.getByRole('button',{name:'自动保存：开',exact:true}).click();
 await detail.getByRole('button',{name:'返回任务',exact:true}).click();
 await title.fill('Protected draft');
 let prompts=0;
 page.on('dialog',async dialog=>{prompts++;await dialog.dismiss()});
 await open();
 await select(second,1);
 await page.keyboard.press('Escape');
 await palette.waitFor({state:'hidden'});
 await settle(0);
 assert.equal(prompts,0);
 assert.equal(await title.inputValue(),'Protected draft');
 await open();
 await select(second,2);
 await page.evaluate(async()=>{
  const {app,resolutions}=window.fixture;
  const {id}=resolutions[1],row=await app.find(id);
  await app.execute({type:'task.edit',id,baseRevision:row.revision,patch:{notes:'Peer changed target'}});
 });
 await palette.getByRole('alert').filter({hasText:'搜索结果已变化'}).waitFor();
 await settle(1);
 assert.equal(prompts,0);
 await select(second,3);
 assert.equal(prompts,0);
 await settle(2);
 await palette.getByRole('alert').filter({hasText:'现有编辑已保留'}).waitFor();
 assert.equal(prompts,1);
 assert.deepEqual(await recent(),[]);
 await page.keyboard.press('Escape');
 await palette.waitFor({state:'hidden'});
 assert.equal(await title.inputValue(),'Protected draft');
 console.log('V3_SEARCH_DRAFT_GUARD_OK',engine);
}));

test('blank search retains a recent task beyond the first page and reports the full count',()=>localWorkspace(async(page,engine)=>{
 const button=page.getByRole('button',{name:'全局搜索',exact:true});
 const palette=page.getByRole('dialog',{name:'命令面板',exact:true});
 const input=palette.getByRole('combobox',{name:'搜索命令与任务'});
 const options=palette.getByRole('option'),last='分页任务 125';
 await button.click();
 await input.fill(last);
 await options.filter({hasText:last}).click();
 await palette.waitFor({state:'hidden'});
 const title=page.locator('.details').getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 assert.equal(await title.inputValue(),last);
 await button.click();
 await palette.locator('.palette-scopes').getByText('任务',{exact:true}).click();
 // 14 default tasks plus 125 in the opt-in list. Only 60 are rendered.
 await palette.getByText(/139 项数据匹配/).waitFor();
 assert.equal(await input.inputValue(),'');
 assert.equal(await options.count(),60);
 const style=await palette.evaluate(el=>{
  const active=el.querySelector('.palette-option[aria-selected=true]'),scope=el.querySelector('.palette-scopes button[aria-pressed=true]');
  const s=getComputedStyle(active);
  return [getComputedStyle(el).borderRadius,getComputedStyle(scope).borderRadius,s.borderRadius,s.outlineWidth,
   s.backgroundColor===getComputedStyle(scope).backgroundColor,getComputedStyle(el.querySelector('.palette-results')).overflowY];
 });
 assert.deepEqual(style,['16px','10px','10px','2px',true,'auto']);
 assert.match(await options.first().innerText(),/分页任务 125/);
 assert.match(await options.first().innerText(),/分页测试清单/);
 await input.fill('　 ');
 await palette.getByText(/139 项数据匹配/).waitFor();
 assert.match(await options.first().innerText(),/分页任务 125/);
 await page.keyboard.press('Escape');
 await palette.waitFor({state:'hidden'});
 assert.equal(await title.inputValue(),last);
 assert.equal(await page.locator('.task-body').filter({hasText:last}).count(),1);
 await page.locator('.details').getByRole('button',{name:'关闭详情',exact:true}).click();
 await page.locator('.details').waitFor({state:'detached'});
 await page.locator('.task-body').filter({hasText:first}).waitFor();
 await page.waitForFunction(()=>document.activeElement?.matches('.global-search-trigger'));
 console.log('V3_BLANK_SEARCH_RECENT_OK',engine);
},{search:'?multipage'}));

test('快捷键打开命令面板，Escape 取消第二页读取后迟到结果不覆盖新选择',()=>localWorkspace(async page=>{
 const palette=page.getByRole('dialog',{name:'命令面板',exact:true});
 const select=async(shortcut,text)=>{
  await page.keyboard.press(shortcut);
  await palette.getByRole('combobox',{name:'搜索命令与任务'}).fill(text);
  await palette.getByRole('option').filter({hasText:text}).click();
 };
 await page.evaluate(()=>{
  const {app}=window.fixture,read=app.taskPage;
  app.taskPage=async(...args)=>{
   const result=await read(...args);
   if(args[2]){
    app.taskPage=read;
    window.fixture.pageSignal=args[3];
    await new Promise(resolve=>{window.fixture.releasePage=resolve});
   }
   return result;
  };
 });
 await select('Control+k','分页任务 125');
 await page.waitForFunction(()=>!!window.fixture.releasePage);
 await page.keyboard.press('Escape');
 await palette.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.fixture.pageSignal.aborted),true);
 assert.equal(await page.locator('.details').count(),0);
 await select('Control+f',first);
 await palette.waitFor({state:'detached'});
 const title=page.locator('.details').getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 await page.evaluate(async()=>{window.fixture.releasePage();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)});
 assert.equal(await title.inputValue(),first);
 assert.equal(await page.locator('.task-body').filter({hasText:first}).getAttribute('aria-pressed'),'true');
},{search:'?multipage'}));

test('详情版本不符时留在面板，取消后的旧详情不能覆盖下一次选择',()=>localWorkspace(async page=>{
 const {open,select,settle,palette,detail,recent}=await selection(page);
 await page.evaluate(()=>{
  const {app}=window.fixture,read=app.taskDetail;
  let count=0;
  app.taskDetail=async(...args)=>{
   const next=await read(...args);
   if(++count===1)return {...next,viewVersion:'999998'};
   if(count===2)await new Promise(resolve=>{window.fixture.releaseDetail=resolve});
   return next;
  };
 });
 await open();await select(first,1);await settle(0);
 await palette.getByRole('alert').filter({hasText:'搜索结果已变化'}).waitFor();
 assert.equal(await detail.count(),0);
 assert.deepEqual(await recent(),[]);
 await select(first,2);await settle(1);
 await page.waitForFunction(()=>!!window.fixture.releaseDetail);
 await page.keyboard.press('Escape');await palette.waitFor({state:'hidden'});
 await open();await select(second,3);await settle(2);
 await palette.waitFor({state:'hidden'});
 const title=detail.getByRole('textbox',{name:'任务标题',exact:true});
 await title.waitFor();
 await page.evaluate(async()=>{window.fixture.releaseDetail();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)});
 assert.equal(await title.inputValue(),second);
 assert.equal((await recent()).length,1);
}));

test('搜索定位展开命中的折叠分组，面板退出后焦点交给对应任务',()=>localWorkspace(async page=>{
 const {open,select,settle,palette,detail}=await selection(page);
 const row=page.locator('.task-body').filter({hasText:second});
 const id=await row.getAttribute('data-task-id');
 await page.locator('.task-content .group-collapse').first().click();
 await row.waitFor({state:'detached'});
 await open();await select(second,1);await settle(0);
 await palette.waitFor({state:'detached'});
 await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
 await page.waitForFunction(id=>document.activeElement?.dataset.taskId===id,id);
 assert.equal(await row.getAttribute('aria-pressed'),'true');
},{reducedMotion:'no-preference'}));
