import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R3 relative reminder creation, schedule linkage and disable in IndexedDB',async()=>{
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
    await detail.getByRole('button',{name:'展开时间、提醒与计划',exact:true}).click();
    await detail.locator('[data-detail-section=plan]').getByRole('button',{name:'提醒',exact:true}).click();
    const panel=page.getByRole('dialog',{name:'提醒设置',exact:true});
    await panel.getByRole('checkbox',{name:'随任务计划移动',exact:true}).check();
    await panel.getByText('锚点没有可唯一解析的时间；规则保留，暂不投递。',{exact:true}).waitFor();
    await panel.getByRole('button',{name:'添加提醒',exact:true}).click();
    const row=panel.locator('.v3-reminder-row').filter({hasText:'计划开始前 15 分钟'});
    await row.getByText(/等待有效定时锚点/).waitFor();
    const id='40000000-0000-4000-8000-000000000100';
    const r=await page.evaluate(async id=>(await window.fixture.app.taskSchedule(id)).reminders[0],id);
    assert.deepEqual(r.when,{kind:'relative',anchor:'start',beforeMinutes:15});
    const setStart=async time=>page.evaluate(async ({id,time})=>{const app=window.fixture.app,r=await app.find(id);await app.execute({type:'task.schedule',id,baseRevision:r.revision,start:{kind:'floating',dateTime:'2026-12-10T'+time},deadline:r.deadline,durationMinutes:r.durationMinutes})},{id,time});
    await setStart('14:00');
    await row.getByText(/13:45/).waitFor().catch(async e=>{console.log('REMINDER_UI_DIAGNOSTIC',await panel.count(),await panel.allTextContents());throw e});
    await setStart('16:00');
    await row.getByText(/15:45/).waitFor();
    const preserved=await page.evaluate(async id=>(await window.fixture.app.taskSchedule(id)).reminders[0],id);
    assert.deepEqual(preserved,r);
    await row.getByRole('button',{name:'停用提醒 计划开始前 15 分钟',exact:true}).click();
    await row.getByRole('button',{name:'启用提醒 计划开始前 15 分钟',exact:true}).waitFor();
    await row.getByRole('button',{name:'编辑相对提醒 计划开始前 15 分钟',exact:true}).click();
    const offset=panel.getByLabel('编辑提前分钟');
    const save=panel.getByRole('button',{name:'保存提醒规则',exact:true});
    await offset.fill('10081');assert.equal(await save.isDisabled(),true);
    await offset.fill('37');
    await panel.getByRole('combobox',{name:'编辑提醒依据'}).click();
    await page.getByRole('option',{name:'截止时间',exact:true}).click();
    await save.click();
    const updated=panel.locator('.v3-reminder-row').filter({hasText:'截止时间前 37 分钟'});
    await updated.getByRole('button',{name:'启用提醒 截止时间前 37 分钟',exact:true}).waitFor();
    const edited=await page.evaluate(async id=>(await window.fixture.app.taskSchedule(id)).reminders[0],id);
    assert.equal(edited.id,r.id);assert.equal(edited.enabled,false);
    assert.deepEqual(edited.when,{kind:'relative',anchor:'deadline',beforeMinutes:37});
    await updated.getByRole('button',{name:'编辑相对提醒 截止时间前 37 分钟',exact:true}).click();
    await offset.fill('42');
    await page.evaluate(async reminder=>{await window.fixture.app.execute({type:'reminder.edit',id:reminder.id,baseRevision:reminder.revision,when:reminder.when,enabled:true})},edited);
    await panel.getByText('提醒规则已变化，请取消后重新编辑。',{exact:true}).waitFor();
    assert.equal(await save.isDisabled(),true);
    await panel.getByRole('button',{name:'取消编辑提醒',exact:true}).click();
    const latest=await page.evaluate(async id=>(await window.fixture.app.taskSchedule(id)).reminders[0],id);
    assert.equal(latest.id,r.id);assert.equal(latest.enabled,true);assert.deepEqual(latest.when,edited.when);
    await page.evaluate(()=>window.fixture.close());
    console.log('V3_RELATIVE_REMINDER_UI_OK',engine.name(),viewport.width);
   }finally{await page.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
