import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7-02 capture parity, date confirmation, paging, IME and idempotency',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/capture-r702.tsx'},bundle:true,write:false,outdir:'r702-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");const ext=req.url==='/fixture.js'?'.js':req.url==='/fixture.css'?'.css':null;if(ext){res.setHeader('Content-Type',ext==='.js'?'text/javascript':'text/css');res.end(bundle.outputFiles.find(f=>f.path.endsWith(ext)).contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900}});try{
    const p=await context.newPage();p.setDefaultTimeout(12000);
    await p.clock.setFixedTime(new Date(2026,11,11,10));
    await p.goto('http://127.0.0.1:'+server.address().port);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    const main=p.getByLabel('新任务名称'),dialog=p.getByRole('dialog',{name:'快捷录入'}),quick=p.getByLabel('快捷任务标题');
    const count=()=>p.evaluate(async()=> (await window.fixture.app.contentImage()).rows.filter(r=>r.kind==='task').length);
    const waitCount=n=>waitForState(p,async n=>(await window.fixture.app.contentImage()).rows.filter(r=>r.kind==='task').length===n,n,{timeout:12000});
    const open=async()=>{await p.getByRole('button',{name:'快捷录入',exact:true}).click();await dialog.waitFor();try{await p.getByRole('combobox',{name:'快捷任务清单'}).getByText('收集箱',{exact:true}).waitFor()}catch(e){console.log('R702_DEFAULT_DOM',await dialog.innerHTML());console.log('R702_CATALOG',await p.evaluate(async()=>{const a=window.fixture.app;return {version:await a.catalogVersion(),rows:(await a.listCatalog('list',101)).slice(0,3)}}));await p.screenshot({path:'/tmp/todo-r702/default-'+engine.name()+'-'+width+'.png'});throw e}};
    const save=()=>dialog.getByRole('button',{name:'保存快捷任务'}).click();
    const closed=()=>dialog.waitFor({state:'hidden'});
    const choose=async(label,name)=>{await dialog.getByRole('combobox',{name:label}).click();await p.getByRole('option',{name,exact:true}).click()};
    const ime=async(input)=>{await input.dispatchEvent('compositionstart',{data:'中'});await input.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true,keyCode:229});await input.evaluate(el=>el.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(await count(),0);await input.dispatchEvent('compositionend',{data:'中文'})};
    const filter=p.getByRole('button',{name:'筛选任务',exact:true}),field=p.getByLabel('搜索任务',{exact:true});
    await filter.click({trial:true});
    await filter.press('Enter');
    await field.waitFor();
    assert.ok(await field.evaluate(el=>document.activeElement===el));
    await field.fill('草稿');
    await field.dispatchEvent('keydown',{key:'Escape',isComposing:true,keyCode:229});
    assert.ok(await field.isVisible());
    await field.press('Escape');
    assert.equal(await filter.getAttribute('aria-expanded'),'false');
    assert.ok(await filter.evaluate(el=>document.activeElement===el));
    await filter.click();
    assert.equal(await field.inputValue(),'草稿');
    await field.fill('');
    await field.press('Escape');
    await main.fill('阅读 明天 09:30 !3 积分2');await ime(main);await main.press('Enter');await waitCount(1);
    await open();await quick.fill('阅读 明天 09:30 !3 积分2');await save();await closed();await waitCount(2);
    const tasks=await p.evaluate(async()=> (await window.fixture.app.contentImage()).rows.filter(r=>r.kind==='task').map(({title,start,priority,points,listId,tagIds})=>({title,start,priority,points,listId,tagIds})));
    assert.deepEqual(tasks[0],tasks[1]);assert.equal(tasks[0].title,'阅读');assert.equal(tasks[0].priority,3);assert.equal(tasks[0].points,2);
    await open();await quick.fill('原文 明天 !2');await dialog.getByRole('button',{name:'保留原文'}).click();await save();await closed();await waitCount(3);
    assert.ok(await p.evaluate(async()=> (await window.fixture.app.contentImage()).rows.some(r=>r.kind==='task'&&r.title==='原文 明天 !2'&&r.priority===0)));
    await open();await quick.fill('日期 明天');await p.clock.setFixedTime(new Date(2026,11,12,10));await save();await dialog.getByRole('alert').getByText(/日期或默认提醒已变化/).waitFor();assert.equal(await count(),3);await save();await closed();await waitCount(4);
    await open();await dialog.getByLabel('搜索快捷清单').fill('远端目标');await dialog.getByRole('button',{name:'继续搜索清单'}).click();await choose('快捷任务清单','远端目标清单');await choose('快捷任务标签','捕获标签');
    await quick.fill('分页任务');await quick.dispatchEvent('compositionstart',{data:'中'});await quick.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true,keyCode:229});await quick.evaluate(el=>el.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(await count(),4);await quick.dispatchEvent('compositionend',{data:'中文'});
    await p.evaluate(()=>window.fixture.fail('after'));await save();await dialog.getByRole('alert').getByText(/lost acknowledgement/).waitFor();await waitCount(5);
    await dialog.getByRole('button',{name:'重试快捷任务'}).click();await closed();assert.equal(await count(),5);
    const result=await p.evaluate(async()=>{const {app,attempts}=window.fixture;const image=await app.contentImage();return {attempts,task:image.rows.find(r=>r.kind==='task'&&r.title==='分页任务'),pending:image.pendingCount}});
    assert.equal(result.attempts.at(-1),result.attempts.at(-2));assert.equal(result.pending,5);assert.ok(result.task.listId.endsWith('000000000204'));assert.ok(result.task.tagIds[0].endsWith('000000000500'));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await checkRetryFeedback(p,main,dialog,quick,save,count);
    await p.evaluate(()=>window.fixture.close());
    console.log('R702_OK',engine.name(),width,JSON.stringify({tasks:8,pending:8,duplicate:0,parity:true,literal:true,dateConfirmation:true,continuation:true,ime:true}));
   }finally{await context.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});

