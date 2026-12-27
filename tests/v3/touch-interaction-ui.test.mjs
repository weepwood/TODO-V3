import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {localWorkspace} from './fixtures/local-workspace.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 touch ownership, scroll cancellation and stable hover targets',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();try{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
 const p=await context.newPage();p.setDefaultTimeout(10000);
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const body=p.locator('.task-body').filter({hasText:'整理今天的任务'}),row=p.locator('.task-row').filter({hasText:'整理今天的任务'});await body.waitFor();
 const detail=p.locator('.details'),menu=p.locator('.task-action-menu[data-state=open]');
 // Synthetic TouchEvents let both engines exercise identical touch identity
 // and cancellation sequences. No database write is needed for these probes.
 const emit=(type,touches,changed=touches)=>body.evaluate((el,{type,touches,changed})=>{
  const r=el.getBoundingClientRect(),make=([id,x,y])=>({identifier:id,target:el,clientX:r.x+90+x,clientY:r.y+20+y});
  let event;
  try{const native=arr=>arr.map(t=>new Touch(make(t)));event=new TouchEvent(type,{bubbles:true,cancelable:true,touches:native(touches),targetTouches:native(touches),changedTouches:native(changed)})}
  catch{event=new Event(type,{bubbles:true,cancelable:true});for(const [key,value] of Object.entries({touches,targetTouches:touches,changedTouches:changed}))Object.defineProperty(event,key,{value:value.map(make)})}
  return el.dispatchEvent(event);
 },{type,touches,changed});
 const click=()=>body.evaluate(el=>el.dispatchEvent(new PointerEvent('click',{bubbles:true,cancelable:true,pointerType:'touch',detail:1})));
 const quiet=async()=>{assert.equal(await detail.count(),0);assert.equal(await menu.count(),0);assert.equal(await row.getAttribute('data-gesture'),'idle');assert.equal(await row.getAttribute('data-swipe-active'),null);assert.equal(await row.evaluate(e=>e.classList.contains('checked')),false)};
 const start=()=>emit('touchstart',[[1,0,0]]);
 const end=(x=0,y=0)=>emit('touchend',[],[[1,x,y]]);
 // The completion button itself owns the long press. Its synthetic release
 // click must not complete the task or immediately deselect the replacement.
 const check=row.locator('.task-check');
 const pointer=async (type,dx=0)=>check.evaluate((el,{type,dx})=>{
  const r=el.getBoundingClientRect();
  el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:37,pointerType:'touch',isPrimary:true,button:0,clientX:r.x+10+dx,clientY:r.y+10}));
 },{type,dx});
 await pointer('pointerdown');await p.waitForTimeout(520);await pointer('pointerup');
 const replacement=row.locator('.multi-toggle');
 await replacement.waitFor();
 assert.equal(await replacement.getAttribute('aria-pressed'),'true');
 await replacement.evaluate(el=>el.dispatchEvent(new PointerEvent('click',{bubbles:true,cancelable:true,pointerType:'touch',detail:1})));
 assert.equal(await replacement.getAttribute('aria-pressed'),'true');
 assert.equal(await p.evaluate(async()=>{const r=await window.fixture.app.find(document.querySelector('.task-row.checked').dataset.rowId);return r.status}),'pending');
 await p.getByRole('button',{name:'退出选择',exact:true}).click();await quiet();
 await p.waitForFunction(()=>document.activeElement?.classList.contains('task-check'));
 await pointer('pointerdown');await pointer('pointermove',12);await p.waitForTimeout(520);await pointer('pointerup',12);
 await check.evaluate(el=>el.dispatchEvent(new PointerEvent('click',{bubbles:true,cancelable:true,pointerType:'touch',detail:1})));
 await quiet();await check.waitFor();
 console.log('V3_CHECK_LONG_PRESS_OK',engine.name());
 await start();await emit('touchmove',[[1,-5,70]]);await end(-5,70);await click();await quiet();
 await start();await emit('touchmove',[[1,-32,0]]);await end(-32,0);await click();await quiet();
 await start();await end(9,0);await click();await quiet();
 await start();await emit('touchstart',[[1,0,0],[2,15,15]],[[2,15,15]]);await emit('touchend',[[1,0,0]],[[2,15,15]]);await emit('touchmove',[[1,-100,0]]);await end(-100,0);await click();await quiet();
 await start();await emit('touchmove',[[2,-90,0]]);await emit('touchend',[],[[2,-90,0]]);await click();await quiet();
 await start();await emit('touchmove',[[1,-50,0]]);await emit('touchcancel',[],[[1,-50,0]]);await click();await quiet();
 await start();await row.locator('xpath=self::*[@data-gesture="held"]').waitFor();await emit('touchmove',[[1,-95,0]]);await end(-95,0);await click();await quiet();
 // Inject a derived notification mid-hold and hold the actual workspace
 // query open so the assertion observes the refresh, not just its end.
 await p.evaluate(()=>{const app=window.fixture.app,original=app.taskWorkspace;const probe=window.fixture.touchRefresh={original,entered:0,release:null};app.taskWorkspace=async(...args)=>{probe.entered++;await (probe.gate??=new Promise(r=>probe.release=r));return original(...args)}});
 await start();await p.evaluate(()=>window.fixture.app.refreshFromIndexes());
 await p.waitForFunction(()=>window.fixture.touchRefresh.entered>0);
 assert.equal(await row.locator('.task-check').isEnabled(),true);
 await row.locator('xpath=self::*[@data-gesture="held"]').waitFor();await end();
 assert.equal(await row.evaluate(e=>e.classList.contains('checked')),true);
 await p.evaluate(()=>{const app=window.fixture.app,probe=window.fixture.touchRefresh;app.taskWorkspace=probe.original;probe.release()});
 console.log('V3_INDEX_REFRESH_PRESERVES_HOLD',engine.name());
