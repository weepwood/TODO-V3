import {revealMore} from './fixtures/sidebar.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('R7-05 cross-page search and finite undo feedback',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/r705-tail.tsx'},bundle:true,write:false,outdir:'r705-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");const ext=req.url==='/fixture.js'?'.js':req.url==='/fixture.css'?'.css':null;if(ext){res.setHeader('Content-Type',ext==='.js'?'text/javascript':'text/css');res.end(bundle.outputFiles.find(f=>f.path.endsWith(ext)).contents)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900}});try{
    const p=await context.newPage();p.setDefaultTimeout(12000);
    await p.clock.setFixedTime(new Date(2026,11,11,10));
    await p.goto('http://127.0.0.1:'+server.address().port);await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined);
    const palette=p.getByRole('dialog',{name:'命令面板'}),detail=p.locator('.details');
    await p.getByRole('button',{name:'全局搜索',exact:true}).click();
    await palette.getByRole('combobox',{name:'搜索命令与任务'}).fill('跨页任务 125');
    await palette.getByRole('option').filter({hasText:'跨页任务 125'}).click();
    await palette.waitFor({state:'hidden'});
    await detail.getByRole('textbox',{name:'任务标题',exact:true}).waitFor();
    assert.equal(await detail.getByRole('textbox',{name:'任务标题',exact:true}).inputValue(),'跨页任务 125');
    await p.locator('.v3-pagination').getByText('第 3 页',{exact:true}).waitFor({state:'attached'});
    await p.locator('.task-body[data-task-id]').filter({hasText:'跨页任务 125'}).waitFor({state:'attached'});
    await detail.getByRole('button',{name:'关闭详情',exact:true}).click();await detail.waitFor({state:'detached'});
    await p.locator('.v3-pagination').getByText('第 1 页',{exact:true}).waitFor();
    await p.locator('.task-body[data-task-id]').filter({hasText:'跨页任务 001'}).waitFor();
    await p.evaluate(async()=>{const {app,target}=window.fixture;const row=await app.find(target);await app.execute({type:'task.edit',id:target,baseRevision:row.revision,patch:{title:'已确认编辑'}});await app.sync()});
    assert.equal(await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),0);
    if(width===390)await p.getByRole('button',{name:'打开导航',exact:true}).click();
    const side=p.locator('.sidebar');await revealMore(side);const group=side.getByRole('button',{name:'历史记录',exact:true});
    if(await group.getAttribute('aria-expanded')==='false')await group.click();
    await side.getByRole('button',{name:'操作历史',exact:true}).click();
    const history=p.getByRole('dialog',{name:'操作历史',exact:true}),undo=history.getByRole('button',{name:'撤销编辑',exact:true});
    await undo.click();
    await history.getByText('撤销已保存到本机，等待同步确认。',{exact:true}).waitFor();
    assert.equal(await p.evaluate(async()=>{const {app,target}=window.fixture;return (await app.find(target)).title}),'跨页任务 125');
    assert.equal(await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),1);
    await undo.click();
    await history.getByRole('alert').filter({hasText:'任务已变化或存在待同步操作，不能撤销此编辑。'}).waitFor();
    assert.equal(await p.evaluate(async()=>(await window.fixture.app.syncState()).pendingCount),1);
    console.log('R705_TAIL_OK',engine.name(),width);
    await p.evaluate(()=>window.fixture.close());
   }finally{await context.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
