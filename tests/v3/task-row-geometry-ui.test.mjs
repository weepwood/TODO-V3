import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {localWorkspace} from './fixtures/local-workspace.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 task title geometry and independent completion targets',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'navigation-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const results=[];
 try{
for(const engine of [chromium,webkit]){
 const b=await engine.launch();
 try{
 await verifyKeyboardCompletion(b,'http://127.0.0.1:'+server.address().port+'/');
 await verifyWideTouch(b,'http://127.0.0.1:'+server.address().port+'/?ui=desktop');
 for(const width of [390,1440]){
 const p=await b.newPage({viewport:{width,height:width===390?844:1000},timezoneId:'Asia/Tokyo',hasTouch:width===390,isMobile:width===390,deviceScaleFactor:1});
 p.setDefaultTimeout(10000);await p.goto('http://127.0.0.1:'+server.address().port+'/');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);await p.locator('.task-body').first().waitFor();
 const side=p.locator('.sidebar'),settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});
 const nav=async(name)=>{if(width===390&&!(await side.isVisible()))await p.getByRole('button',{name:'打开导航',exact:true}).click();await side.getByRole('button',{name,exact:true}).click();await p.getByRole('heading',{name,exact:true}).waitFor();await p.waitForTimeout(450)};
 for(const theme of ['light','dark']){
 if(theme==='dark'){await p.getByRole('button',{name:'设置',exact:true}).click();await settings.waitFor();await settings.getByRole('button',{name:'深色',exact:true}).click();await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'});}
 for(const [view,label] of [['today','今天'],['list','工作项目']]){
 await nav(label);
 const phoneMeta=p.locator('.task-row-meta[data-row-layout="phone"]');
 if(width===390){
  await phoneMeta.first().waitFor({state:'attached'});
  assert.ok(await phoneMeta.locator('.task-date > svg[aria-hidden="true"]').count()>0);
  const select=p.getByRole('button',{name:/^选择 /}).and(p.locator('.multi-toggle')).first();
  assert.equal(await select.count(),0,'normal touch rows keep only the completion control');
 }else assert.equal(await phoneMeta.count(),0);
 const data=await p.locator('.task-row[data-row-id]').evaluateAll(els=>els.map(el=>{
 const r=e=>e.getBoundingClientRect(),body=el.querySelector('.task-body'),check=el.querySelector('.task-check'),meta=el.querySelector('.task-row-meta'),more=el.querySelector('.task-more'),title=body?.querySelector('.task-title-text');
 if(!body)return null;
 const a=r(body),c=r(check),m=r(meta),t=r(title),o=r(more);
 const s=getComputedStyle(check,'::before'),hit=(x,y)=>{const n=document.elementFromPoint(x,y);return n===check||check.contains(n)};
 return {title:title.textContent,body:a.width,titleWidth:t.width,bodyHeight:a.height,titleHeight:t.height,bodyScroll:body.scrollWidth,bodyClient:body.clientWidth,metaBelow:m.height===0||m.top>=a.bottom-1,check:[c.width,c.height],indicator:[parseFloat(s.width),parseFloat(s.height),s.inset,s.borderRadius],subline:m.height===0||Math.abs(m.left-a.left)<1,hit:[[-1,-1],[-1,1],[1,-1],[1,1],[0,0]].map(([x,y])=>hit(c.x+c.width/2+x*(c.width/2-2),c.y+c.height/2+y*(c.height/2-2))),visible:c.bottom<=el.closest('.task-content').getBoundingClientRect().bottom&&c.top>=el.closest('.task-content').getBoundingClientRect().top,bodyDisjoint:a.left>=c.right-.1&&a.right<=o.left+.1,bodyHit:(()=>{const n=document.elementFromPoint(a.x+a.width/2,a.y+a.height/2);return n===body||body.contains(n)})(),rowHeight:r(el).height,docWidth:document.documentElement.scrollWidth};
 })).then(x=>x.filter(Boolean));
 console.log('V3_ROW_GEOMETRY_OK',engine.name(),width,theme,view);
 assert.ok(data.length>=4);
 for(const d of data){
  assert.ok(d.body>=(width===390?200:350),JSON.stringify(d));
  assert.ok(d.bodyScroll<=d.bodyClient+1,JSON.stringify(d));assert.equal(d.docWidth,width);
  assert.deepEqual(d.check,width===390?[44,44]:[32,32]);assert.ok(d.bodyDisjoint);
  assert.ok(d.metaBelow&&d.subline,JSON.stringify(d));
  assert.deepEqual(d.indicator,width===390?[22,22,'11px','50%']:[20,20,'6px','50%']);
  if(d.visible)assert.ok(d.hit.every(Boolean),JSON.stringify(d));
 }
 results.push({engine:engine.name(),width,theme,view,data});
 }
 }
 if(width===390){
 await nav('个人学习');
 const simple=p.locator('.task-row[data-row-id]').filter({has:p.locator('.task-title-text',{hasText:'整理阅读资料'})});
 const rich=p.locator('.task-row[data-row-id]').filter({has:p.locator('.task-title-text',{hasText:'练习 TypeScript 类型设计'})});
 const measure=async row=>row.evaluate(el=>{const r=e=>e.getBoundingClientRect(),b=el.querySelector('.task-body'),m=el.querySelector('.task-row-meta'),t=el.querySelector('.task-title-text');return {height:r(el).height,body:r(b).width,title:r(t).width,meta:getComputedStyle(m).display,controls:[...el.querySelectorAll(':scope > button:not(.task-body)')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({w:r(e).width,h:r(e).height})),overflow:b.scrollWidth>b.clientWidth+1}});
 const a=await measure(simple),b=await measure(rich);
 assert.ok(a.height<=64&&a.body>=140&&a.meta==='none'&&!a.overflow,JSON.stringify(a));
 assert.ok(b.height>a.height&&b.body>=200&&b.meta!=='none'&&!b.overflow,JSON.stringify(b));
 assert.ok(a.controls.every(c=>c.w>=44&&c.h>=44),JSON.stringify(a));
 console.log('V3_COMPACT_ROW_OK',engine.name(),JSON.stringify({simple:a,rich:b}));
 }
 await nav('今天');
 const body=p.locator('.task-body').filter({hasText:'整理今天的任务'});const check=p.getByRole('button',{name:'完成 整理今天的任务',exact:true});const r=await check.boundingBox();
 const click=(x,y)=>width===390?p.touchscreen.tap(x,y):p.mouse.click(x,y);
 await click(r.x+r.width-2,r.y+r.height-2);await check.waitFor({state:'detached'});assert.equal(await p.locator('.details').isVisible(),false);
 const done=p.getByRole('button',{name:'取消完成 整理今天的任务',exact:true});if(await done.isVisible()){const rr=await done.boundingBox();await click(rr.x+2,rr.y+2);await check.waitFor();}
 else {await nav('收集箱');const rr=await done.boundingBox();await click(rr.x+2,rr.y+2);await check.waitFor();}
 const br=await body.boundingBox();await click(br.x+br.width-4,br.y+br.height/2);await p.locator('.details').waitFor();assert.equal(await check.count(),1);
 console.log('COORDINATE_PASS',engine.name(),width);
 await p.close();
 }}finally{await b.close()}
}
assert.equal(results.length,16);

 }finally{await new Promise(resolve=>server.close(resolve))}
});

