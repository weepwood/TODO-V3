import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R4 project delivery prediction and shared capacity read-only UI',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'project-forecast-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const p=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});p.setDefaultTimeout(15000);
   try{
    await p.goto('http://127.0.0.1:'+server.address().port+'/');
    await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=p.locator('.sidebar');await revealMore(side);const section=side.getByRole('button',{name:'规划视图',exact:true});if(await section.getAttribute('aria-expanded')==='false')await section.click();
    await side.getByRole('button',{name:'项目时间线',exact:true}).click();
    const timeline=p.getByRole('region',{name:'项目时间线',exact:true});
    const panel=timeline.locator('details').filter({has:p.locator('summary').filter({hasText:'工作容量与交付预测'})});
    await panel.locator('summary').first().click();
    await panel.getByText('选择项目清单后，可比较项目优先与全清单共同排程。',{exact:true}).waitFor();
    await timeline.getByRole('combobox',{name:'时间线清单',exact:true}).click();await p.getByRole('option',{name:'工作项目',exact:true}).click();
    await panel.getByRole('combobox',{name:'项目预测范围',exact:true}).click();await p.getByRole('option',{name:'14 天',exact:true}).click();
    await panel.getByRole('checkbox',{name:'使用冻结历史估时校准',exact:true}).check();
    const before=await p.evaluate(()=>window.fixture.app.catalogVersion());
    await panel.getByRole('button',{name:'计算交付预测',exact:true}).click();
    await panel.locator('[data-forecast-solo]').waitFor();await panel.locator('[data-forecast-shared]').waitFor();
    await panel.getByText(/冻结历史样本不足10项/).waitFor();
    const detail=panel.locator('details').filter({has:p.locator('summary').filter({hasText:'共享情景任务明细'})});
    await detail.locator('summary').click();await detail.getByRole('button',{name:'检查 V3 索引性能',exact:true}).waitFor();
    const geometry=await p.evaluate(()=>{const el=document.querySelector('.task-content');return {width:innerWidth,doc:document.documentElement.scrollWidth,client:el.clientWidth,scroll:el.scrollWidth}});
    assert.ok(geometry.doc<=geometry.width+1&&geometry.scroll<=geometry.client+1,JSON.stringify(geometry));
    assert.equal(await p.evaluate(()=>window.fixture.app.catalogVersion()),before);
    await panel.getByRole('combobox',{name:'项目预测预留',exact:true}).click();await p.getByRole('option',{name:'预留 50%',exact:true}).click();
    await panel.getByText('预测参数或数据版本已变化，请重新计算。',{exact:true}).waitFor();assert.equal(await panel.locator('[data-forecast-solo]').count(),0);
    await panel.getByRole('button',{name:'计算交付预测',exact:true}).click();await panel.locator('[data-forecast-solo]').waitFor();
    await p.evaluate(async()=>{const app=window.fixture.app,r=await app.find('40000000-0000-4000-8000-000000000100');await app.execute({type:'task.patch',id:r.id,baseRevision:r.revision,patch:{durationMinutes:90}})});
    await panel.getByText('预测参数或数据版本已变化，请重新计算。',{exact:true}).waitFor();
    assert.equal(await panel.locator('[data-forecast-shared]').count(),0);
    await p.evaluate(()=>window.fixture.close());
    console.log('V3_PROJECT_FORECAST_UI_OK',engine.name(),viewport.width);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