async function checkRetryFeedback(p,main,dialog,quick,save,count){
 const retry=p.getByRole('button',{name:'重试创建',exact:true});
 const lose=()=>p.evaluate(()=>window.fixture.fail('after'));
 const conflict=scope=>scope.getByRole('alert').filter({hasText:'冲突记录'});
 await main.fill('连续录入');await lose();await main.press('Enter');await retry.click();
 await p.waitForFunction(()=>document.activeElement===document.querySelector('[aria-label="新任务名称"]'));
 assert.equal(await main.inputValue(),'');assert.equal(await count(),6);

 await p.evaluate(()=>{
  const {app}=window.fixture;
  window.statusChecks=[];
  app.captureStatus=async id=>{window.statusChecks.push(id);return {phase:'conflict',receipt:null}};
 });
 const raw='冲突原文 明天 !2';
 await main.fill(raw);await lose();await main.press('Enter');await retry.click();
 await conflict(p).waitFor();
 assert.equal(await main.inputValue(),raw);
 assert.equal(await p.getByText('任务已保存到本机',{exact:true}).count(),0);
 assert.ok(await p.getByRole('button',{name:'录入冲突'}).isDisabled());
 assert.equal(await count(),7);

 await p.getByRole('button',{name:'快捷录入',exact:true}).click();await dialog.waitFor();
 await quick.fill(raw);await lose();await save();
 await dialog.getByRole('button',{name:'重试快捷任务'}).click();
 await conflict(dialog).waitFor();
 assert.equal(await quick.inputValue(),raw);
 assert.ok(await dialog.getByRole('button',{name:'录入冲突'}).isDisabled());
 assert.equal(await count(),8);
 const {attempts,checks,pending}=await p.evaluate(async()=>({
  attempts:window.fixture.attempts.slice(-6),checks:window.statusChecks,pending:(await window.fixture.app.contentImage()).pendingCount
 }));
 assert.equal(pending,8);
 assert.deepEqual(attempts,[attempts[0],attempts[0],checks[0],checks[0],checks[1],checks[1]]);
 assert.equal(checks.length,2);assert.equal(new Set(attempts).size,3);
}
