import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 default automatic detail save and continuous capture in real IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'detail-ui-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});page.setDefaultTimeout(10000);
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
   await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
   const detail=page.locator('.details'),title=detail.getByRole('textbox',{name:'任务标题',exact:true});
   await title.waitFor();
   const id=await page.evaluate(()=>document.querySelector('[data-detail-task-id]').dataset.detailTaskId);
   const row=()=>page.evaluate(id=>window.fixture.app.find(id),id);
   const saved=()=>detail.getByText('已保存到本机',{exact:true}).waitFor();
   await title.fill('Automatic title');await detail.getByRole('textbox',{name:'备注',exact:true}).fill('Automatic notes');await saved();
   assert.equal((await row()).title,'Automatic title');assert.equal((await row()).notes,'Automatic notes');assert.equal((await row()).revision,'2');
   await title.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'中文'})));
   await title.fill('中文输入中');await page.waitForTimeout(1100);assert.equal((await row()).title,'Automatic title');
   await title.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'中文'})));
   await saved();assert.equal((await row()).title,'中文输入中');
   await page.evaluate(()=>{const app=window.fixture.app;window.fixture.originalExecute=app.executeFromView;app.executeFromView=async()=>{throw Error('injected local write failure')}});
   await title.fill('Retry retained draft');await detail.getByText('保存失败，草稿已保留',{exact:true}).waitFor();assert.equal(await title.inputValue(),'Retry retained draft');assert.equal((await row()).title,'中文输入中');
   await page.evaluate(()=>{window.fixture.app.executeFromView=window.fixture.originalExecute});
   await page.waitForTimeout(1100);assert.equal((await row()).title,'中文输入中');
   await detail.getByRole('button',{name:'重试保存',exact:true}).click();await saved();assert.equal((await row()).title,'Retry retained draft');
   await detail.getByRole('button',{name:'自动保存：开',exact:true}).click();await title.fill('Manual draft');await page.waitForTimeout(1100);assert.equal((await row()).title,'Retry retained draft');
   await detail.getByRole('button',{name:'保存任务',exact:true}).click();await saved();assert.equal((await row()).title,'Manual draft');
   await detail.getByRole('button',{name:'自动保存：关',exact:true}).click();
   // Do not automatically rebase a dirty draft onto a changed view.
   await title.fill('Unsaved stale draft');
   await page.evaluate(async id=>{const app=window.fixture.app,r=await app.find(id),v=await app.catalogVersion();await app.executeFromView({type:'task.edit',id,baseRevision:r.revision,patch:{title:'Competing local view'}},v)},id);
   await detail.getByText('版本已变化',{exact:true}).waitFor();await page.waitForTimeout(1100);assert.equal((await row()).title,'Competing local view');assert.equal(await title.inputValue(),'Unsaved stale draft');
   page.once('dialog',d=>d.accept());await detail.getByRole('button',{name:'载入新版本',exact:true}).click();await saved();
   await title.fill('Save on close');await page.getByRole('button',{name:'切换详情面板',exact:true}).click();await detail.waitFor({state:'detached'});assert.equal((await row()).title,'Save on close');
   const capture=page.getByRole('textbox',{name:'新任务名称',exact:true});
   await capture.fill('Continuous capture one');await capture.press('Enter');await page.locator('.task-body').filter({hasText:'Continuous capture one'}).waitFor();await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='新任务名称');assert.equal(await detail.count(),0);
   await capture.fill('Continuous capture two');await capture.press('Enter');await page.locator('.task-body').filter({hasText:'Continuous capture two'}).waitFor();assert.equal(await detail.count(),0);
   await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
   await capture.fill('Today capture');await capture.press('Enter');await page.locator('.task-body').filter({hasText:'Today capture'}).waitFor();
   assert.equal(await page.evaluate(async()=>{const app=window.fixture.app,l=(await app.listCatalog('list')).find(r=>r.name==='收集箱'),r=(await app.listActiveTasks(l.id)).find(r=>r.title==='Today capture');const n=new Date();return r.start?.kind==='date'&&r.start.date===[n.getFullYear(),String(n.getMonth()+1).padStart(2,'0'),String(n.getDate()).padStart(2,'0')].join('-')}),true);
   assert.deepEqual(errors,[]);await page.close();console.log('V3_DETAIL_AUTOSAVE_IME_RETRY_STALE_CAPTURE_OK '+engine.name());
   const phone=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});phone.setDefaultTimeout(10000);
   await phone.goto('http://127.0.0.1:'+server.address().port+'/');await phone.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await phone.evaluate(()=>window.fixtureError),undefined);
   await phone.locator('.task-body').filter({hasText:'整理今天的任务'}).click();const mobileDetail=phone.locator('.details');
   await mobileDetail.getByRole('textbox',{name:'任务标题',exact:true}).fill('Mobile autosave');
   await mobileDetail.getByText('已保存到本机',{exact:true}).waitFor();
   await mobileDetail.getByRole('button',{name:'关闭详情',exact:true}).click();await mobileDetail.waitFor({state:'detached'});
   await phone.locator('.task-body').filter({hasText:'Mobile autosave'}).waitFor();
   assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await phone.close();console.log('V3_DETAIL_AUTOSAVE_MOBILE_OK '+engine.name());
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
