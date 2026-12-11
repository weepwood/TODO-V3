import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
const css='*{box-sizing:border-box}body{font:14px system-ui;margin:16px}main{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px}button,textarea{font:inherit;min-height:44px}aside button{display:block;width:100%;margin-bottom:8px}textarea{display:block;width:100%;margin:12px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere}article{border:1px solid #aaa;padding:12px;min-width:0;margin:12px 0}section{min-width:0;overflow-wrap:anywhere}@media(max-width:600px){main{grid-template-columns:minmax(0,1fr)}}';
test('complex conflict explicit manual review, actual IndexedDB four browser/width combinations and reload',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/complex-conflict-ui.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; style-src 'self'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><h1>复杂冲突隔离审查</h1><div id="status" role="status"></div><main></main><script src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));try{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();try{for(const width of [1440,390]){
 const ctx=await browser.newContext({viewport:{width,height:900}});try{
 const p=await ctx.newPage();p.setDefaultTimeout(30000);await p.goto('http://127.0.0.1:'+server.address().port);
 await p.waitForFunction(()=>document.querySelector('#status').textContent==='隔离演示已就绪'||document.querySelector('#status').textContent.startsWith('错误'));assert.equal(await p.locator('#status').textContent(),'隔离演示已就绪');
 const before=await p.evaluate(()=>window.complexFixture.inspect()),buttons=p.locator('aside button');assert.equal(await buttons.count(),5);
 const types=['多实体冲突','硬删除墓碑','跨清单移动','附件引用','附件引用'];
 for(let i=0;i<5;i++){
  await buttons.nth(i).click();await p.getByRole('heading',{name:'复杂冲突证据'}).waitFor();
  const panel=p.locator('section');assert.ok((await panel.innerText()).includes(types[i]));
  assert.equal(await panel.getByRole('heading',{name:'本机预测',exact:true}).count(),i===0?2:1);
  if(i===1||i===3)assert.ok((await panel.innerText()).includes('task-tombstone'));
  if(i===3||i===4)assert.ok((await panel.innerText()).includes('proof')||(await panel.innerText()).includes('sha256'));
  assert.equal(await panel.getByRole('button',{name:'采纳本机'}).count(),0);
  await panel.getByRole('button',{name:'确认保留基线并归档'}).click();await p.getByText('请填写处理依据',{exact:true}).waitFor();
  await panel.getByLabel('处理依据').fill('人工核对第 '+(i+1)+' 项，明确保留基线');
  await panel.getByRole('button',{name:'确认保留基线并归档'}).click();
  await panel.getByText('已审查保留基线',{exact:true}).waitFor();assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 const after=await p.evaluate(()=>window.complexFixture.inspect());for(const k of ['source','evidence','rows'])assert.deepEqual(after[k],before[k]);assert.equal(after.items.filter(i=>i.status==='ignored').length,5);assert.deepEqual(after.indexes,Array(12).fill(true));assert.equal(after.pending,0);assert.equal(after.nextPush,null);
 await p.reload();await p.waitForFunction(()=>document.querySelector('#status').textContent==='隔离演示已就绪');assert.deepEqual(await p.evaluate(()=>window.complexFixture.inspect()),after);
 await p.evaluate(()=>window.complexFixture.close());
 console.log('COMPLEX_REVIEW_BROWSER',engine.name(),width,JSON.stringify({decisions:5,shapes:4,requiredBasis:true,indexes:12,replay:0,sourceUnchanged:true,evidenceUnchanged:true,rowsUnchanged:true,reload:true}));
 }finally{await ctx.close()}
 }}finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
