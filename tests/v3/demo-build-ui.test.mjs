import {revealMore} from './fixtures/sidebar.mjs';
import {shiftCivilClock} from './fixtures/shift-civil-clock.mjs';
import test from 'node:test';
import {verifyNoteWorkbench} from './fixtures/markdown-journey.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync,existsSync,statSync,readdirSync,rmSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import {chromium,webkit} from 'playwright';

// The popup follows the trigger's measured box, including CSS transforms.
async function openStableSelect(page,trigger){
 await trigger.scrollIntoViewIfNeeded();
 const box=await trigger.boundingBox();
 assert.ok(box?.width>0);
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 // Radix hides the trigger from the accessibility tree while open.
 const anchor=await trigger.elementHandle();
 const sample=()=>anchor.evaluate(async el=>{
  const widths=[];
  for(let i=0;i<6;i++){
   await new Promise(requestAnimationFrame);
   widths.push(el.getBoundingClientRect().width);
  }
  return widths;
 });
 let pressed;
 await page.mouse.down();
 try{pressed=await sample()}finally{await page.mouse.up()}
 await page.locator('.smart-select-content[data-state=open]').waitFor();
 const widths=[...pressed,...await sample()];
 assert.ok(widths.every(w=>Math.abs(w-box.width)<=1),JSON.stringify({initial:box.width,widths}));
}