await click();assert.equal(await row.evaluate(e=>e.classList.contains('checked')),true);
 await p.getByRole('button',{name:'退出选择',exact:true}).click();await quiet();
 // A peer authority invalidation must still revoke an in-flight gesture.
 await p.evaluate(()=>{const app=window.fixture.app,original=app.taskWorkspace;const probe=window.fixture.authorityRefresh={original,entered:0,release:null};app.taskWorkspace=async(...args)=>{probe.entered++;await (probe.gate??=new Promise(r=>probe.release=r));return original(...args)}});
 await start();await p.evaluate(()=>window.fixture.app.refreshFromPeer());
 await p.waitForFunction(()=>window.fixture.authorityRefresh.entered>0);
 await row.locator('.task-check:disabled').waitFor();
 await end();await click();await quiet();
 await p.evaluate(()=>{const app=window.fixture.app,probe=window.fixture.authorityRefresh;app.taskWorkspace=probe.original;probe.release()});
 await p.waitForFunction(()=>{const r=[...document.querySelectorAll('.task-row')].find(e=>e.textContent.includes('整理今天的任务'));return r?.querySelector('.task-check')?.disabled===false});
 console.log('V3_AUTHORITY_REFRESH_CANCELS_HOLD',engine.name());
 await start();await emit('touchmove',[[1,-100,0]]);await end(-100,0);await menu.waitFor();await p.keyboard.press('Escape');await menu.waitFor({state:'hidden'});await quiet();
 await start();await end(2,2);await detail.waitFor();await click();await detail.waitFor();
 await p.getByRole('button',{name:'关闭详情',exact:true}).click();await detail.waitFor({state:'hidden'});
 // Chromium DevTools input goes through the browser touch dispatch pipeline.
 if(engine===chromium){
  const cdp=await context.newCDPSession(p);
  const rect=await body.boundingBox(),x=Math.round(rect.x+rect.width*.7),y=Math.round(rect.y+rect.height*.5);
  const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await send('touchStart',[{x,y,id:1}]);await send('touchMove',[{x:x-12,y:y+50,id:1}]);await send('touchEnd',[]);await p.waitForTimeout(150);await quiet();
  await send('touchStart',[{x,y,id:1}]);await send('touchMove',[{x:x-95,y,id:1}]);await send('touchEnd',[]);await menu.waitFor();
  await p.keyboard.press('Escape');await menu.waitFor({state:'hidden'});await quiet();
  await body.tap();await detail.waitFor();await p.getByRole('button',{name:'关闭详情',exact:true}).click();await detail.waitFor({state:'hidden'});
  await cdp.detach();console.log('V3_NATIVE_CHROMIUM_TOUCH_OK');
 }
 const toolbar=p.getByRole('button',{name:'打开导航',exact:true});const rect=await toolbar.boundingBox();assert.ok(rect.width>=44&&rect.height>=44);
 await toolbar.click();const actions=p.locator('.sidebar').getByRole('button',{name:'清单操作 工作项目',exact:true});await actions.waitFor();const r=await actions.boundingBox();assert.ok(r.width>=44&&r.height>=44);assert.equal(await actions.evaluate(e=>getComputedStyle(e).pointerEvents),'auto');
 await actions.tap();
 const sidebarMenu=p.getByRole('menu');await sidebarMenu.getByRole('menuitem',{name:'重命名清单',exact:true}).waitFor();
 await p.keyboard.press('Escape');await sidebarMenu.waitFor({state:'hidden'});
 await p.screenshot({path:'/tmp/todo-v3-touch-'+engine.name()+'-390.png'});
 await context.close();
 const desktop=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await desktop.goto('http://127.0.0.1:'+server.address().port+'/');const action=desktop.getByRole('button',{name:'清单操作 工作项目',exact:true});await action.waitFor({state:'attached'});
 const nav=desktop.locator('.sidebar-row').filter({has:action}).locator('.nav-row');await nav.waitFor();
 await desktop.mouse.move(600,60);assert.equal(await action.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
 const before=await nav.boundingBox();await nav.hover();assert.equal(await action.evaluate(e=>getComputedStyle(e).pointerEvents),'auto');assert.deepEqual(await nav.boundingBox(),before);
 await action.click();await desktop.getByRole('menuitem',{name:'重命名清单',exact:true}).waitFor();await desktop.keyboard.press('Escape');await desktop.getByRole('menu').waitFor({state:'hidden'});
 await desktop.mouse.move(600,60);await nav.focus();assert.equal(await action.evaluate(e=>getComputedStyle(e).pointerEvents),'auto');
 console.log('V3_TOUCH_HOVER_OK',engine.name());await desktop.close();
 }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('touch release and movement use input timestamps even when delivery order differs from the hold timer',()=>localWorkspace(async(page,engine)=>{
 const row=page.locator('.task-row').filter({hasText:'整理今天的任务'});
 const body=row.locator('.task-body'),detail=page.locator('.details');
 const menu=page.locator('.task-action-menu[data-state=open]');
 const send=events=>body.evaluate((el,events)=>{
  for(const [type,at,dx=0] of events){
   const point={target:el,identifier:8,clientX:120+dx,clientY:240};
   const event=new Event(type,{bubbles:true,cancelable:true});
   Object.defineProperties(event,{
    timeStamp:{value:at},touches:{value:type==='touchend'?[]:[point]},changedTouches:{value:[point]}
   });
   el.dispatchEvent(event);
  }
 },events);
 const start=['touchstart',1000];
 // A blocked renderer can deliver both ends of a long press in one turn.
 await send([start,['touchend',1600]]);
 await page.waitForFunction(()=>document.querySelector('.details,.task-row.checked'));
 assert.equal(await detail.count(),0,engine);
 assert.equal(await row.locator('.multi-toggle').getAttribute('aria-pressed'),'true');
 await page.getByRole('button',{name:'退出选择',exact:true}).click();
 await row.locator('.task-check').waitFor();
 // A movement after the threshold cancels the hold without opening a menu.
 await send([start,['touchmove',1550,-95],['touchend',1600,-95]]);
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await menu.count(),0);
 assert.equal(await detail.count(),0);
 assert.equal(await row.locator('.multi-toggle').count(),0);
 // A short drag or tap queued before the threshold can arrive after its hint.
 const waitForHint=async()=>{
  await send([start]);
  await row.and(page.locator('[data-gesture=held]')).waitFor();
 };
 await waitForHint();
 await send([['touchmove',1032,-95],['touchend',1600,-95]]);
 await menu.waitFor();
 await page.keyboard.press('Escape');
 await menu.waitFor({state:'hidden'});
 await waitForHint();
 await send([['touchend',1032]]);
 await detail.waitFor();
 assert.equal(await page.locator('.task-row.checked').count(),0);
},{viewport:{width:390,height:844}}));
