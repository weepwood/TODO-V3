import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R5 habit binding refresh, frozen finish and capacity fallback',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'r5-habit-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   for(const mode of ['start','finish','full']){
    const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
    try{
     await p.goto('http://127.0.0.1:'+server.address().port+'/?r5-habit='+mode);
     await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
     const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});
     if(await section.getAttribute('aria-expanded')==='false')await section.click();
     await side.getByRole('button',{name:'专注',exact:true}).click();
     const panel=p.getByRole('region',{name:'专注',exact:true});
     const start=mode==='start',full=mode==='full';
     const before=await p.evaluate(()=>Date.now());
     await panel.getByRole('button',{name:start?'绑定习惯后开始':full?'结束并计入绑定习惯':'保存专注并计入习惯',exact:true}).click();
     const dialog=p.getByRole('dialog',{name:start?'绑定习惯并开始专注':'专注计入习惯',exact:true});
     await dialog.waitFor();const frozenUpper=await p.evaluate(()=>Date.now());
     const picker=dialog.getByRole('combobox',{name:start?'选择绑定习惯':'选择计时习惯',exact:true});
     const confirm=dialog.getByRole('button',{name:start?'确认绑定并开始':'确认保存并打卡',exact:true});
     if(full){
      await dialog.getByText('当日流水已达上限，可仅保存专注',{exact:true}).waitFor();
      assert.equal(await confirm.isDisabled(),true);assert.equal(await picker.isDisabled(),true);
      const prior=await p.evaluate(()=>window.fixture.app.find('40000000-0000-4000-8000-000000000491'));
      // Fallback saves the frozen elapsed time, not the time after the dialog.
      await dialog.getByRole('button',{name:'仅保存本次专注',exact:true}).click();await dialog.waitFor({state:'hidden'});
      const result=await p.evaluate(async()=>{const a=window.fixture.app;return {timer:await a.find('40000000-0000-4000-8000-000000000492'),checkin:await a.find('40000000-0000-4000-8000-000000000491')}});
      assert.equal(result.timer.status,'finished');assert.equal(result.timer.habitCredit,undefined);assert.deepEqual(result.checkin,prior);
      assert.ok(Date.parse(result.timer.endedAt)>=before&&Date.parse(result.timer.endedAt)<=frozenUpper);
     }else{
      await dialog.getByRole('textbox',{name:start?'搜索绑定习惯':'搜索计时习惯',exact:true}).fill('R5 Capacity');
      await dialog.getByRole('button',{name:'搜索习惯',exact:true}).click();
      await dialog.getByText('显示 1/1 项候选。',{exact:true}).waitFor();
      await picker.click();await p.getByRole('option',{name:'R5 Capacity fixture',exact:true}).click();
      await p.waitForFunction(()=>document.querySelector('.dialog-actions button.primary')?.disabled===false);
      await p.evaluate(()=>{const app=window.fixture.app,original=app.focusHabitOptions;let release;const gate=new Promise(r=>release=r);window.probe={entered:false,release,original};app.focusHabitOptions=async(...args)=>{window.probe.entered=true;await gate;return original(...args)};});
      await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'R5 binding refresh'}));
      await p.waitForFunction(()=>window.probe.entered);
      assert.match(await picker.innerText(),/R5 Capacity fixture/);assert.equal(await picker.isDisabled(),true);assert.equal(await confirm.isDisabled(),true);
      await p.evaluate(()=>{window.fixture.app.focusHabitOptions=window.probe.original;window.probe.release()});
      await p.waitForFunction(()=>document.querySelector('.dialog-actions button.primary')?.disabled===false);
      await p.evaluate(()=>{const app=window.fixture.app,original=app.focusHabitOptions;let fail=true;app.focusHabitOptions=(...args)=>{if(fail){fail=false;return Promise.reject(Error('fixture binding read failure'))}return original(...args)}});
      await p.evaluate(()=>window.fixture.app.execute({type:'list.create',id:crypto.randomUUID(),name:'R5 binding retry'}));
      await dialog.getByText(/fixture binding read failure/).waitFor();assert.match(await picker.innerText(),/R5 Capacity fixture/);assert.equal(await confirm.isDisabled(),true);
      await dialog.getByRole('button',{name:'重新读取习惯',exact:true}).click();
      await p.waitForFunction(()=>document.querySelector('.dialog-actions button.primary')?.disabled===false);
      assert.match(await picker.innerText(),/R5 Capacity fixture/);
      await confirm.click();await dialog.waitFor({state:'hidden'});
      const state=await p.evaluate(async()=>{const a=window.fixture.app,day=new Date().toLocaleDateString('en-CA');return {running:(await a.modulePage('focus',day)).running,timer:await a.find('40000000-0000-4000-8000-000000000492')}});
      if(start){assert.equal(state.running.habitBinding.habitId,'40000000-0000-4000-8000-000000000490');assert.equal(state.running.habitCredit,undefined)}
      else {assert.equal(state.timer.status,'finished');assert.equal(state.timer.habitCredit.minutes,2);const c=await p.evaluate(id=>window.fixture.app.find(id),state.timer.habitCredit.checkinId);assert.equal(c.amount,2);assert.equal(c.journal.entries[0].source,state.timer.id);assert.ok(Date.parse(state.timer.endedAt)>=before&&Date.parse(state.timer.endedAt)<=frozenUpper)}
     }
     await p.evaluate(()=>window.fixture.close());console.log('V3_FOCUS_HABIT_BINDING_OK',engine.name(),viewport.width,mode);
    }finally{await p.close()}
   }
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