async function verifyCalendarHeaders(region,name,expectedDate){
 const headers=region.locator('.v3-calendar-header');
 await headers.first().waitFor();
 const colors=await headers.evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).map(el=>{
  const frame=el.closest('.v3-calendar-surface'),probe=document.createElement('span');
  probe.hidden=true;
  el.append(probe);
  const read=token=>{probe.style.backgroundColor='var('+token+')';return getComputedStyle(probe).backgroundColor};
  const result={date:el.dataset.date,chosen:el.classList.contains('todo-selected-day'),
   color:getComputedStyle(el).backgroundColor,base:getComputedStyle(frame).backgroundColor,
   normal:read('--v3-editor'),active:read('--active'),today:el.getAttribute('aria-current')==='date',
   shadow:getComputedStyle(el).boxShadow,accent:read('--accent')};
  probe.remove();
  return result;
 }));
 assert.equal(colors.length,7);
 const selected=colors.filter(c=>c.chosen);
 assert.equal(selected.length,name==='周历'?1:0,JSON.stringify(colors));
 // A Monday can be selected. It must use the active surface, like any other day.
 for(const c of colors){
  assert.notEqual(c.normal,c.active);
  assert.notEqual(c.normal,'rgba(0, 0, 0, 0)');
  assert.equal(c.color,c.chosen?c.active:c.normal);
  assert.notEqual(c.color,c.base);
  if(c.today&&name==='周历'){
   assert.ok(c.shadow.includes('inset')&&c.shadow.includes('-3px')&&c.shadow.includes(c.accent),JSON.stringify(c));
  }
 }
 if(expectedDate){
  if(name==='周历'){
   assert.equal(selected[0].date,expectedDate);
   assert.deepEqual(colors.filter(c=>c.today).map(c=>c.date),[expectedDate]);
  }
  else assert.deepEqual(await region.locator('.v3-calendar-day.todo-selected-day').evaluateAll(days=>days.map(d=>d.dataset.date)),[expectedDate]);
 }
}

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
   console.log('V3_DEMO_ALL_JS',dir===local?'local':'hosted',bytes);
   assert.ok(files.length>1&&bytes<=3700000,JSON.stringify({files:files.length,bytes}));
  }
  server=createServer((req,res)=>{const path=new URL(req.url,'http://127.0.0.1').pathname.slice(1),r=response(local,path);res.writeHead(r.status,{'content-type':r.contentType??'text/plain'});res.end(r.body)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port,hostOrigin='https://weepwood.github.io',hostBase='/TODO-V3/';
  for(const engine of [chromium,webkit]){
   const browser=await engine.launch();
   try{
    for(const [dir,url,isHosted] of [[local,origin+'/?settings',false],[hosted,hostOrigin+hostBase+'?settings',true]]){
     const context=await browser.newContext({timezoneId:isHosted?'Asia/Shanghai':undefined,serviceWorkers:'block',viewport:{width:1440,height:1000},reducedMotion:'reduce'});
     await context.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(isHosted&&u.origin===hostOrigin&&u.pathname.startsWith(hostBase))return r.fulfill(response(hosted,u.pathname.slice(hostBase.length)));
      if(!isHosted&&u.origin===origin)return r.continue();
      return r.abort();
     });
     const p=await context.newPage();p.setDefaultTimeout(15000);const requested=new Set(),errors=[];
     p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const u=new URL(r.url());if(u.pathname.endsWith('.js'))requested.add(isHosted?u.pathname.slice(hostBase.length):u.pathname.slice(1))});
     // Exercise both a live date and a first-of-month Monday in the isolated hosted build.
     if(isHosted)await shiftCivilClock(p,'2027-02-01T03:00:00Z');
     await p.goto(url);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
     if(!isHosted){await settings.waitFor();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
     else{assert.equal(await settings.count(),0);await p.getByText('在线演示 · 本机数据',{exact:true}).waitFor()}
     await p.locator('.task-body').filter({hasText:'整理今天的任务'}).waitFor();
     assert.equal(await p.evaluate(()=>document.documentElement.dataset.visualProfile),'studio');
     const initial=[...requested],raw=initial.reduce((n,f)=>n+statSync(resolve(dir,f)).size,0),gzip=initial.reduce((n,f)=>n+gzipSync(readFileSync(resolve(dir,f))).length,0);
     assert.ok(raw<=1800000&&gzip<=570000,JSON.stringify({raw,gzip,initial}));
     assert.ok(!initial.some(f=>/ActivityWorkspace-|note-workbench-|PlanningWorkspace-|TimelineWorkspace-|BusinessWorkspace-|StatisticsWorkspace-|SmartLists-|WorkflowWorkspace-/.test(f)));
     if(isHosted)assert.ok(!initial.some(f=>f.includes('WorkspaceSettings-')));
     const side=p.locator('.sidebar');await revealMore(side);const tools=side.getByRole('button',{name:'工作台工具',exact:true});if(await tools.getAttribute('aria-expanded')==='false')await tools.click();
     await side.getByRole('button',{name:'活动分析',exact:true}).click();const activity=p.getByRole('region',{name:'活动分析',exact:true});
     await activity.getByRole('button',{name:'查看合成示例',exact:true}).click();await activity.getByRole('heading',{name:'软件排行',exact:true}).waitFor();
     assert.ok([...requested].some(f=>f.includes('ActivityWorkspace-')));
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.getByRole('navigation',{name:'设置分类'}).waitFor();
     assert.ok([...requested].some(f=>f.includes('WorkspaceSettings-')));
     await settings.getByRole('button',{name:'外观与布局',exact:true}).click();
     const profile=settings.getByRole('combobox',{name:'经典视觉规范'});
     await profile.click();await p.getByRole('option',{name:'TODO Studio（新版）'}).click();
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--control-height').trim()),'36px');
     assert.equal(await p.locator('.sidebar .global-search-trigger').evaluate(el=>el.getBoundingClientRect().height),36);
     assert.equal(await settings.locator('.settings-navigation').evaluate(el=>getComputedStyle(el).gap),'4px');
     assert.equal(await settings.locator('.settings-section:not([hidden]) .settings-section-heading').evaluate(el=>getComputedStyle(el).marginBottom),'16px');

     await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
     const today=side.locator('.nav-row').filter({hasText:'今天'}).first();
     await today.click();
     const task=p.locator('.task-body').filter({hasText:'整理今天的任务'}).first();
     await task.waitFor();
     const nav=await today.evaluate(el=>({height:el.getBoundingClientRect().height,radius:getComputedStyle(el).borderRadius,iconDelta:Math.abs(el.querySelector('.sidebar-row-icon').getBoundingClientRect().y+el.querySelector('.sidebar-row-icon').getBoundingClientRect().height/2-el.getBoundingClientRect().y-el.getBoundingClientRect().height/2)}));
     assert.equal(nav.height,36);assert.equal(nav.radius,'10px');assert.ok(nav.iconDelta<1,JSON.stringify(nav));
     const headingGeometry=async(locator,expectedTop=20)=>{
      // WebKit can hand back an element from an immediately replaced async module.
      // Re-resolve only detached elements; never retry an actual geometry violation.
      let g=null;
      for(let frame=0;frame<20&&!g;frame++){
       g=await locator.evaluate(el=>{
        const area=el.closest('.task-content'),title=el.querySelector('h1,h2');
        if(!el.isConnected||!area||!title)return null;
        const r=el.getBoundingClientRect(),a=area.getBoundingClientRect(),ts=getComputedStyle(title);
        return {top:r.top-a.top,font:ts.fontSize,line:ts.lineHeight,overflow:area.scrollWidth-area.clientWidth,viewport:innerWidth,editorial:el.dataset.editorialHeading==='true'};
       });
       if(!g)await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
      }
      assert.ok(g,'Workspace heading never stayed attached for measurement');
      assert.ok(Math.abs(g.top-expectedTop)<=1&&g.font===(g.viewport<=860?'22px':'27px')&&g.overflow<=1,JSON.stringify(g));
      return g;
     };
     const taskHeading=p.locator('.heading[data-task-heading=true]');
     await headingGeometry(taskHeading);
     // Group headers retain the sidebar owner's compact rhythm.
     const sectionInsets=await side.locator('.sidebar-section-heading').evaluateAll(els=>els.map(el=>parseFloat(getComputedStyle(el).paddingTop)));
     assert.ok(sectionInsets.length>0&&sectionInsets.every(n=>n===0),JSON.stringify(sectionInsets));

     const headingTools=await p.locator('.heading[data-task-heading=true] .view-toolbar>button').evaluateAll(els=>els.map(el=>{
      const r=el.getBoundingClientRect(),svg=el.querySelector('svg')?.getBoundingClientRect();
      return {label:el.getAttribute('aria-label'),text:el.textContent.trim(),w:r.width,h:r.height,icon:svg?.width,dy:svg?Math.abs((r.top+r.bottom-svg.top-svg.bottom)/2):99};
     }));
     assert.ok(headingTools.length>=3&&headingTools.every(g=>g.label&&g.w>=36&&g.h===36&&g.icon===16&&g.dy<=1),JSON.stringify(headingTools));
     assert.ok(headingTools.filter(t=>t.text).length>=2,JSON.stringify(headingTools));
     const capture=await p.locator('.task-capture-toolbar').evaluate(el=>{
      const form=el.querySelector('.quick-add'),icon=form.querySelector('svg'),input=form.querySelector('input'),button=form.querySelector('button'),s=getComputedStyle(form);
      const center=e=>{const r=e.getBoundingClientRect();return r.top+r.height/2};
      return {align:Math.abs(center(icon)-center(input)),overflow:el.scrollWidth-el.clientWidth,buttonHidden:getComputedStyle(button).display==='none',edge:s.borderLeftWidth,shadow:s.boxShadow};
     });
     assert.ok(capture.align<=1&&capture.overflow<=1&&capture.buttonHidden&&capture.edge==='0px'&&capture.shadow==='none',JSON.stringify(capture));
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
     const group=await (await p.waitForFunction(()=>{
      const row=[...document.querySelectorAll('.task-row')].find(e=>e.textContent.includes('整理今天的任务')),el=row?.closest('.task-group')?.querySelector('.group-collapse');
      if(!el?.isConnected||!el.getBoundingClientRect().width)return false;
      const title=el.querySelector('span').getBoundingClientRect(),count=el.querySelector('small'),c=count.getBoundingClientRect();
      return {gap:c.left-title.right,token:parseFloat(getComputedStyle(el).getPropertyValue('--task-group-label-gap')),background:getComputedStyle(count).backgroundColor,expanded:el.getAttribute('aria-expanded')};
     })).jsonValue();
     assert.ok(Math.abs(group.gap-group.token)<=1&&group.background==='rgba(0, 0, 0, 0)'&&group.expanded==='true',JSON.stringify(group));
     const rowAction=await (await p.waitForFunction(()=>{const row=[...document.querySelectorAll('.task-row')].find(e=>e.textContent.includes('整理今天的任务')),el=row?.querySelector('.task-more');if(!el?.isConnected||!el.getBoundingClientRect().width)return false;const r=el.getBoundingClientRect(),svg=el.querySelector('svg').getBoundingClientRect();return {w:r.width,h:r.height,icon:svg.width,dx:Math.abs((r.left+r.right-svg.left-svg.right)/2),dy:Math.abs((r.top+r.bottom-svg.top-svg.bottom)/2)}})).jsonValue();
     assert.ok(rowAction.w===32&&rowAction.h===32&&rowAction.icon===16&&rowAction.dx<=1&&rowAction.dy<=1,JSON.stringify(rowAction));

     assert.ok(rowHeight+0.5>=rowGeometry.min&&rowGeometry.token===48,JSON.stringify(rowGeometry));
     await task.click();
     await p.locator('.detail-content[data-inspector=true]').waitFor();
     await p.locator('.v3-document-home').waitFor();
     const properties=await p.locator('.v3-detail-quick').evaluate(el=>{
      const children=[...el.querySelectorAll(':scope > .editable-property')],s=getComputedStyle(el);
      return {mode:s.display,overflow:el.scrollWidth-el.clientWidth,widths:children.map(f=>f.getBoundingClientRect().width),
       labels:children.map(f=>f.querySelector('.property-label').textContent),radius:s.borderRadius,edge:s.borderTopWidth,shadow:s.boxShadow};
     });
     assert.ok(properties.mode==='grid'&&properties.overflow<=1&&properties.widths.length===6&&properties.widths.every(n=>n>0),JSON.stringify(properties));

     assert.deepEqual(properties.labels,['计划日期','优先级','安排','截止期限','提醒','标签']);
     assert.deepEqual([properties.radius,properties.edge,properties.shadow],['16px','1px','none']);
     assert.notEqual(await row.evaluate(el=>getComputedStyle(el,'::before').opacity),'0');
     assert.ok(Math.abs(await row.evaluate(el=>el.getBoundingClientRect().height)-rowHeight)<1);
     await verifyNoteWorkbench(p);
     await p.getByRole('button',{name:'关闭详情',exact:true}).click();await p.locator('.detail-content[data-inspector=true]').waitFor({state:'detached'});
     const planningNav=side.getByRole('button',{name:'规划视图',exact:true});
     if(await planningNav.getAttribute('aria-expanded')==='false')await planningNav.click();
     for(const name of ['月历','周历','看板','四象限','每日规划']){
      await side.getByRole('button',{name:name==='月历'?'日历':name,exact:true}).click();
      const region=p.getByRole('region',{name,exact:true});
      await region.waitFor();
      await headingGeometry(region.locator('.v3-planning-heading'));
      if(name==='月历'||name==='周历'){
       await verifyCalendarHeaders(region,name,isHosted?'2027-02-01':undefined);
       const surface=region.locator('.v3-calendar-surface');
       assert.equal(await surface.evaluate(el=>getComputedStyle(el,'::after').borderRadius),'16px');
       const calendar=await surface.evaluate(el=>{const s=getComputedStyle(el,'::after');return {frame:s.pointerEvents,tint:getComputedStyle(el).getPropertyValue('--calendar-event-tint').trim()}});
       assert.equal(calendar.frame,'none');assert.equal(calendar.tint,'15%');

      }else if(name==='看板'||name==='四象限'){
       const column=region.locator('.board-column').first();await column.waitFor();
       assert.equal(await column.evaluate(el=>getComputedStyle(el).borderRadius),'16px');
       const card=region.locator('.board-task-card').first();await card.waitFor();
       assert.equal(await card.evaluate(el=>getComputedStyle(el).borderRadius),'10px');
       assert.equal(await card.evaluate(el=>getComputedStyle(el).paddingTop),'8px');
       const check=card.locator('.v3-plan-row>.task-check');
       const circle=await check.evaluate(el=>{
        const s=getComputedStyle(el,'::before'),rect=el.getBoundingClientRect();
        return [s.borderRadius,s.borderTopWidth,rect.width-2*parseFloat(s.left),rect.width,rect.height];
       });
       assert.deepEqual(circle,['50%','2px',20,32,32]);
       assert.equal(await card.locator('.board-card-meta .task-list-dot').count(),1);
       assert.equal(await column.locator('h3>span:last-child').evaluate(el=>getComputedStyle(el).borderRadius),'999px');
       if(name==='四象限'){
        const colors=await region.locator('.board-column').evaluateAll(els=>els.map(el=>[
         getComputedStyle(el).backgroundColor,getComputedStyle(el.querySelector('.lane-dot')).backgroundColor
        ]));
        assert.equal(colors.length,4);
        assert.equal(new Set(colors.map(([surface])=>surface)).size,1);
        assert.equal(new Set(colors.map(([,dot])=>dot)).size,4);
       }
       const lane=await column.locator('h3>.lane-heading').evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,padding:s.paddingLeft,gap:s.gap,grid:getComputedStyle(el.closest('.board-grid')).gap}});
       assert.equal(lane.background,'rgba(0, 0, 0, 0)');assert.equal(lane.padding,'0px');assert.equal(lane.gap,'8px');assert.equal(lane.grid,'12px');

      }else{
       await region.locator('.v3-timeline-tools').waitFor();
       await region.locator('dl[aria-label="每日规划概览"]').waitFor();
       assert.deepEqual(await region.locator('.planner-grid>section').evaluateAll(els=>els.map(el=>getComputedStyle(el).borderRadius)),['16px','16px']);
       await region.getByRole('button',{name:'列表模式',exact:true}).click();
       await region.getByRole('button',{name:'时间块模式',exact:true}).click();
       assert.equal(await region.locator('.v3-timeline-tools').evaluate(el=>getComputedStyle(el).gap),'6px');

      }
     }
     const businessNav=side.getByRole('button',{name:'业务模块',exact:true});
     if(await businessNav.getAttribute('aria-expanded')==='false')await businessNav.click();
     for(const name of ['统计','专注','习惯']){
      const navigation=side.getByRole('button',{name,exact:true});
      await navigation.click();
      const region=p.getByRole('region',{name,exact:true});await region.waitFor();
      await headingGeometry(region.locator(':is(.v3-analysis-heading,.v3-life-heading)').first());
      if(name==='统计'){
       const card=region.locator('.stat-card').first();await card.waitFor();
       assert.equal(await card.evaluate(el=>getComputedStyle(el).borderRadius),'16px');
       const metric=region.locator('.stats-overview-metrics.metric-cards>div>strong').first();
       await metric.waitFor();assert.equal(await metric.evaluate(el=>getComputedStyle(el).fontWeight),'600');
       const numeric=await metric.evaluate(el=>{const s=getComputedStyle(el);return {digits:s.fontVariantNumeric,leading:parseFloat(s.lineHeight)/parseFloat(s.fontSize),label:getComputedStyle(el.previousElementSibling).lineHeight}});
       assert.equal(numeric.digits,'tabular-nums');assert.ok(Math.abs(numeric.leading-1.2)<.01,JSON.stringify(numeric));
       await region.getByRole('button',{name:'活动分析',exact:true}).click();
       const heat=region.locator('.activity-heatmap-layout').first();
       await heat.waitFor();
       const geometry=await heat.evaluate(el=>{const cell=el.querySelector('.heatmap button'),legend=el.parentElement.nextElementSibling.querySelector('.heatmap-key i'),r=cell.getBoundingClientRect(),l=legend.getBoundingClientRect();return {cell:r.width,legend:l.width,radius:getComputedStyle(cell).borderRadius,legendRadius:getComputedStyle(legend).borderRadius,levels:new Set([...el.querySelectorAll('[data-level]')].map(x=>x.dataset.level)).size}});
       assert.equal(geometry.cell,11);assert.equal(geometry.legend,11);assert.equal(geometry.radius,'3px');assert.equal(geometry.legendRadius,'3px');assert.ok(geometry.levels>=1);
       await region.getByRole('button',{name:'任务概览',exact:true}).click();


      }else if(name==='专注'){
       const timer=region.locator('.focus-card');await timer.waitFor();
       assert.equal(await timer.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
       await timer.locator('.timer-ring').waitFor();
       const ring=await timer.locator('.timer-ring').evaluate(el=>{const r=el.getBoundingClientRect(),inner=el.firstElementChild.getBoundingClientRect(),digits=getComputedStyle(el.querySelector('strong'));return {ratio:inner.width/r.width,square:Math.abs(r.width-r.height),digits:digits.fontVariantNumeric,leading:parseFloat(digits.lineHeight)/parseFloat(digits.fontSize)}});
       assert.ok(Math.abs(ring.ratio-.96)<.01&&ring.square<=1&&ring.digits==='tabular-nums'&&Math.abs(ring.leading-1.2)<.01,JSON.stringify(ring));

      }else{
       const habit=region.locator('.habit-row').first();await habit.waitFor();
       const title=habit.locator('.habit-info h3');await title.waitFor();
       assert.equal(await title.evaluate(el=>getComputedStyle(el).fontSize),'14px');
       const day=habit.locator('.habit-days button').first();await day.waitFor();
       assert.ok(await day.evaluate(el=>el.getBoundingClientRect().height)>=36);
       const days=await habit.locator('.habit-progress>.habit-days').evaluate(el=>[...el.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect(),icon=b.querySelector('svg,span'),ir=icon.getBoundingClientRect();return {h:r.height,w:r.width,glyph:ir.height,dx:Math.abs((r.left+r.right-ir.left-ir.right)/2)}}));
       assert.ok(days.length===7&&days.every(d=>d.h>=36&&Math.abs(d.h-days[0].h)<=1&&d.glyph===16&&d.dx<=1),JSON.stringify(days));

      }
     }
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.getByRole('navigation',{name:'设置分类'}).waitFor();
     await settings.getByRole('button',{name:'外观与布局',exact:true}).click();
     await profile.click();await p.getByRole('option',{name:'原版（兼容）'}).click();
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='legacy');
     assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--v3-canvas').trim()),'');
     await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});
     // The isolated demo and authenticated host share the same scoped
     // appearance port; verify an actual page reload, not just a DOM flag.
     await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();
     await settings.getByRole('button',{name:'外观与布局',exact:true}).click();
     await profile.click();await p.getByRole('option',{name:'TODO Studio（新版）'}).click();
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     await p.reload();await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     await p.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     // Exercise the actual Studio workspace at a phone viewport, not just the gallery.
     await p.setViewportSize({width:390,height:844});
     if(await settings.isVisible()){await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
     const taskNav=p.locator('.mobile-nav').getByRole('button',{name:'任务',exact:true});
     await taskNav.click();
     await p.locator('.heading[data-task-heading=true] h1').waitFor();
     await headingGeometry(p.locator('.heading[data-task-heading=true]'),12);
     const mobileRow=p.locator('.task-row').filter({hasText:'整理今天的任务'}).first();
     await mobileRow.waitFor();
     const mobileGeometry=await mobileRow.evaluate(el=>{const r=el.getBoundingClientRect(),meta=el.querySelector('.task-row-meta'),m=meta.getBoundingClientRect(),a=el.querySelector('.task-more').getBoundingClientRect(),check=el.querySelector('.task-check').getBoundingClientRect();return {row:r.width,overflow:meta.scrollWidth-meta.clientWidth,metaRight:m.right,actionLeft:a.left,actionW:a.width,actionH:a.height,checkW:check.width,checkH:check.height}});
     assert.ok(mobileGeometry.overflow<=1&&mobileGeometry.metaRight<=mobileGeometry.actionLeft+1&&mobileGeometry.actionW>=44&&mobileGeometry.actionH>=44&&mobileGeometry.checkW>=44&&mobileGeometry.checkH>=44,JSON.stringify(mobileGeometry));

     const touchTools=await p.locator('.heading .view-toolbar>button').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {w:r.width,h:r.height,left:r.left,right:r.right}}));
     assert.ok(touchTools.length>=2&&touchTools.every(g=>g.w>=44&&g.h>=44&&g.left>=0&&g.right<=391),JSON.stringify(touchTools));
     const mobileNav=p.locator('.mobile-nav');
     const habitNav=mobileNav.getByRole('button',{name:'习惯',exact:true});
     if(await habitNav.isVisible())await habitNav.click();
     else{await mobileNav.getByRole('button',{name:'更多',exact:true}).click();await p.getByRole('dialog',{name:'工作空间',exact:true}).getByRole('button',{name:'习惯',exact:true}).click()}
     const mobileHabit=p.getByRole('region',{name:'习惯',exact:true}).locator('.habit-progress>.habit-days').first();await mobileHabit.waitFor();
     const habitTouch=await mobileHabit.evaluate(el=>({doc:document.documentElement.scrollWidth,width:innerWidth,cells:[...el.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {w:r.width,h:r.height}})}));
     assert.ok(habitTouch.doc<=habitTouch.width+1&&habitTouch.cells.length===7&&habitTouch.cells.every(c=>c.w>=44&&c.h>=44),JSON.stringify(habitTouch));
     await p.setViewportSize({width:1440,height:1000});
     assert.deepEqual(errors,[]);
     const gallery=await context.newPage();gallery.on('pageerror',e=>errors.push(e.message));
     const galleryUrl=isHosted?hostOrigin+hostBase+'components.html':origin+'/components.html';
     await gallery.goto(galleryUrl);await gallery.getByRole('heading',{name:'组件展厅',exact:true}).waitFor();
     await gallery.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     const directory=gallery.getByRole('navigation',{name:'组件目录'});
     await directory.getByRole('link',{name:'表单反馈',exact:true}).click();
     await gallery.waitForFunction(()=>document.querySelector('.gallery-page-sidebar a[aria-current=location]')?.hash==='#forms');
     assert.equal(await directory.locator('[aria-current=location]').count(),1);
     await gallery.evaluate(()=>window.scrollTo(0,0));
     await gallery.waitForFunction(()=>document.querySelector('.gallery-page-sidebar a[aria-current=location]')?.hash==='#sizes');
     assert.equal(new URL(gallery.url()).hash,'#forms'); // scroll does not mutate history
     await directory.getByRole('link',{name:'反馈与空状态',exact:true}).click();
     await gallery.waitForFunction(()=>document.querySelector('.gallery-page-sidebar a[aria-current=location]')?.hash==='#feedback');
     await gallery.evaluate(()=>window.scrollTo(0,0));
     const primary=gallery.getByRole('button',{name:'主要操作',exact:true});
     const height=()=>primary.evaluate(el=>el.getBoundingClientRect().height);
     assert.equal(await height(),36);
     await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:'紧凑',exact:true}).click();
     assert.equal(await height(),32);
     await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:'舒展',exact:true}).click();
     assert.equal(await height(),40);
     await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:'跟随应用',exact:true}).click();
     await gallery.getByRole('group',{name:'展厅视觉规范'}).getByRole('button',{name:'原版',exact:true}).click();
     await gallery.waitForFunction(()=>document.documentElement.dataset.visualProfile==='legacy');
     assert.equal(await height(),36);
     await gallery.getByRole('group',{name:'展厅视觉规范'}).getByRole('button',{name:'TODO Studio',exact:true}).click();
     await gallery.waitForFunction(()=>document.documentElement.dataset.visualProfile==='studio');
     const originalStorage=await gallery.evaluate(()=>JSON.stringify({...localStorage}));
     await gallery.emulateMedia({reducedMotion:'no-preference'});
     const segment=gallery.locator('[aria-label="演示连续分段"]');
     await segment.scrollIntoViewIfNeeded();
     await segment.evaluate(el=>{window.segmentProbe={node:el.querySelector('.continuous-segment-indicator')};el.querySelectorAll('button')[1].click()});
     await gallery.waitForFunction(()=>{const el=document.querySelector('[aria-label="演示连续分段"]'),i=el.querySelector('.continuous-segment-indicator');return i===window.segmentProbe.node&&i.getAnimations().some(a=>a.playState==='running')});
     await segment.evaluate(el=>el.querySelectorAll('button')[2].click());
     await gallery.waitForFunction(()=>{const el=document.querySelector('[aria-label="演示连续分段"]'),i=el.querySelector('.continuous-segment-indicator'),b=el.querySelector('[aria-pressed=true]'),r=i.getBoundingClientRect(),t=b.getBoundingClientRect();return i===window.segmentProbe.node&&Math.abs(r.x-t.x)<1&&Math.abs(r.width-t.width)<1&&!i.getAnimations().some(a=>a.playState==='running')});
     // Change selection while hidden; recovery must snap instead of sliding
     // from an obsolete coordinate left by the previous visible selection.
     await segment.evaluate(el=>{el.hidden=true;el.style.display='none'});
     await gallery.waitForFunction(()=>!document.querySelector('[aria-label="演示连续分段"]').dataset.selectionReady);
     await segment.evaluate(el=>{el.querySelectorAll('button')[0].click();el.style.display='';el.hidden=false});
     await gallery.waitForFunction(()=>{const el=document.querySelector('[aria-label="演示连续分段"]'),i=el.querySelector('.continuous-segment-indicator'),b=el.querySelector('[aria-pressed=true]'),r=i.getBoundingClientRect(),t=b.getBoundingClientRect();return el.dataset.selectionReady==='true'&&Math.abs(r.x-t.x)<1&&Math.abs(r.width-t.width)<1&&!i.getAnimations().some(a=>a.playState==='running')});
     await gallery.emulateMedia({reducedMotion:'reduce'});
     assert.equal(await segment.locator('.continuous-segment-indicator').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
     await gallery.emulateMedia({reducedMotion:'no-preference'});

     await gallery.getByRole('switch',{name:'演示开关'}).click();
     assert.equal(await gallery.getByRole('switch',{name:'演示开关'}).getAttribute('aria-checked'),'true');
     await gallery.getByRole('button',{name:'深色',exact:true}).click();
     assert.equal(await gallery.locator('html').getAttribute('data-theme'),'dark');
     // Semantic contrast from the actual gallery root, including system dark.
     const themeContrast=()=>gallery.evaluate(()=>{
      const s=getComputedStyle(document.documentElement),lum=c=>{const h=c.trim().slice(1),rgb=(h.length===3?[...h].map(v=>v+v).join(''):h).match(/../g).slice(0,3).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb.reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0)};
      return [['--text','--bg',4.5],['--muted','--detail',4.5],['--accent-text','--active',4.5],['--accent-contrast','--accent',4.5],['--input-border','--bg',3],['--priority-low','--bg',3],['--priority-medium','--bg',3],['--priority-high','--bg',3]].map(([fg,bg,min])=>{const a=lum(s.getPropertyValue(fg)),b=lum(s.getPropertyValue(bg));return {fg,bg,min,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}});
     });
     const accentSelect=gallery.getByRole('combobox',{name:'展厅强调色',exact:true});
     for(const accent of ['朱橙','晴空','松石','鸢尾','蔷薇','石墨']){
      if(accent==='朱橙')await openStableSelect(gallery,accentSelect);
      else await accentSelect.click();
      await gallery.getByRole('option',{name:accent,exact:true}).click();
      const contrast=await themeContrast();assert.ok(contrast.every(c=>c.ratio>=c.min),JSON.stringify({accent,contrast}));
     }
     await gallery.getByRole('combobox',{name:'展厅强调色'}).click();await gallery.getByRole('option',{name:'晴空',exact:true}).click();
     await gallery.emulateMedia({colorScheme:'dark'});
     await gallery.getByRole('group',{name:'展厅主题'}).getByRole('button',{name:'系统',exact:true}).click();
     await gallery.waitForFunction(()=>document.documentElement.dataset.theme==='system');
     assert.ok((await themeContrast()).every(c=>c.ratio>=c.min));
     await gallery.getByRole('group',{name:'展厅主题'}).getByRole('button',{name:'深色',exact:true}).click();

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
     const selectPopup=gallery.locator('.smart-select-content[data-state=open]');
     const selectGeometry=await selectPopup.evaluate(el=>{const options=[...el.querySelectorAll('.smart-select-option')],a=options[0].getBoundingClientRect(),b=options[1].getBoundingClientRect();return {gap:b.top-a.bottom,selected:getComputedStyle(options[0]).backgroundColor,active:getComputedStyle(el).getPropertyValue('--active').trim(),width:el.getBoundingClientRect().width,trigger:parseFloat(getComputedStyle(el).getPropertyValue('--radix-select-trigger-width'))}});
     assert.ok(Math.abs(selectGeometry.gap-2)<=1&&selectGeometry.width+1>=Math.min(selectGeometry.trigger,1440-24)&&selectGeometry.selected!=='rgba(0, 0, 0, 0)',JSON.stringify(selectGeometry));
     await gallery.getByRole('option',{name:'高优先级'}).click();
     await structured.getByRole('button',{name:'保存示例'}).click();
     await structured.waitFor({state:'hidden'});
     await gallery.getByRole('button',{name:'组合操作菜单'}).click();
     await gallery.getByRole('menuitem',{name:'编辑任务'}).waitFor();
     const menuGeometry=await gallery.getByRole('menu').evaluate(el=>{const checked=el.querySelector('[data-checked=true]'),item=el.querySelector('.menu-action'),r=item.getBoundingClientRect(),i=item.querySelector('svg').getBoundingClientRect();return {checked:checked?.getAttribute('data-checked'),background:getComputedStyle(checked).backgroundColor,align:Math.abs((r.top+r.bottom-i.top-i.bottom)/2),radius:getComputedStyle(el).borderRadius}});
     assert.ok(menuGeometry.checked==='true'&&menuGeometry.background!=='rgba(0, 0, 0, 0)'&&menuGeometry.align<=1&&menuGeometry.radius==='16px',JSON.stringify(menuGeometry));

     await gallery.keyboard.press('Escape');
     await gallery.getByRole('menu').waitFor({state:'hidden'});
     await gallery.getByRole('button',{name:'重置演示',exact:true}).click();
     assert.equal(await gallery.getByRole('switch',{name:'演示开关'}).getAttribute('aria-checked'),'false');
     assert.equal(await gallery.evaluate(()=>JSON.stringify({...localStorage})),originalStorage);
     await gallery.setViewportSize({width:390,height:844});
     assert.ok(await height()>=44);
     assert.equal(await gallery.evaluate(()=>document.documentElement.scrollWidth),390);
     const switchTarget=await gallery.getByRole('switch',{name:'演示开关'}).evaluate(el=>{const r=el.getBoundingClientRect(),track=getComputedStyle(el,'::before'),thumb=el.querySelector('span').getBoundingClientRect();return {w:r.width,h:r.height,inset:parseFloat(track.left),thumb:thumb.width}});
     assert.ok(switchTarget.w>=44&&switchTarget.h>=44&&switchTarget.inset===4&&switchTarget.thumb===18,JSON.stringify(switchTarget));
     for(const width of [390,320]){
      await gallery.setViewportSize({width,height:720});
      await gallery.getByRole('button',{name:'打开组合弹窗'}).click();
      const narrow=gallery.getByRole('dialog',{name:'组合控件示例'});await narrow.waitFor();
      const bounds=await narrow.evaluate(el=>{const r=el.getBoundingClientRect(),body=el.querySelector('.dialog-body'),actions=el.querySelector('.dialog-actions');return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,doc:document.documentElement.scrollWidth,w:innerWidth,h:innerHeight,bodyOverflow:body.scrollWidth-body.clientWidth,buttons:[...actions.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height)}});
      assert.ok(bounds.left>=-1&&bounds.right<=width+1&&bounds.top>=-1&&bounds.bottom<=bounds.h+1&&bounds.doc<=width+1&&bounds.bodyOverflow<=1&&bounds.buttons.every(h=>h>=44),JSON.stringify(bounds));
      await narrow.getByRole('combobox',{name:'组合任务优先级'}).click();
      const pop=gallery.locator('.smart-select-content[data-state=open]');await pop.waitFor();
      const g=await pop.evaluate(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,h:innerHeight,options:[...el.querySelectorAll('.smart-select-option')].map(o=>o.getBoundingClientRect().height)}});
      assert.ok(g.left>=-1&&g.right<=width+1&&g.top>=-1&&g.bottom<=g.h+1&&g.options.every(h=>h>=44),JSON.stringify(g));
      await gallery.getByRole('option',{name:'高优先级'}).click();
      await narrow.getByRole('button',{name:'保存示例'}).click();await narrow.waitFor({state:'hidden'});
     }

     await gallery.close();assert.deepEqual(errors,[]);
     console.log('V3_DEMO_BUILD_OK',engine.name(),isHosted?'hosted':'local',JSON.stringify({initialRaw:raw,initialGzip:gzip,initialFiles:initial.length}));
     await context.close();
    }
   }finally{await browser.close()}
  }
 }finally{if(server)await new Promise(r=>server.close(r));for(const dir of [local,hosted])rmSync(dir,{recursive:true,force:true})}
});