async function verifyWideTouch(browser,url){
 const page=await browser.newPage({viewport:{width:1024,height:900},hasTouch:true,reducedMotion:'reduce'});
 try{
  await page.goto(url);
  const row=page.locator('.task-row').filter({hasText:'整理今天的任务'});
  await row.locator('.drag-handle').waitFor();
  const targets=await row.evaluate(row=>['.drag-handle','.task-check','.task-body','.task-date-direct','.task-more'].map(selector=>{
   const el=row.querySelector(selector),r=el.getBoundingClientRect();
   return {selector,w:r.width,h:r.height,opacity:getComputedStyle(el).opacity,
    hit:el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
  }));
  assert.ok(targets.every(t=>t.w>=44&&t.h>=44&&t.hit&&t.opacity==='1'),JSON.stringify(targets));
 }finally{await page.close()}
}

async function verifyKeyboardCompletion(browser,url) {
 const page=await browser.newPage({viewport:{width:1280,height:850},reducedMotion:'reduce'});
 try {
  page.setDefaultTimeout(6000);
  await page.goto(url);
  await page.locator('.task-body').first().waitFor();
  await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
  await page.getByRole('heading',{name:'今天',exact:true}).waitFor();
  const checks=page.locator('.task-row:not(.historical) .task-check:enabled');
  await checks.nth(3).waitFor();
  const complete=async(index,key)=>{
   const ids=await checks.evaluateAll(nodes=>nodes.map(n=>n.closest('[data-row-id]').dataset.rowId));
   const id=ids[index],expected=ids[index+1]??ids[index-1]??null;
   const check=checks.nth(index);
   await check.focus();
   await page.keyboard.press(key);
   await page.locator('[data-row-id="'+id+'"]:not(.historical) .task-check').waitFor({state:'detached'});
   await page.waitForFunction(()=>!document.querySelector('.task-row:not(.historical) .task-check:disabled'));
   const target=expected?page.locator('.task-body[data-task-id="'+expected+'"]'):page.getByRole('textbox',{name:'新任务名称'});
   await target.waitFor();
   await page.waitForFunction(el=>el===document.activeElement,await target.elementHandle(),{timeout:2000});
   assert.equal(await page.locator('.details').isVisible(),false);
  };
  // A later user focus change during the async save takes precedence.
  const other=page.locator('.task-row:not(.historical) .task-body').last();
  await other.evaluate(el=>document.addEventListener('click',()=>el.focus(),{once:true}));
  const first=checks.first(),firstId=await first.evaluate(el=>el.closest('[data-row-id]').dataset.rowId);
  await first.focus();await page.keyboard.press('Space');
  await page.locator('[data-row-id="'+firstId+'"]:not(.historical) .task-check').waitFor({state:'detached'});
  await checks.nth(2).waitFor();
  assert.equal(await other.evaluate(el=>el===document.activeElement),true);
  await complete(1,'Space');
  await complete(await checks.count()-1,'Enter');
  while(await checks.count())await complete(0,'Space');
  console.log('V3_KEYBOARD_COMPLETION_OK',browser.browserType().name());
 }finally{await page.close()}
}

test('task bodies and completion buttons retain their own hit targets throughout a swap',()=>localWorkspace(async(page,engine)=>{
 const names=['整理今天的任务','制定本周计划'];
 const rows=page.locator('.task-row[data-row-id]').filter({hasText:/整理今天的任务|制定本周计划/});
 const check=rows.filter({hasText:names[0]}).locator('.task-check');
 await check.waitFor();
 await page.evaluate(()=>{
  // Freeze only row translations so even a slow browser samples the crossing.
  const animate=Element.prototype.animate;
  window.fixture.rowEntries=[];
  Element.prototype.animate=function(frames,options){
   const animation=animate.call(this,frames,options);
   if(this.matches('.task-row[data-row-id]')&&frames?.[0]?.translate){
    if(frames[0].opacity<1)window.fixture.rowEntries.push(this.querySelector('.task-title-text')?.textContent);
    animation.pause();animation.currentTime=0;
   }
   return animation;
  };
 });
 const sample=()=>rows.evaluateAll(rows=>{
  const moves=rows.flatMap(row=>row.getAnimations().filter(a=>a.effect.getKeyframes()[0]?.translate));
  const misses=[];
  for(const ms of [0,20,40,60,80,100,120,140,160,180,200,220,240,260,300,340]){
   for(const a of moves)a.currentTime=Math.min(ms,a.effect.getTiming().duration);
   for(const row of rows){
    for(const selector of ['.task-body','.task-check']){
     const target=row.querySelector(selector),r=target.getBoundingClientRect();
     for(const x of selector==='.task-body'?[r.left+r.width/2,r.right-4]:[r.left+r.width/2]){
      const hit=document.elementFromPoint(x,r.top+r.height/2);
      if(!target.contains(hit))misses.push({ms,selector,expected:row.dataset.rowId,actual:hit?.closest('.task-row')?.dataset.rowId});
     }
    }
   }
  }
  for(const a of moves)a.finish();
  return {order:rows.map(r=>r.querySelector('.task-title-text').textContent),misses};
 });
 const initial=await sample();
 assert.deepEqual(initial,{order:names,misses:[]});
 for(const completed of [true,false]){
  await check.evaluate(button=>button.click());
  await check.and(page.locator('[aria-pressed="'+completed+'"]:not(:disabled)')).waitFor();
  const {order,misses}=await sample();
  assert.deepEqual(order,completed?[...names].reverse():names);
  assert.deepEqual(misses,[],engine+' '+(completed?'complete':'reopen'));
 }
 // Ordinary inserts still enter, and switching to reduced motion cancels them.
 const capture=page.getByRole('textbox',{name:'新任务名称',exact:true});
 await capture.fill('验证新增');
 await capture.press('Enter');
 const added=page.locator('.task-row[data-row-id]').filter({hasText:'验证新增'});
 await added.waitFor();
 assert.ok(await page.evaluate(()=>window.fixture.rowEntries.includes('验证新增')));
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>[...document.querySelectorAll('.task-row[data-row-id]')]
  .every(row=>!row.getAnimations().some(a=>a.effect.getKeyframes()[0]?.translate)));
},{viewport:{width:390,height:844},reducedMotion:'no-preference'}));

