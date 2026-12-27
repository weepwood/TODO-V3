import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {localWorkspace} from './fixtures/local-workspace.mjs';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 navigation indicators follow committed selection and fall back during layout changes',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const b=await engine.launch();try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await b.newPage({viewport,reducedMotion:'no-preference'});p.setDefaultTimeout(10000);
   try{
    await p.goto('http://127.0.0.1:'+server.address().port+'/?ui=desktop');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    const side=p.locator('.sidebar'),rail=p.locator('.rail'),mobile=viewport.width<860;
    // The fixture creates the data session before the lazy workspace mounts.
    await p.locator('.task-body').first().waitFor();
    const alignment=kind=>p.waitForFunction(kind=>{const root=document.querySelector(kind==='rail'?'.rail':'.sidebar');if(!root)return false;const i=root.querySelector('.navigation-indicator'),b=[...root.querySelectorAll(kind==='rail'?':scope > button[aria-pressed=true]':'button.nav-row[aria-current=page]')].find(b=>!b.closest('[inert],[hidden]')&&b.clientWidth);if(!b||!i||root.dataset.navigationReady!=='true')return false;const a=i.getBoundingClientRect(),r=b.getBoundingClientRect();return kind==='rail'?Math.abs(a.x-r.x)<1&&Math.abs(a.y-r.y)<1&&Math.abs(a.width-r.width)<1&&Math.abs(a.height-r.height)<1:Math.abs(a.y+a.height/2-r.y-r.height/2)<1&&Math.abs(a.x-r.x-4)<1},kind);
    const openSidebar=async()=>{if(mobile)await p.getByRole('button',{name:'打开导航',exact:true}).click();await alignment('sidebar')};
    if(!mobile)await alignment('rail');await openSidebar();
    const order=await side.locator('.sidebar-section-toggle').allTextContents();
    assert.ok(order.indexOf('常用')===0&&order.indexOf('我的清单')===1&&order.indexOf('更多筛选')>1,JSON.stringify(order));
    await side.getByRole('button',{name:'今天',exact:true}).click();
    await p.waitForFunction(()=>[...document.querySelectorAll('.sidebar button[aria-current=page]')].some(b=>b.textContent.includes('今天')));
    if(mobile)await openSidebar();else await alignment('sidebar');
    const filters=side.getByRole('button',{name:'常用',exact:true});
    await filters.click();await p.waitForFunction(()=>document.querySelector('.sidebar').dataset.navigationReady===undefined);
    await filters.click();await alignment('sidebar');
    // Keyboard reordering changes the active row geometry, not selection.
    await side.getByRole('button',{name:'今天',exact:true}).press('Alt+ArrowDown');await alignment('sidebar');
    if(mobile){await side.getByRole('button',{name:'关闭导航',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.sidebar').dataset.navigationReady===undefined);await rail.getByRole('button',{name:'日历',exact:true}).click();await rail.getByRole('button',{name:'日历',exact:true}).waitFor();assert.equal(await rail.getByRole('button',{name:'日历',exact:true}).getAttribute('aria-pressed'),'true');
     const more=rail.getByRole('button',{name:'更多',exact:true});await more.click();
     await p.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name:'统计',exact:true}).click();
     await more.getByText('统计',{exact:true}).waitFor();
     await p.waitForFunction(()=>{const b=document.querySelector('.mobile-nav button[aria-pressed=true]'),i=document.querySelector('.mobile-nav-indicator');return b?.textContent==='统计'&&Math.abs(b.getBoundingClientRect().x-i.getBoundingClientRect().x)<2});
    }
    else{
     // Keep a single shared node while the destination changes rapidly.
     await p.evaluate(()=>{const rail=document.querySelector('.rail');window.navProbe={indicator:rail.querySelector('.navigation-indicator')};rail.querySelector('button[aria-label="日历"]').click()});
     await p.waitForFunction(()=>{const r=document.querySelector('.rail'),i=r.querySelector('.navigation-indicator'),b=r.querySelector('button[aria-pressed=true]');return i===window.navProbe.indicator&&Math.abs(i.getBoundingClientRect().y-b.getBoundingClientRect().y)>1});
     await p.evaluate(()=>document.querySelector('.rail button[aria-label="专注"]').click());await alignment('rail');
     const more=rail.getByRole('button',{name:'更多工作台',exact:true});
     await more.focus();await more.press('Enter');await p.getByRole('menuitem',{name:'统计',exact:true}).waitFor();
     await p.keyboard.press('Escape');await p.getByRole('menu').waitFor({state:'hidden'});await p.waitForFunction(()=>document.activeElement===document.querySelector('.rail button[aria-label="更多工作台"]'));
     await more.press('Enter');await p.getByRole('menuitem',{name:'统计',exact:true}).click();await alignment('rail');
     assert.equal(await more.locator('span').textContent(),'统计');
     const range=p.getByRole('combobox',{name:'统计区间',exact:true});await range.focus();await range.press('Enter');await p.getByRole('option',{name:'近 30 天',exact:true}).waitFor();
     await p.keyboard.press('Escape');await p.getByRole('listbox').waitFor({state:'hidden'});await p.waitForFunction(()=>document.activeElement===document.querySelector('[role=combobox][aria-label="统计区间"]'));

     assert.equal(await p.evaluate(()=>document.querySelector('.rail .navigation-indicator')===window.navProbe.indicator),true);
     await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await rail.locator('.navigation-indicator').evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
     await rail.getByRole('button',{name:'任务',exact:true}).click();await alignment('rail');await alignment('sidebar');
     await p.getByRole('button',{name:'隐藏清单栏',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.sidebar').dataset.navigationReady===undefined);
     await p.getByRole('button',{name:'显示清单栏',exact:true}).click();await alignment('sidebar');
    }
    const g=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,w:innerWidth}));assert.ok(g.doc<=g.w+1);
    console.log('V3_NAVIGATION_CONTINUITY_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await b.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('侧栏展开中滚动到末项，焦点和按下的位置保持一致',()=>localWorkspace(async(page,engine)=>{
 const toggle=page.locator('.sidebar').getByRole('button',{name:'工作台工具',exact:true});
 const result=await toggle.evaluate(async button=>{
  const section=document.getElementById(button.getAttribute('aria-controls'));
  const clip=section.querySelector('.shared-disclosure-clip');
  const target=section.querySelector('[data-view-key="activity"]');
  const top=()=>target.getBoundingClientRect().top-section.getBoundingClientRect().top;
  // Pause a real transition before the last row is fully revealed. Focus
  // and scrollIntoView must scroll the sidebar, never its temporary clip.
  void section.offsetHeight;
  button.click();
  await Promise.resolve();
  const motion=section.getAnimations().find(a=>a.transitionProperty==='grid-template-rows');
  if(!motion)throw Error('Expected sidebar expansion');
  motion.pause();motion.currentTime=30;
  const partial=clip.clientHeight>0&&clip.clientHeight<clip.scrollHeight;
  const before=top();
  target.focus();
  target.scrollIntoView({block:'nearest'});
  const offset=top()-before;
  motion.finish();
  return {partial,offset,focused:document.activeElement===target};
 });
 assert.deepEqual(result,{partial:true,offset:0,focused:true},engine);
 await page.locator('.sidebar').getByRole('button',{name:'活动分析',exact:true}).click({delay:95});
 await page.getByRole('region',{name:'活动分析',exact:true}).waitFor();
},{reducedMotion:'no-preference'}));
