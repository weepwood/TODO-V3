import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
const css=`*{box-sizing:border-box}body{font:14px system-ui,sans-serif;color:#26303d;background:#f7f8fa;margin:0;padding:24px}h1{font-size:21px;margin:0 0 8px}h2{font-size:16px}p{line-height:1.6}main{display:grid;grid-template-columns:240px minmax(0,1fr);gap:16px;max-width:1200px;margin:auto}aside,section{background:white;border:1px solid #dfe3e8;border-radius:12px;padding:16px;min-width:0}aside button{display:block;width:100%;text-align:left;margin:8px 0}button,select,textarea{font:inherit;border:1px solid #bcc4ce;background:white;border-radius:7px;min-height:44px;padding:8px;color:inherit}button[aria-pressed=true]{background:#e8eef8;border-color:#7891b6}textarea{width:100%;margin-top:16px;min-height:72px}.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.comparison{display:grid;gap:8px}.compare-row{display:grid;grid-template-columns:82px repeat(3,minmax(0,1fr)) 90px;gap:8px;padding:10px 0;border-bottom:1px solid #eee;align-items:center;overflow-wrap:anywhere}.compare-cell small{display:none}section p{overflow-wrap:anywhere}.compare-header{color:#697383}#status{min-height:24px;max-width:1200px;margin:12px auto}@media(max-width:600px){body{padding:12px}main{grid-template-columns:minmax(0,1fr);gap:12px}.compare-header{display:none}.compare-row{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.compare-row strong,.compare-row select{grid-column:1/-1}.compare-cell small{display:block;color:#697383;margin-bottom:4px}.actions button{flex:1 1 40%}}`;
test('R7-04 isolated conflict UI, real IndexedDB decisions and restart at desktop/mobile widths',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:['tests/v3/fixtures/conflict-decision-ui.ts'],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',logLevel:'error'});
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; style-src 'self'; worker-src 'self' blob:");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].contents)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><h1>独立冲突恢复 · 合成演示</h1><div id="status" role="status"></div><main></main><script src="/fixture.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();try{for(const width of [1440,390]){
   const context=await browser.newContext({viewport:{width,height:900}});try{
    const page=await context.newPage();page.setDefaultTimeout(45000);await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>document.querySelector('#status').textContent==='隔离演示已就绪');
    const buttons=page.locator('aside button');assert.equal(await buttons.count(),6);
    const checks=[['采纳本机','已采纳本机'],['字段合并','已合并'],['采纳本机','已采纳本机'],['采纳本机','已采纳本机'],['采纳远端','已采纳远端'],['忽略','已忽略']];
    for(const [i,[action,result]] of checks.entries()){
     await buttons.nth(i).click();await page.getByRole('heading',{name:'差异查看'}).waitFor();
     if(i===0){await page.getByRole('button',{name:action,exact:true}).click();await page.getByText('请填写处理依据',{exact:true}).waitFor()}
     if(i===1){await page.getByLabel('合并 标题').selectOption('local');await page.getByLabel('合并 备注').selectOption('remote')}
     await page.getByLabel('处理依据').fill('隔离验收 '+i);
     await page.getByRole('button',{name:action,exact:true}).click();
     await page.waitForFunction(({i,result})=>document.querySelectorAll('aside button')[i]?.textContent.includes(result),{i,result});
     await page.locator('section').getByText('本机决策',{exact:false}).waitFor({state:'visible'});
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    const before=await page.evaluate(()=>window.decisionFixture.inspect());assert.ok(before.sourceUnchanged&&before.evidenceUnchanged);assert.equal(before.pending,0);assert.equal(before.nextPush,null);assert.deepEqual(before.indexes,Array(12).fill(true));
    await page.reload();await page.waitForFunction(()=>document.querySelector('#status').textContent==='隔离演示已就绪');const after=await page.evaluate(()=>window.decisionFixture.inspect());assert.deepEqual(after.items,before.items);assert.equal(after.pending,0);
    console.log('R704_DECISION_UI',engine.name(),width,JSON.stringify({decisions:6,states:6,requiredBasis:true,noOverflow:true,indexes:12,sourceUnchanged:true,evidenceUnchanged:true,reload:true,replay:0}));
   }finally{await context.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(r=>server.close(r))}
});
