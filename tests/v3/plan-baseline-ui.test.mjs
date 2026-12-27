import {waitForState} from './fixtures/wait-for-state.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R3 daily baseline freeze, plan changes, reload and historical review in real IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'baseline-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(12000);
   try{
    // A Monday that is also the first of the month exercises two genuine
    // one-day periods. Thursday separates the four-day week from the month.
    const first=viewport.width===1440;
    // Shift only civil time. Keep performance timers and native idle budgets
    // so the real index maintainer can run before the review is opened.
    await p.addInitScript(iso=>{
     const Real=Date,offset=Real.parse(iso)-Real.now(),now=()=>Real.now()+offset;
     window.Date=new Proxy(Real,{
      construct:(Ctor,args,newTarget)=>Reflect.construct(Ctor,args.length?args:[now()],newTarget),
      apply:()=>new Real(now()).toString(),
      get:(Ctor,key)=>key==='now'?now:Reflect.get(Ctor,key)
     });
    },first?'2027-02-01T03:00:00Z':'2027-02-11T03:00:00Z');
    const url='http://127.0.0.1:'+server.address().port+'/';
    const review=p.getByRole('region',{name:'任务回顾',exact:true});
    // Both bounded and full reports render .review-metrics. Require the
    // actual mode transition, then the full report's version-fenced export.
    const readFull=async()=>{
     // The summary mounts above the action and changes its scroll position.
     // Exercise the real populated partition before switching to the full report.
     await review.locator('[data-p4-review=true] .review-metrics .metric-value').first().waitFor();
     await review.getByRole('button',{name:'读取完整报告',exact:true}).click();
     await review.getByRole('button',{name:'返回分区回顾',exact:true}).waitFor();
     await review.getByRole('button',{name:'导出 Markdown',exact:true}).and(review.locator('button:enabled')).waitFor();
    };
    const open=async()=>{
     await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     // This case verifies baseline freeze/history, not maintenance interleaving.
     // Settle the real readiness flags before navigation so background index
     // publication cannot race a pointer click or invalidate the report.
     await waitForState(p,async()=> (await window.fixture.app.indexMaintenanceStatus()).every(Boolean),undefined,{timeout:12000});
     if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
     const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'业务模块',exact:true});
     if(await section.getAttribute('aria-expanded')==='false')await section.click();
     await side.getByRole('button',{name:'统计',exact:true}).click();
     const stats=p.getByRole('region',{name:'统计',exact:true});
     await stats.getByRole('button',{name:'任务回顾',exact:true}).click();
     await readFull();
    };
    await p.goto(url);await open();
    const panel=review.locator('details').filter({has:p.locator('summary').filter({hasText:'每日计划基线'})});
    await panel.locator('summary').click();
    const freeze=panel.getByRole('button',{name:'冻结当天计划',exact:true});
    await freeze.waitFor();assert.equal(await freeze.isEnabled(),true);
    p.once('dialog',d=>d.accept());await freeze.click();
    await panel.locator('summary').filter({hasText:'已冻结'}).waitFor();
    const original=panel.locator('.review-task-row').filter({hasText:'整理今天的任务'});
    await original.getByText(/原估计 30 分钟/).waitFor();
    assert.equal(await freeze.count(),0);
    const target='40000000-0000-4000-8000-000000000100';
    await p.evaluate(async id=>{const app=window.fixture.app,row=await app.find(id);await app.execute({type:'task.patch',id,baseRevision:row.revision,patch:{durationMinutes:90}})},target);
    await original.getByText(/计划已变更/).waitFor();
    await panel.getByText(/当前对照包含 1 项待同步操作/).waitFor();
    assert.match(await original.innerText(),/原估计 30 分钟/);
    const g=await p.evaluate(()=>{const c=document.querySelector('.task-content');return {width:innerWidth,doc:document.documentElement.scrollWidth,client:c.clientWidth,scroll:c.scrollWidth}});
    assert.ok(g.doc<=g.width+1&&g.scroll<=g.client+1,JSON.stringify(g));
    await review.getByRole('button',{name:'上一周期',exact:true}).click();
    await readFull();
    await panel.locator('summary').waitFor();if(!await panel.evaluate(el=>el.open))await panel.locator('summary').click();
    await panel.getByText('不能补录过去日期的计划基线',{exact:true}).waitFor();
    assert.equal(await freeze.count(),0);
    await review.getByRole('button',{name:'今天',exact:true}).click();
    await readFull();
    await panel.locator('summary').filter({hasText:'已冻结'}).waitFor();if(!await panel.evaluate(el=>el.open))await panel.locator('summary').click();
    await original.getByText(/原估计 30 分钟/).waitFor();
    // Reload from the same isolated database, not from fixture data.
    await p.evaluate(()=>window.fixture.close());
    await p.reload();await open();await panel.locator('summary').click();
    await original.getByText(/原估计 30 分钟/).waitFor();
    assert.match(await original.innerText(),/计划已变更/);
    assert.equal(await freeze.count(),0);
    const exportButton=panel.getByRole('button',{name:'导出计划基线 JSON',exact:true});
    await exportButton.waitFor();
    const [download]=await Promise.all([p.waitForEvent('download'),exportButton.click()]);
    assert.match(download.suggestedFilename(),/^TODO-计划基线-.*\.json$/);
    const exported=JSON.parse(await readFile(await download.path(),'utf8'));
    assert.equal(exported.tasks.find(t=>t.id===target).durationMinutes,30);
    assert.ok(exported.cursor!==undefined&&exported.viewVersion!==undefined);
    for(const mode of ['每周','每月']){
     await review.getByRole('button',{name:mode,exact:true}).click();
     await readFull();
     const period=review.locator('details').filter({has:p.locator('summary').filter({hasText:'历史计划基线汇总'})});
     const coverage='1/'+(first?1:mode==='每周'?4:11)+' 天';
     await period.locator('summary').filter({hasText:coverage}).waitFor();
     if(!await period.evaluate(el=>el.open))await period.locator('summary').click();
     await period.getByText(/原计划/).first().waitFor();
     assert.ok((await period.locator('.record-row').count())>=6);
     await period.getByText(/当前对照包含 1 项待同步操作/).waitFor();
     const layout=await p.evaluate(()=>{const c=document.querySelector('.task-content');return {width:innerWidth,doc:document.documentElement.scrollWidth,client:c.clientWidth,scroll:c.scrollWidth}});
     assert.ok(layout.doc<=layout.width+1&&layout.scroll<=layout.client+1,JSON.stringify(layout));
     const [md]=await Promise.all([p.waitForEvent('download'),review.getByRole('button',{name:'导出 Markdown',exact:true}).click()]);
     const report=await readFile(await md.path(),'utf8');
     assert.ok(report.includes('本机计划基线覆盖 '+coverage),mode+' '+coverage);
     assert.equal(report.match(/本机计划基线覆盖/g)?.length,1);
     if(first)assert.match(report,/计划基线冻结于/);
    }
    if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    await p.locator('.sidebar').getByRole('button',{name:'统计',exact:true}).click();
    const stats=p.getByRole('region',{name:'统计',exact:true});
    await stats.locator('.v3-forecast-disclosure summary').click();
    await stats.getByRole('heading',{name:'冻结估时参考',exact:true}).waitFor();
    await stats.getByText('冻结样本 0 项',{exact:true}).waitFor();
    await stats.getByText('冻结样本不足10项，不提供冻结估时预测。',{exact:true}).waitFor();
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_PLAN_BASELINE_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
