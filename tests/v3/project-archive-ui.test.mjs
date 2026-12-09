import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R4 project archive capture, export, immutable reload and sync guard in real IndexedDB',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'project-archive-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(15000);
   try{
    const url='http://127.0.0.1:'+server.address().port+'/';
    const open=async()=>{
     await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
     if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
     const side=p.locator('.sidebar'),section=side.getByRole('button',{name:'规划视图',exact:true});if(await section.getAttribute('aria-expanded')==='false')await section.click();
     await side.getByRole('button',{name:'项目时间线',exact:true}).click();
     const timeline=p.getByRole('region',{name:'项目时间线',exact:true});
     const panel=timeline.locator('details.timeline-unscheduled').filter({has:p.locator('summary').filter({hasText:'项目历史归档与复盘'})});
     await panel.locator('summary').first().click();
     await panel.getByText('选择单个项目清单后可冻结或保存。',{exact:true}).waitFor();
     return {timeline,panel};
    };
    await p.goto(url);let {timeline,panel}=await open();
    await timeline.getByRole('combobox',{name:'时间线清单',exact:true}).click();await p.getByRole('option',{name:'工作项目',exact:true}).click();
    const baseline=panel.getByRole('button',{name:'冻结项目基线',exact:true});
    await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='冻结项目基线'&&!b.disabled));
    p.once('dialog',d=>d.accept());await baseline.click();
    await panel.getByText(/基线已冻结：/).waitFor();
    await panel.getByText('工作项目 · 项目基线',{exact:true}).waitFor();
    await panel.getByRole('textbox',{name:'项目复盘总结',exact:true}).fill('需要减少任务切换。');
    p.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'保存项目复盘',exact:true}).click();
    await panel.getByText('需要减少任务切换。',{exact:true}).waitFor();
    const [download]=await Promise.all([p.waitForEvent('download'),panel.getByRole('button',{name:'导出归档 JSON',exact:true}).click()]);
    const review=JSON.parse(await readFile(await download.path(),'utf8'));
    assert.equal(review.kind,'review');assert.equal(review.name,'工作项目');assert.equal(review.notes,'需要减少任务切换。');assert.equal(review.baseline.kind,'baseline');assert.equal(review.tasks.length,5);
    assert.equal(await p.evaluate(async()=> (await window.fixture.app.syncState()).pendingCount),0);
    await panel.locator('summary').filter({hasText:'原计划与结束状态对照'}).click();
    await panel.getByText(/原：计划/).first().waitFor();
    const geo=await p.evaluate(()=>{const el=document.querySelector('.task-content');return {width:innerWidth,doc:document.documentElement.scrollWidth,client:el.clientWidth,scroll:el.scrollWidth}});
    assert.ok(geo.doc<=geo.width+1&&geo.scroll<=geo.client+1,JSON.stringify(geo));
    await p.evaluate(()=>window.fixture.close());await p.reload();({timeline,panel}=await open());
    await panel.locator('summary').filter({hasText:'全部归档目录'}).click();
    await panel.getByRole('button',{name:'工作项目 · 复盘',exact:true}).click();
    await panel.getByText('需要减少任务切换。',{exact:true}).waitFor();
    const [again]=await Promise.all([p.waitForEvent('download'),panel.getByRole('button',{name:'导出归档 JSON',exact:true}).click()]);
    assert.deepEqual(JSON.parse(await readFile(await again.path(),'utf8')),review);
    await timeline.getByRole('combobox',{name:'时间线清单',exact:true}).click();await p.getByRole('option',{name:'工作项目',exact:true}).click();
    await p.evaluate(async()=>{const app=window.fixture.app,r=await app.find('40000000-0000-4000-8000-000000000100');await app.execute({type:'task.patch',id:r.id,baseRevision:r.revision,patch:{durationMinutes:90}})});
    await panel.getByText(/请先同步 1 项待确认操作后保存/).waitFor();
    assert.equal(await panel.getByRole('button',{name:'保存项目复盘',exact:true}).isEnabled(),false);
    await p.evaluate(()=>window.fixture.close());console.log('V3_PROJECT_ARCHIVE_UI_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
