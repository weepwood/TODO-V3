import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R2 Today action suggestions, dependency states and safe schedule compensation in IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'r2-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Tokyo'});page.setDefaultTimeout(10000);
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?r2');
   await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
   await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
   await page.locator('.task-content > .heading h1').filter({hasText:'今天'}).waitFor();
   const panel=page.locator('details').filter({has:page.locator('summary').filter({hasText:'下一步行动'})});
   await panel.locator('summary').click();
   await panel.getByRole('heading',{name:'当前行动与接下来',exact:false}).waitFor();
   await panel.getByRole('button',{name:'15 分钟',exact:true}).click();
   assert.equal(await panel.getByRole('heading',{name:'当前行动与接下来 · 0',exact:true}).count(),1);
   await panel.getByRole('button',{name:'60 分钟',exact:true}).click();
   const blocked=panel.locator('section').filter({has:page.getByRole('heading',{name:'等待前置任务',exact:false})});
   await blocked.getByText('验证日历时间范围查询',{exact:true}).waitFor();
   assert.equal(await blocked.getByRole('button',{name:'安排今天',exact:true}).count(),0);
   const row=panel.locator('.review-task-row').filter({hasText:'整理今天的任务'});
   await row.getByRole('button',{name:'延期一天',exact:true}).waitFor();
   const original=await page.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000100'));
   await row.getByRole('button',{name:'延期一天',exact:true}).click();
   await page.waitForFunction(async start=>{const r=await window.fixture.app.find('40000000-0000-4000-8000-000000000100');return r.revision==='2'&&r.start.date!==start.date},original.start);
   await panel.getByRole('button',{name:'撤销改期',exact:true}).click();
   await page.waitForFunction(async start=>{const r=await window.fixture.app.find('40000000-0000-4000-8000-000000000100');return r.revision==='3'&&r.start.date===start.date},original.start);
   assert.deepEqual((await page.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000100'))).deadline,original.deadline);
   await row.getByRole('button',{name:'延期一天',exact:true}).waitFor();
   await row.locator('.review-task-link').click();
   const org=page.locator('[data-detail-section=organization]');
   await page.locator('.details').getByRole('button',{name:/^任务设置：/}).click();
   await org.getByRole('button',{name:'执行状态',exact:true}).click();
   const hold=page.getByRole('dialog',{name:'执行状态设置',exact:true});
   await hold.getByRole('combobox',{name:'执行方式'}).selectOption('waiting');
   assert.equal(await hold.getByRole('button',{name:'保存执行状态'}).isDisabled(),true);
   await hold.getByRole('textbox',{name:'执行搁置原因'}).fill('等待回复');
   await hold.getByRole('button',{name:'保存执行状态'}).click();
   await page.waitForFunction(async()=>{const r=await window.fixture.app.find('40000000-0000-4000-8000-000000000100');return r.executionHold?.kind==='waiting'});
   const follow=panel.locator('section').filter({has:page.getByRole('heading',{name:'待跟进',exact:false})});
   await follow.getByText('整理今天的任务',{exact:true}).waitFor();
   await follow.getByRole('button',{name:'恢复执行',exact:true}).click();
   await page.waitForFunction(async()=>{const r=await window.fixture.app.find('40000000-0000-4000-8000-000000000100');return r.revision==='5'&&!r.executionHold});
   await panel.locator('summary').click();assert.equal(await panel.getAttribute('open'),null);
   assert.deepEqual(errors,[]);
   console.log('V3_R2_NEXT_ACTION_OK '+engine.name());
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