test('Today shares its counts with the sidebar and keeps row metadata and completion feedback distinct',()=>localWorkspace(async page=>{
 const side=page.locator('.sidebar');
 await side.getByRole('button',{name:'今天',exact:true}).click();
 const summary=page.locator('dl[aria-label="今天概览"]');
 await summary.waitFor();
 assert.deepEqual(await summary.locator('dd').allTextContents(),['6','230 分钟','1']);
 assert.equal(await summary.locator('progress,svg,[role=progressbar]').count(),0);
 const row=page.locator('.task-row').filter({hasText:'检查 V3 索引性能'});
 const meta=row.locator('.task-row-meta[data-row-layout=desktop]');
 await meta.getByText('1/3 检查项',{exact:true}).waitFor();
 assert.equal(await meta.locator('.task-list-name').innerText(),'工作项目');
 assert.equal(await meta.locator('.task-date').innerText(),'今天');
 assert.equal(await meta.locator('.task-list-dot').isVisible(),true);
 assert.equal(await row.locator('.task-body').getByText(/检查项|子任务/).count(),0);
 await row.locator('.task-row-badges').getByText(/^截止 /).waitFor();
 await page.getByRole('button',{name:'分组、排序与顺序',exact:true}).click();
 await page.getByRole('menuitem',{name:'显示字段',exact:true}).click();
 const duration=page.getByRole('menuitemcheckbox',{name:'预计时长',exact:true});
 assert.equal(await duration.getAttribute('aria-checked'),'false');
 await duration.click();
 await page.keyboard.press('Escape');
 await row.locator('.task-row-badges').getByText('60 分钟',{exact:true}).waitFor();
 const late=page.locator('.task-row').filter({hasText:'制定本周计划'});
 await late.locator('.task-row-badges').getByText('逾期',{exact:true}).waitFor();
 await page.getByRole('button',{name:'隐藏清单栏',exact:true}).click();
 await page.getByRole('button',{name:'显示清单栏',exact:true}).waitFor();
 await late.locator('.task-check').click();
 await summary.getByText('5',{exact:true}).waitFor();
 assert.deepEqual(await summary.locator('dd').allTextContents(),['5','210 分钟','0']);
 await page.getByRole('button',{name:'显示清单栏',exact:true}).click();
 await side.getByRole('button',{name:'工作项目',exact:true}).click();
 await page.getByRole('heading',{name:'工作项目',exact:true}).waitFor();
 assert.equal(await summary.count(),0);
 const completed=page.locator('.task-row.historical').filter({hasText:'完成数据层回归测试'});
 await completed.locator('.task-check[aria-pressed=true]').waitFor();
 const palette=el=>{
  const probe=document.createElement('span');el.append(probe);
  const color=token=>{probe.style.color='var(--'+token+')';return getComputedStyle(probe).color};
  const s=getComputedStyle(el,'::before');
  const result={border:s.borderTopColor,fill:s.backgroundColor,ink:getComputedStyle(el).color,
   ring:color(el.getAttribute('aria-pressed')==='true'?'accent':'priority-high'),
   contrast:color('accent-contrast'),motion:s.transitionDuration};
  probe.remove();return result;
 };
 const pending=await row.locator('.task-check').evaluate(palette);
 assert.equal(pending.border,pending.ring);
 assert.ok(pending.motion.split(',').every(ms=>parseFloat(ms)===0));
 const checked=await completed.locator('.task-check').evaluate(palette);
 assert.equal(checked.border,checked.ring);assert.equal(checked.fill,checked.ring);assert.equal(checked.ink,checked.contrast);
}));
