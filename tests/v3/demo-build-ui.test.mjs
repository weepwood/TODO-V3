import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync,existsSync,statSync,readdirSync,rmSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {chromium,webkit} from 'playwright';

const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
function response(dir,path){
 const file=resolve(dir,path||'index.html');
 if(!file.startsWith(dir+sep)||!existsSync(file)||!statSync(file).isFile())return {status:404,body:''};
 return {status:200,contentType:mime[extname(file)]??'application/octet-stream',body:readFileSync(file)};
}
test('optimized isolated demo retains lazy modules and hosted boundary',async()=>{
 const build=flags=>execFileSync(process.execPath,['scripts/build-v3-local-demo.mjs',...flags],{encoding:'utf8',timeout:120000}).trim();
 const local=build([]),hosted=build(['--pages']);let server;
 try{
  for(const dir of [local,hosted]){
   assert.ok(readFileSync(resolve(dir,'index.html'),'utf8').includes('type="module"'));
   assert.ok(!existsSync(resolve(dir,'sw.js')));
   for(const f of ['components.html','gallery.js','gallery.css'])assert.ok(existsSync(resolve(dir,f)),f);
   const files=readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.js'));
   const bytes=files.reduce((n,f)=>n+statSync(resolve(dir,f)).size,0);
   // Standalone gallery has a separate 100 KB distribution allowance; initial workbench budget below is unchanged.
   assert.ok(files.length>1&&bytes<=3700000,JSON.stringify({files:files.length,bytes}));
  }
  server=createServer((req,res)=>{const path=new URL(req.url,'http://127.0.0.1').pathname.slice(1),r=response(local,path);res.writeHead(r.status,{'content-type':r.contentType??'text/plain'});res.end(r.body)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,hostOrigin='https://weepwood.github.io',hostBase='/TODO-V3/';
  for(const engine of [chromium,webkit]){
   const browser=await engine.launch();
   try{
    for(const [dir,url,isHosted] of [[local,origin+'/?settings',false],[hosted,hostOrigin+hostBase+'?settings',true]]){
     const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:1000},reducedMotion:'reduce'});
     await context.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(isHosted&&u.origin===hostOrigin&&u.pathname.startsWith(hostBase))return r.fulfill(response(hosted,u.pathname.slice(hostBase.length)));
      if(!isHosted&&u.origin===origin)return r.continue();
      return r.abort();
     });
     const p=await context.newPage();p.setDefaultTimeout(15000);const requested=new Set(),errors=[];
     p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const u=new URL(r.url());if(u.pathname.endsWith('.js'))requested.add(isHosted?u.pathname.slice(hostBase.length):u.pathname.slice(1))});
     await p.goto(url);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
     if(!isHosted){await settings.waitFor();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
     else{assert.equal(await settings.count(),0);await p.getByText('在线演示 · 本机数据',{exact:true}).waitFor()}
     await p.locator('.task-body').filter({hasText:'整理今天的任务'}).waitFor();
     const initial=[...requested],raw=initial.reduce((n,f)=>n+statSync(resolve(dir,f)).size,0),gzip=initial.reduce((n,f)=>n+gzipSync(readFileSync(resolve(dir,f))).length,0);
     assert.ok(raw<=1800000&&gzip<=570000,JSON.stringify({raw,gzip,initial}));
     assert.ok(!initial.some(f=>/ActivityWorkspace-|note-workbench-|PlanningWorkspace-|TimelineWorkspace-|BusinessWorkspace-|StatisticsWorkspace-|SmartLists-|WorkflowWorkspace-/.test(f)));
     if(isHosted)assert.ok(!initial.some(f=>f.includes('WorkspaceSettings-')));
     const side=p.locator('.sidebar');const tools=side.getByRole('button',{name:'工作台工具',exact:true});if(await tools.getAttribute('aria-expanded')==='false')await tools.click();
     await side.getByRole('button',{name:'活动分析',exact:true}).click();const activity=p.getByRole('region',{name:'活动分析',exact:true});
     await activity.getByRole('button',{name:'查看合成示例',exact:true}).click();await activity.getByRole('heading',{name:'软件排行',exact:true}).waitFor();
     assert.ok([...requested].some(f=>f.includes('ActivityWorkspace-')));
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.getByRole('navigation',{name:'设置分类'}).waitFor();
     assert.ok([...requested].some(f=>f.includes('WorkspaceSettings-')));
     await settings.getByRole('button',{name:'外观与布局',exact:true}).click();
     const profile=settings.getByRole('combobox',{name:'经典视觉规范'});
     await profile.click();await p.getByRole('option',{name:'TODO Studio（新版）'}).click();
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--control-height').trim()),'32px');
     assert.equal(await p.locator('.toolbar .global-search-trigger').evaluate(el=>el.getBoundingClientRect().height),32);
     assert.equal(await settings.locator('.settings-navigation').evaluate(el=>getComputedStyle(el).gap),'4px');
     assert.equal(await settings.locator('.settings-section:not([hidden]) .settings-section-heading').evaluate(el=>getComputedStyle(el).marginBottom),'16px');

     await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
     const today=side.locator('.nav-row').filter({hasText:'今天'}).first();
     await today.click();
     const task=p.locator('.task-body').filter({hasText:'整理今天的任务'}).first();
     await task.waitFor();
     const nav=await today.evaluate(el=>({height:el.getBoundingClientRect().height,radius:getComputedStyle(el).borderRadius,iconDelta:Math.abs(el.querySelector('.sidebar-row-icon').getBoundingClientRect().y+el.querySelector('.sidebar-row-icon').getBoundingClientRect().height/2-el.getBoundingClientRect().y-el.getBoundingClientRect().height/2)}));
     assert.equal(nav.height,32);assert.equal(nav.radius,'6px');assert.ok(nav.iconDelta<1,JSON.stringify(nav));
     const row=task.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," task-row ")][1]');
     // Measure a connected row atomically; WebKit can replace it during the
     // asynchronously refreshed task projection between locator calls.
     const rowGeometry=await (await p.waitForFunction(()=>{
      const el=[...document.querySelectorAll('.task-row')].find(e=>e.textContent.includes('整理今天的任务'));
      if(!el?.isConnected||el.getBoundingClientRect().height===0)return false;
      const style=getComputedStyle(el);
      return {height:el.getBoundingClientRect().height,min:parseFloat(style.minHeight),token:parseFloat(style.getPropertyValue('--task-row-height'))};
     })).jsonValue();
     const rowHeight=rowGeometry.height;
     assert.ok(rowHeight+0.5>=rowGeometry.min&&rowGeometry.token===48,JSON.stringify(rowGeometry));
     await task.click();
     await p.locator('.detail-content[data-inspector=true]').waitFor();
     await p.locator('.detail-section-card').first().waitFor();
     const detail=await p.locator('.detail-section-stack').first().evaluate(el=>({gap:getComputedStyle(el).gap,overflow:el.scrollWidth-el.clientWidth}));
     assert.equal(detail.gap,'6px');assert.ok(detail.overflow<=1,JSON.stringify(detail));
     assert.equal(await row.evaluate(el=>getComputedStyle(el,'::after').backgroundColor),'rgba(0, 0, 0, 0)');
     assert.ok(Math.abs(await row.evaluate(el=>el.getBoundingClientRect().height)-rowHeight)<1);
     await p.getByRole('button',{name:'关闭详情',exact:true}).click();await p.locator('.detail-content[data-inspector=true]').waitFor({state:'detached'});
     const planningNav=side.getByRole('button',{name:'规划视图',exact:true});
     if(await planningNav.getAttribute('aria-expanded')==='false')await planningNav.click();
     for(const name of ['月历','周历','看板','四象限','每日规划']){
      await side.getByRole('button',{name,exact:true}).click();
      const region=p.getByRole('region',{name,exact:true});
      await region.waitFor();
      if(name==='月历'||name==='周历'){
       const header=region.locator('.v3-calendar-header').first();await header.waitFor();
       assert.equal(await header.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(247, 247, 248)');
       const surface=region.locator('.v3-calendar-surface');
       assert.equal(await surface.evaluate(el=>getComputedStyle(el,'::after').borderRadius),'10px');
      }else if(name==='看板'||name==='四象限'){
       const column=region.locator('.board-column').first();await column.waitFor();
       assert.equal(await column.evaluate(el=>getComputedStyle(el).borderRadius),'10px');
       const card=region.locator('.board-task-card').first();await card.waitFor();
       assert.equal(await card.evaluate(el=>getComputedStyle(el).borderRadius),'6px');
       assert.equal(await card.evaluate(el=>getComputedStyle(el).paddingTop),'8px');
      }else{
       await region.locator('.v3-timeline-tools').waitFor();
       await region.getByRole('button',{name:'列表模式',exact:true}).click();
       await region.getByRole('button',{name:'时间块模式',exact:true}).click();
      }
     }
     const businessNav=side.getByRole('button',{name:'业务模块',exact:true});
     if(await businessNav.getAttribute('aria-expanded')==='false')await businessNav.click();
     for(const name of ['统计','专注','习惯']){
      const navigation=side.getByRole('button',{name,exact:true});
      await navigation.click();
      const region=p.getByRole('region',{name,exact:true});await region.waitFor();
      if(name==='统计'){
       const card=region.locator('.stat-card').first();await card.waitFor();
       assert.equal(await card.evaluate(el=>getComputedStyle(el).borderRadius),'10px');
       const metric=region.locator('.stats-overview-metrics.metric-cards>div>strong').first();
       await metric.waitFor();assert.equal(await metric.evaluate(el=>getComputedStyle(el).fontWeight),'600');
      }else if(name==='专注'){
       const timer=region.locator('.focus-card');await timer.waitFor();
       assert.equal(await timer.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
       await timer.locator('.timer-ring').waitFor();
      }else{
       const habit=region.locator('.habit-row').first();await habit.waitFor();
       const title=habit.locator('.habit-info h3');await title.waitFor();
       assert.equal(await title.evaluate(el=>getComputedStyle(el).fontSize),'14px');
       const day=habit.locator('.habit-days button').first();await day.waitFor();
       assert.ok(await day.evaluate(el=>el.getBoundingClientRect().height)>=36);
      }
     }
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.getByRole('navigation',{name:'设置分类'}).waitFor();
     await settings.getByRole('button',{name:'外观与布局',exact:true}).click();
     await profile.click();await p.getByRole('option',{name:'原版（兼容）'}).click();
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='legacy');
     await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
     // The isolated demo and authenticated host share the same scoped
     // appearance port; verify an actual page reload, not just a DOM flag.
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();
     await settings.getByRole('button',{name:'外观与布局',exact:true}).click();
     await profile.click();await p.getByRole('option',{name:'TODO Studio（新版）'}).click();
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     await p.reload();await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     assert.deepEqual(errors,[]);
     const gallery=await context.newPage();gallery.on('pageerror',e=>errors.push(e.message));
     const galleryUrl=isHosted?hostOrigin+hostBase+'components.html':origin+'/components.html';
     await gallery.goto(galleryUrl);await gallery.getByRole('heading',{name:'组件展厅',exact:true}).waitFor();
     await gallery.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     const primary=gallery.getByRole('button',{name:'主要操作',exact:true});
     const height=()=>primary.evaluate(el=>el.getBoundingClientRect().height);
     assert.equal(await height(),32);
     await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:'紧凑',exact:true}).click();
     assert.equal(await height(),28);
     await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:'舒展',exact:true}).click();
     assert.equal(await height(),36);
     await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:'跟随应用',exact:true}).click();
     await gallery.getByRole('group',{name:'展厅视觉规范'}).getByRole('button',{name:'原版',exact:true}).click();
     await gallery.waitForFunction(()=>document.documentElement.dataset.visualProfile==='legacy');
     assert.equal(await height(),36);
     await gallery.getByRole('group',{name:'展厅视觉规范'}).getByRole('button',{name:'TODO Studio',exact:true}).click();
     await gallery.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     const originalStorage=await gallery.evaluate(()=>JSON.stringify({...localStorage}));
     await gallery.getByRole('switch',{name:'演示开关'}).click();
     assert.equal(await gallery.getByRole('switch',{name:'演示开关'}).getAttribute('aria-checked'),'true');
     await gallery.getByRole('button',{name:'深色',exact:true}).click();
     assert.equal(await gallery.locator('html').getAttribute('data-theme'),'dark');
     await gallery.getByRole('button',{name:'完成 整理组件设计',exact:true}).click();
     await gallery.getByRole('button',{name:'取消完成 整理组件设计',exact:true}).waitFor();
     await gallery.getByRole('button',{name:'打开示例弹窗',exact:true}).click();
     const modal=gallery.getByRole('dialog',{name:'组件示例弹窗'});await modal.waitFor();
     await modal.getByRole('button',{name:'确认',exact:true}).click();await modal.waitFor({state:'hidden'});
     const combo=gallery.getByRole('button',{name:'打开组合弹窗'});
     await combo.click();
     const structured=gallery.getByRole('dialog',{name:'组合控件示例'});await structured.waitFor();
     const footer=structured.locator('.dialog-actions');
     const geometry=await footer.evaluate(el=>{const f=el.getBoundingClientRect(),d=el.closest('.dialog').getBoundingClientRect();return {left:f.left-d.left,right:d.right-f.right}});
     assert.ok(geometry.left<=2&&geometry.right<=2,JSON.stringify(geometry));
     await structured.getByRole('combobox',{name:'组合任务优先级'}).click();
     await gallery.getByRole('option',{name:'高优先级'}).click();
     await structured.getByRole('button',{name:'保存示例'}).click();
     await structured.waitFor({state:'hidden'});
     await gallery.getByRole('button',{name:'组合操作菜单'}).click();
     await gallery.getByRole('menuitem',{name:'编辑任务'}).waitFor();
     await gallery.keyboard.press('Escape');
     await gallery.getByRole('menu').waitFor({state:'hidden'});
     await gallery.getByRole('button',{name:'重置演示',exact:true}).click();
     assert.equal(await gallery.getByRole('switch',{name:'演示开关'}).getAttribute('aria-checked'),'false');
     assert.equal(await gallery.evaluate(()=>JSON.stringify({...localStorage})),originalStorage);
     await gallery.setViewportSize({width:390,height:844});
     assert.ok(await height()>=44);
     assert.equal(await gallery.evaluate(()=>document.documentElement.scrollWidth),390);
     await gallery.close();assert.deepEqual(errors,[]);
     console.log('V3_DEMO_BUILD_OK',engine.name(),isHosted?'hosted':'local',JSON.stringify({initialRaw:raw,initialGzip:gzip,initialFiles:initial.length}));
     await context.close();
    }
   }finally{await browser.close()}
  }
 }finally{if(server)await new Promise(r=>server.close(r));for(const dir of [local,hosted])rmSync(dir,{recursive:true,force:true})}
});
