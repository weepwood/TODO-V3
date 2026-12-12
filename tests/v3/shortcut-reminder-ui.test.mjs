import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 scheduling quick reminder only for a valid future time',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'relative-reminder-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const page=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});page.setDefaultTimeout(12000);
   try{
    await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await page.getByRole('button',{name:'打开导航',exact:true}).click();
    await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
    const detail=page.locator('.details');
    const plan=detail.locator('[data-detail-section=plan]');
    await detail.getByRole('button',{name:'时间设置',exact:true}).click();
    await plan.waitFor();
    await plan.getByRole('group',{name:'提醒与重复',exact:true}).waitFor();
    const id='40000000-0000-4000-8000-000000000100';
    const shortcut=plan.locator('.v3-quick-reminder');
    await plan.getByText('添加提醒',{exact:true}).waitFor();
    assert.equal(await shortcut.count(),0);
    const setStart=async time=>page.evaluate(async ({id,time})=>{const app=window.fixture.app,r=await app.find(id);await app.execute({type:'task.schedule',id,baseRevision:r.revision,start:{kind:'floating',dateTime:'2026-12-10T'+time},deadline:r.deadline,durationMinutes:r.durationMinutes})},{id,time});
    await setStart('12:05');
    await plan.getByRole('button',{name:'开始时提醒我'}).waitFor();
    await setStart('16:00');
    await plan.getByRole('button',{name:'开始前 15 分钟提醒我'}).click();
    await plan.getByText('开始前 15 分钟提醒',{exact:true}).waitFor();
    assert.equal(await shortcut.count(),0);
    const rules=await page.evaluate(async id=>(await window.fixture.app.taskSchedule(id)).reminders,id);
    assert.equal(rules.length,1);
    assert.deepEqual(rules[0].when,{kind:'relative',anchor:'start',beforeMinutes:15});
    await page.evaluate(()=>window.fixture.close());
    console.log('V3_QUICK_REMINDER_UI_OK',engine.name(),viewport.width);
   }finally{await page.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
