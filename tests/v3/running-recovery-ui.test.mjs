import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R3 running queue interruption and editing remaining confirmed plan',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'r3-recovery-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
   try{
    await p.goto('http://127.0.0.1:'+server.address().port+'/?r3-recovery=ended');
    await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});
    if(await section.getAttribute('aria-expanded')==='false')await section.click();
    await side.getByRole('button',{name:'专注',exact:true}).click();
    const history=p.locator('.queue-history');await history.locator('summary').first().click();
    await history.locator('.focus-history-day > summary').first().click();
    await history.getByRole('button',{name:'重新规划未完成专注',exact:true}).click();
    const dialog=p.getByRole('dialog',{name:'重新规划未完成专注',exact:true});
    const first=dialog.getByRole('checkbox',{name:'纳入 准备项目发布清单',exact:true}),second=dialog.getByRole('checkbox',{name:'纳入 散步与运动',exact:true});
    await first.waitFor();await second.waitFor();
    await dialog.getByRole('button',{name:'上移 散步与运动',exact:true}).click();
    assert.match(await dialog.locator('.record-row').first().innerText(),/散步与运动/);
    await first.uncheck();await dialog.getByText(/新计划：1 项任务/).waitFor();
    await second.uncheck();assert.equal(await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).isEnabled(),false);
    await second.check();await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).click();
    await p.waitForFunction(async()=>{const r=(await window.fixture.app.modulePage('focus',new Date().toLocaleDateString('en-CA'))).running;return r?.taskId==='40000000-0000-4000-8000-000000000108'});
    const old=await p.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000480'));assert.equal(old.status,'finished');
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_RECOVERY_EDIT_OK',engine.name(),viewport.width);
   }finally{await p.close()}
   const r=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});r.setDefaultTimeout(12000);
   try{
    await r.goto('http://127.0.0.1:'+server.address().port+'/?r3-recovery=running');
    await r.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await r.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await r.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=r.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});
    if(await section.getAttribute('aria-expanded')==='false')await section.click();
    await side.getByRole('button',{name:'专注',exact:true}).click();
    r.once('dialog',d=>d.accept());await r.getByRole('button',{name:'保存并调整剩余队列',exact:true}).click();
    const dialog=r.getByRole('dialog',{name:'重新规划未完成专注',exact:true});
    await dialog.getByText(/原会话尚未同步确认/).waitFor();
    assert.equal(await dialog.getByRole('button',{name:'确认启动新计划',exact:true}).isEnabled(),false);
    const old=await r.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000480'));assert.equal(old.status,'finished');
    await r.evaluate(()=>window.fixture.close());console.log('V3_RUNNING_RECOVERY_GUARD_OK',engine.name(),viewport.width);
   }finally{await r.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
