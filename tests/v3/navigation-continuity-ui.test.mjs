import {revealMore} from './fixtures/sidebar.mjs';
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
    const alignment=()=>p.waitForFunction(()=>{
     const root=document.querySelector('.sidebar'),i=root?.querySelector('.navigation-indicator');
     const b=[...root.querySelectorAll('button.nav-row[aria-current=page]')].find(b=>!b.closest('[inert],[hidden]')&&b.clientWidth);
     if(!b||!i||root.dataset.navigationReady!=='true')return false;
     const a=i.getBoundingClientRect(),r=b.getBoundingClientRect();
     return Math.abs(a.y+a.height/2-r.y-r.height/2)<1&&Math.abs(a.x-r.x-4)<1;
    });
    const openSidebar=async()=>{if(mobile)await p.getByRole('button',{name:'打开导航',exact:true}).click();await alignment()};
    await openSidebar();
    const order=await side.locator('.sidebar-section-toggle').allTextContents();
    assert.ok(order.indexOf('常用')===0&&order.indexOf('我的清单')===1&&order.indexOf('更多筛选')>1,JSON.stringify(order));
    if(!mobile){
     assert.equal(await rail.count(),0);
     assert.deepEqual(await side.locator('.sidebar-sections > .sidebar-sort-section > .sidebar-section-heading button.sidebar-section-toggle').allTextContents(),['常用','我的清单','视图','更多']);
     assert.deepEqual(await side.locator('#sidebar-section-filters .sidebar-row-label').allTextContents(),['收集箱','今天','日历','专注','习惯','所有任务']);
     assert.equal(await side.locator('.global-search-trigger kbd').textContent(),'⌘K');
     await p.waitForFunction(()=>document.querySelector('.sidebar [data-view-key=today] .sidebar-row-count').textContent!=='');
     const counts=await side.locator('#sidebar-section-filters .sidebar-row-count').allTextContents();
     assert.deepEqual(counts,['2','6','','','','11']);
     assert.deepEqual(await side.locator('#sidebar-section-lists .sidebar-row-count').allTextContents(),['4','3','2']);
     const dots=await side.locator('#sidebar-section-lists .sidebar-color-dot').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
     assert.equal(new Set(dots).size,3);
     const handle=side.getByRole('separator',{name:'调整清单栏宽度'});
     assert.equal(await handle.getAttribute('aria-valuenow'),'252');
     await handle.press('ArrowRight');
     assert.equal(await handle.getAttribute('aria-valuenow'),'268');
     await handle.press('ArrowLeft');
     assert.equal(await handle.getAttribute('aria-valuenow'),'252');
    }
    await side.getByRole('button',{name:'今天',exact:true}).click();
    await p.waitForFunction(()=>[...document.querySelectorAll('.sidebar button[aria-current=page]')].some(b=>b.textContent.includes('今天')));
    if(mobile)await openSidebar();else await alignment();
    const filters=side.getByRole('button',{name:'常用',exact:true});
    await filters.click();await p.waitForFunction(()=>document.querySelector('.sidebar').dataset.navigationReady===undefined);
    await filters.click();await alignment();
    // Keyboard reordering changes the active row geometry, not selection.
    await side.getByRole('button',{name:'今天',exact:true}).press('Alt+ArrowDown');await alignment();
    if(mobile){await side.getByRole('button',{name:'关闭导航',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.sidebar').dataset.navigationReady===undefined);await rail.getByRole('button',{name:'日历',exact:true}).click();await rail.getByRole('button',{name:'日历',exact:true}).waitFor();assert.equal(await rail.getByRole('button',{name:'日历',exact:true}).getAttribute('aria-pressed'),'true');
     const more=rail.getByRole('button',{name:'更多',exact:true});await more.click();
     await p.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name:'统计',exact:true}).click();
     await more.getByText('统计',{exact:true}).waitFor();
     await p.waitForFunction(()=>{const b=document.querySelector('.mobile-nav button[aria-pressed=true]'),i=document.querySelector('.mobile-nav-indicator');return b?.textContent==='统计'&&Math.abs(b.getBoundingClientRect().x-i.getBoundingClientRect().x)<2});
    }
    else{
     // A module switch and a list switch must move the same marker.
     await side.evaluate(el=>{window.navProbe={indicator:el.querySelector('.navigation-indicator')};el.querySelector('[data-view-key="planning:month"]').click()});
     await p.waitForFunction(()=>{
      const i=document.querySelector('.sidebar .navigation-indicator'),b=document.querySelector('.sidebar [data-view-key="planning:month"][aria-current=page]');
      return b&&i===window.navProbe.indicator&&Math.abs(i.getBoundingClientRect().y-b.getBoundingClientRect().y)>1;
     });
     await side.getByRole('button',{name:'专注',exact:true}).click();
     await side.locator('[data-view-key="module:focus"][aria-current=page]').waitFor();await alignment();
     const more=side.getByRole('button',{name:'更多',exact:true});
     await more.press('Enter');
     const business=side.getByRole('button',{name:'业务模块',exact:true});
     await business.focus();await p.keyboard.press('Escape');
     await business.waitFor({state:'hidden'});
     assert.equal(await more.evaluate(el=>el===document.activeElement),true);
     await more.press('Enter');await business.click();
     await side.getByRole('button',{name:'统计',exact:true}).click();
     await side.locator('[data-view-key="module:stats"][aria-current=page]').waitFor();
     await alignment();
     const range=p.getByRole('combobox',{name:'统计区间',exact:true});await range.focus();await range.press('Enter');await p.getByRole('option',{name:'近 30 天',exact:true}).waitFor();
     await p.keyboard.press('Escape');await p.getByRole('listbox').waitFor({state:'hidden'});await p.waitForFunction(()=>document.activeElement===document.querySelector('[role=combobox][aria-label="统计区间"]'));

     assert.equal(await p.evaluate(()=>document.querySelector('.sidebar .navigation-indicator')===window.navProbe.indicator),true);
     await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await side.locator('.navigation-indicator').evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
     await side.getByRole('button',{name:'任务',exact:true}).click();await side.locator('[data-view-key=today][aria-current=page]').waitFor();await alignment();
     await p.getByRole('button',{name:'隐藏清单栏',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.sidebar').dataset.navigationReady===undefined);
     const toolbar=p.locator('.toolbar');
     await toolbar.getByRole('button',{name:'全局搜索',exact:true}).click();
     await p.getByRole('dialog',{name:'命令面板',exact:true}).waitFor();
     await p.keyboard.press('Escape');
     await p.getByRole('dialog',{name:'命令面板',exact:true}).waitFor({state:'hidden'});
     await toolbar.getByRole('button',{name:'设置',exact:true}).waitFor();
     await p.getByRole('button',{name:'显示清单栏',exact:true}).click();await alignment();
     assert.equal(await toolbar.locator('.global-search-trigger,.v3-settings-entry').count(),0);
    }
    const g=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,w:innerWidth}));assert.ok(g.doc<=g.w+1);
    console.log('V3_NAVIGATION_CONTINUITY_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await b.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});

test('侧栏展开中滚动到末项，焦点和按下的位置保持一致',()=>localWorkspace(async(page,engine)=>{
 await revealMore(page.locator('.sidebar'));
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

async function searchPage(page){
 const search=page.getByRole('button',{name:'全局搜索',exact:true});
 const palette=page.getByRole('dialog',{name:'命令面板',exact:true});
 const input=palette.getByRole('combobox',{name:'搜索命令与任务'});
 const host=page.locator('.task-content'),row=text=>host.locator('.task-body').filter({hasText:text});
 const close=page.locator('.details').getByRole('button',{name:'关闭详情',exact:true});
 const filter=host.getByLabel('搜索任务',{exact:true});
 await search.click();await input.fill('分页任务');
 await palette.getByRole('button',{name:'查看全部任务结果'}).click();
 await palette.waitFor({state:'detached'});
 await row('分页任务 001').waitFor();
 await host.getByRole('button',{name:'下一页',exact:true}).click();
 await row('分页任务 051').waitFor();
 await filter.fill('尚未执行的条件');
 const top=await host.evaluate(el=>{el.scrollTop=430;return el.scrollTop});
 assert.ok(top>300);
 const select=async title=>{
  await search.click();await input.fill(title);
  await palette.getByRole('option').filter({hasText:title}).click();
  await palette.waitFor({state:'detached'});
  await page.waitForFunction(value=>document.querySelector('.details [aria-label="任务标题"]')?.value===value,title);
 };
 const restored=async()=>{
  await page.locator('.details').waitFor({state:'detached'});
  await row('分页任务 051').waitFor();
  await host.locator('.v3-pagination').getByText(/第 2 页/).waitFor();
  await page.waitForFunction(y=>Math.abs(document.querySelector('.task-content').scrollTop-y)<2,top);
  assert.equal(await filter.inputValue(),'尚未执行的条件');
  assert.equal(await row('分页任务 001').count(),0);
 };
 return {row,close,select,restored,host};
}

test('命令面板定位已加载的第二页行，关闭后保留搜索、草稿和阅读位置',()=>localWorkspace(async page=>{
 const {row,close,select,restored,host}=await searchPage(page);
 const target='分页任务 100',id=await row(target).getAttribute('data-task-id');
 await page.evaluate(()=>{
  const {app}=window.fixture,read=app.taskWorkspace;
  window.fixture.pageReads=[];
  app.taskWorkspace=(...args)=>{window.fixture.pageReads.push(args[0]);return read(...args)};
 });
 await select(target);
 await page.waitForFunction(id=>{
  const active=document.activeElement,box=document.querySelector('.task-content').getBoundingClientRect();
  return active?.dataset.taskId===id&&active.getBoundingClientRect().bottom<=box.bottom+1;
 },id);
 assert.equal(await row(target).getAttribute('aria-pressed'),'true');
 await close.click();await restored();
 await page.waitForFunction(id=>document.activeElement?.dataset.taskId===id,id);
 assert.deepEqual(await page.evaluate(()=>window.fixture.pageReads),[]);
 await host.getByRole('button',{name:'上一页',exact:true}).click();
 await row('分页任务 001').waitFor();
},{search:'?multipage'}));

test('从搜索第二页定位清单第三页末行，关闭详情恢复原搜索页和滚动位置',()=>localWorkspace(async page=>{
 const {row,close,select,restored,host}=await searchPage(page);
 const target='分页任务 125';
 assert.equal(await row(target).count(),0);
 await select(target);
 await host.locator('.v3-pagination').getByText('第 3 页',{exact:true}).waitFor();
 const id=await row(target).getAttribute('data-task-id');
 await page.waitForFunction(id=>{
  const active=document.activeElement,box=document.querySelector('.task-content').getBoundingClientRect();
  if(!id||active?.dataset.taskId!==id)return false;
  const rect=active.getBoundingClientRect();
  return rect.height>0&&rect.top>=box.top-1&&rect.bottom<=box.bottom+1;
 },id);
 assert.equal(await row(target).getAttribute('aria-pressed'),'true');
 await close.click();await restored();
 assert.equal(await row(target).count(),0);
 await page.waitForFunction(()=>document.activeElement?.matches('.global-search-trigger'));
},{search:'?multipage'}));

test('跨清单查看后等待原搜索页发布再恢复，主动换视图则取消返回',()=>localWorkspace(async page=>{
 const {row,close,select,restored}=await searchPage(page);
 const target='检查 V3 索引性能';
 await select(target);
 const id=await row(target).getAttribute('data-task-id');
 await page.waitForFunction(id=>document.activeElement?.dataset.taskId===id,id);
 await page.evaluate(()=>{
  const {app}=window.fixture,read=app.taskWorkspace;
  app.taskWorkspace=async(...args)=>{
   if(args[0]?.kind==='search'&&args[2]){
    app.taskWorkspace=read;
    await new Promise(resolve=>{window.fixture.restorePage=resolve});
   }
   return read(...args);
  };
 });
 await close.click();
 await page.waitForFunction(()=>!!window.fixture.restorePage);
 assert.notEqual(await page.evaluate(()=>document.activeElement?.dataset.taskId),id);
 await page.evaluate(()=>window.fixture.restorePage());
 await restored();
 await page.waitForFunction(()=>document.activeElement?.matches('.global-search-trigger'));
 await select(target);await row(target).waitFor();
 await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
 await page.locator('.sidebar button[aria-current=page]').filter({hasText:'今天'}).waitFor();
 await close.click();await page.locator('.details').waitFor({state:'detached'});
 assert.equal(await page.locator('.sidebar button[aria-current=page]').filter({hasText:'今天'}).count(),1);
 assert.equal(await row('分页任务 051').count(),0);
},{search:'?multipage',reducedMotion:'no-preference'}));

test('从搜索结果直接打开详情，关闭后焦点和阅读位置回到原行',()=>localWorkspace(async page=>{
 const {row,close,host}=await searchPage(page);
 const target=row('分页任务 063');
 await target.evaluate(button=>{button.scrollIntoView({block:'center'});button.focus({preventScroll:true})});
 const before=await host.evaluate(el=>el.scrollTop);
 await page.keyboard.press('Enter');
 await page.locator('.details [aria-label="任务标题"]').waitFor();
 await host.evaluate(el=>{el.scrollTop=0});
 await close.click();await page.locator('.details').waitFor({state:'detached'});
 await page.waitForFunction(id=>document.activeElement?.dataset.taskId===id,await target.getAttribute('data-task-id'));
 assert.ok(before>0&&Math.abs(await host.evaluate(el=>el.scrollTop)-before)<2);
},{search:'?multipage'}));

test('返回搜索时游标已经过期，保留条件但不把旧页的滚动值用在首页',()=>localWorkspace(async page=>{
 const {row,close,select,host}=await searchPage(page);
 await select('检查 V3 索引性能');
 await row('检查 V3 索引性能').waitFor();
 await page.evaluate(async()=>{
  const {app}=window.fixture;
  const task=await app.find(document.querySelector('.task-body[data-task-id]').dataset.taskId);
  await app.execute({type:'task.edit',id:task.id,baseRevision:task.revision,patch:{notes:'模拟另一端编辑'}});
 });
 await page.waitForFunction(()=>!document.querySelector('[aria-label="筛选任务"]')?.disabled);
 await close.click();await row('分页任务 001').waitFor();
 await host.locator('.v3-pagination').getByText(/第 1 页/).waitFor();
 assert.equal(await host.getByLabel('搜索任务',{exact:true}).inputValue(),'尚未执行的条件');
 assert.equal(await host.evaluate(el=>el.scrollTop),0);
 assert.equal(await row('分页任务 051').count(),0);
},{search:'?multipage'}));
