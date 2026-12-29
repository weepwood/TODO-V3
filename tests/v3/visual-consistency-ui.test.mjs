import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 actual theme switching, common page rhythm, density and contrast',async()=>{
 const output=await mkdtemp(join(tmpdir(),'todo-v3-consistency-'));
 console.log('V3_CONSISTENCY_DIR',output);
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'preferences-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
 try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/?settings');await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
 const settings=p.getByRole('dialog',{name:'设置与数据管理',exact:true});await settings.waitFor();
 const themeButton=p.getByRole('button',{name:'设置',exact:true});
 const rail=p.locator('.rail'),mobile=viewport.width<860;
 const openSettings=async()=>{if(!(await settings.isVisible()))await themeButton.click();await settings.waitFor()};
 const closeSettings=async()=>{await settings.getByRole('button',{name:'关闭',exact:true}).click();await settings.waitFor({state:'hidden'})};
 const measure=async(selector)=>p.evaluate(selector=>{const el=document.querySelector(selector),s=getComputedStyle(el),rect=el.getBoundingClientRect(),root=document.querySelector('.task-content');return{font:parseFloat(s.fontSize),editorial:!!el.closest('[data-editorial-heading="true"]'),height:rect.height,radius:parseFloat(s.borderTopLeftRadius),control:parseFloat(s.getPropertyValue('--control-height')),expectedRadius:parseFloat(s.getPropertyValue('--radius-control')),surface:parseFloat(s.getPropertyValue('--radius-surface')),doc:document.documentElement.scrollWidth,width:innerWidth,scroll:root.clientWidth?root.scrollWidth:0,client:root.clientWidth}},selector);
 const assertGeometry=g=>assert.ok(g.doc<=g.width+1&&g.scroll<=g.client+1,JSON.stringify(g));
 for(const [material,label] of [['classic','经典'],['native','暖色原生'],['glisse','液态玻璃']]){
 for(const [theme,themeLabel] of [['light','浅色'],['dark','深色']]){
 await openSettings();await settings.getByRole('button',{name:new RegExp('^'+label)}).click();await settings.getByRole('button',{name:themeLabel,exact:true}).click();
 await p.waitForFunction(({material,theme})=>document.documentElement.dataset.material===material&&document.documentElement.dataset.theme===theme,{material,theme});
 await closeSettings();
 await rail.getByRole('button',{name:'任务',exact:true}).click();await p.locator('.heading h1').waitFor();const task=await measure('.heading h1');assert.equal(task.font,task.editorial||mobile?22:25);assertGeometry(task);
 await rail.getByRole('button',{name:'习惯',exact:true}).click();await p.locator('.habit-row').first().waitFor();
 const h=await measure('.v3-life-heading h2'),date=await measure('.v3-habit-toolbar .date-control');assert.equal(h.font,mobile?22:25);assertGeometry(h);assert.ok(date.height>=(mobile?44:date.control)-.5,JSON.stringify(date));assert.equal(date.radius,date.expectedRadius);
 const filter=p.getByRole('combobox',{name:'习惯状态筛选',exact:true});await filter.click();
 const popup=p.locator('.smart-select-content[data-state=open]');await popup.waitFor();
 const nested=await popup.evaluate(el=>{const s=getComputedStyle(el),item=el.querySelector('.smart-select-option'),i=getComputedStyle(item);return {outer:parseFloat(s.borderTopLeftRadius),inset:parseFloat(s.paddingTop)+parseFloat(s.borderTopWidth),inner:parseFloat(i.borderTopLeftRadius)}});
 assert.ok(Math.abs(nested.inner-Math.max(0,nested.outer-nested.inset))<=.5,JSON.stringify(nested));
 await p.getByRole('option',{name:'进行中',exact:true}).click();await popup.waitFor({state:'hidden'});
 const contrast=await p.locator('.v3-life-heading .primary').evaluate(el=>{const s=getComputedStyle(el),rgb=c=>c.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number),lum=c=>rgb(c).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0),a=lum(s.color),b=lum(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)});
 assert.ok(contrast>=4.5,material+' '+theme+' primary contrast '+contrast);
 if(material==='glisse'&&!mobile)await p.locator('.todo-glisse-nav-lens').waitFor();
 await p.getByRole('button',{name:'新建习惯',exact:true}).click();const habitDialog=p.getByRole('dialog',{name:'新建习惯',exact:true});await habitDialog.waitFor();
 const dg=await habitDialog.evaluate(el=>{const s=getComputedStyle(el),body=el.querySelector('.dialog-body'),actions=el.querySelector('.dialog-actions'),head=el.querySelector('.dialog-head'),r=el.getBoundingClientRect(),b=body.getBoundingClientRect(),f=actions.getBoundingClientRect(),h=head.getBoundingClientRect(),input=body.querySelector('input'),select=body.querySelector('.smart-select-trigger');return {radius:parseFloat(s.borderTopLeftRadius),width:r.width,right:r.right,left:r.left,top:r.top,bottom:r.bottom,vw:innerWidth,vh:innerHeight,overflow:el.scrollHeight-el.clientHeight,bodyOverflow:body.scrollWidth-body.clientWidth,headGap:b.top-h.bottom,footerGap:f.top-b.bottom,footerHeight:f.height,input:input.getBoundingClientRect().height,select:select.getBoundingClientRect().height,inputWidth:input.getBoundingClientRect().width,selectWidth:select.getBoundingClientRect().width,form:actions.querySelector('[type=submit]').form===el.querySelector('form')}});
 assert.ok(dg.radius>0&&dg.left>=-1&&dg.right<=dg.vw+1&&dg.top>=-1&&dg.bottom<=dg.vh+1&&dg.overflow<=1&&dg.bodyOverflow<=1&&dg.form&&dg.headGap>=11&&dg.footerGap>=11,JSON.stringify(dg));assert.ok(Math.abs(dg.input-dg.select)<=1&&dg.inputWidth>0&&dg.selectWidth>0&&dg.bodyOverflow<=1,JSON.stringify(dg));if(mobile)assert.ok(dg.input>=44&&dg.footerHeight>=44);
 await habitDialog.getByRole('button',{name:'关闭',exact:true}).click();await habitDialog.waitFor({state:'hidden'});

 await p.screenshot({path:join(output,engine.name(),`habits-${viewport.width}-${material}-${theme}.png`)});
 console.log('V3_THEME_OK',engine.name(),viewport.width,material,theme,contrast.toFixed(2));
 }
 }
 // Verify both extremes of the actual density/font settings.
 await openSettings();await settings.getByRole('button',{name:/^经典/}).click();
 for(const [profile,profileLabel,compactHeight,relaxedHeight] of [['studio','TODO Studio（新版）',28,36],['legacy','原版（兼容）',32,40]]){
 await openSettings();
 await settings.getByRole('combobox',{name:'经典视觉规范'}).click();
 await p.getByRole('option',{name:profileLabel,exact:true}).click();
 await p.waitForFunction(profile=>document.documentElement.dataset.visualProfile===profile,profile);
 for(const [density,densityLabel,font,fontLabel] of [['compact','紧凑','small','较小'],['relaxed','舒展','large','较大']]){
 await openSettings();
 await settings.getByRole('combobox',{name:'控件密度',exact:true}).click();await p.getByRole('option',{name:densityLabel,exact:true}).click();
 await settings.getByRole('combobox',{name:'文字大小',exact:true}).click();await p.getByRole('option',{name:fontLabel,exact:true}).click();
 await p.waitForFunction(({density,font})=>document.documentElement.dataset.density===density&&document.documentElement.dataset.font===font,{density,font});
 await closeSettings();const h=await measure('.v3-life-heading h2'),date=await measure('.v3-habit-toolbar .date-control');assert.equal(h.font,font==='small'?(mobile?20:23):(mobile?24:27));assert.ok(date.height>=(mobile?44:density==='compact'?compactHeight:relaxedHeight)-.5);assertGeometry(h);
 const densityFilter=p.getByRole('combobox',{name:'习惯状态筛选',exact:true});await densityFilter.click();
 const densityPopup=p.locator('.smart-select-content[data-state=open]');await densityPopup.waitFor();
 const optionHeight=await densityPopup.locator('.smart-select-option').first().evaluate(el=>{const s=getComputedStyle(el);return {min:parseFloat(s.minHeight),expected:parseFloat(s.getPropertyValue(innerWidth<860?'--control-touch-height':'--control-height'))}});
 assert.equal(optionHeight.min,optionHeight.expected,JSON.stringify(optionHeight));await p.getByRole('option',{name:'进行中',exact:true}).click();await densityPopup.waitFor({state:'hidden'});
 await rail.getByRole('button',{name:'任务',exact:true}).click();await p.locator('.heading h1').waitFor();
 const configuredTask=await measure('.heading h1');
 assert.equal(configuredTask.font,font==='small'?(configuredTask.editorial||mobile?20:23):(configuredTask.editorial||mobile?24:27));
 assertGeometry(configuredTask);
 await rail.getByRole('button',{name:'习惯',exact:true}).click();await p.locator('.habit-row').first().waitFor();
 console.log('V3_DENSITY_OK',engine.name(),viewport.width,profile,density,font);
 }
 }
 // Check dialog fields and actual planning geometry under the large type setting.
 await p.getByRole('button',{name:'新建习惯',exact:true}).click();const dialog=p.getByRole('dialog',{name:'新建习惯',exact:true});await dialog.waitFor();
 const input=await dialog.getByLabel('业务名称',{exact:true}).boundingBox();assert.ok(input.height>=(mobile?44:40)-.5);
 await dialog.getByRole('button',{name:'关闭',exact:true}).click();await dialog.waitFor({state:'hidden'});
 await rail.getByRole('button',{name:'日历',exact:true}).click();await p.locator('.v3-planning-heading h1').waitFor();const plan=await measure('.v3-planning-heading h1');assert.equal(plan.font,mobile?24:27);assertGeometry(plan);
 await p.evaluate(()=>window.fixture.close());
 }finally{await p.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
