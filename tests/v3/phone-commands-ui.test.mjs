import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const root=fileURLToPath(new URL('../../',import.meta.url));
test('V3 phone search and sheet keep a single command entry and restore focus',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'journey-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const byType=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).contents;
 const files={
  '/fixture.js':['application/javascript',byType('.js')],
  '/fixture.css':['text/css',byType('.css')],
  '/':['text/html; charset=utf-8','<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>']
 };
 const server=createServer((req,res)=>{
  const file=files[new URL(req.url,'http://127.0.0.1').pathname];
  if(!file){res.writeHead(404).end();return}
  res.writeHead(200,{'Content-Type':file[0],'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'"}).end(file[1]);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{for(const width of [1440,390,320]){
   const p=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',timezoneId:'Asia/Shanghai'});
   try{
    p.setDefaultTimeout(3800);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    const ready=async()=>{await p.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await p.evaluate(()=>window.fixtureError),undefined)};

    await p.goto('http://127.0.0.1:'+server.address().port+'/');await ready();
    if(width>860){
     const trigger=p.locator('header.toolbar .global-search-trigger');
     await trigger.press('Enter');
     await p.waitForFunction(()=>document.activeElement.matches('.palette-search input'));
     await p.keyboard.press('Escape');
     await p.waitForFunction(()=>document.activeElement.matches('.global-search-trigger'));
     continue;
    }
    const mobile=p.locator('header.toolbar[data-surface="mobile"]');
    const search=mobile.getByRole('button',{name:'全局搜索',exact:true});
    const more=p.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true});
    await search.waitFor();
    const dims=await mobile.locator('button').evaluateAll(btns=>btns.filter(b=>b.clientWidth).map(b=>[b.clientWidth,b.clientHeight,b.innerText,b.querySelector('span')?.scrollWidth,b.querySelector('span')?.clientWidth]));
    assert.ok(dims.every(([, , ,sw,cw])=>!sw||sw<=cw));
    assert.ok(dims.every(([w,h])=>w>=44&&h>=44));
    await search.click();
    const input=p.getByRole('combobox',{name:'搜索命令与任务'});
    await input.waitFor();
    await p.waitForFunction(()=>document.activeElement.matches('.palette-search input'));
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.activeElement.matches('.global-search-trigger'));
    await more.press('Enter');
    const sheet=p.getByRole('dialog',{name:'工作空间'});
    await sheet.waitFor();
    assert.equal(await sheet.getByRole('button',{name:'命令面板',exact:true}).count(),0);
    await sheet.getByRole('region',{name:'工具'}).getByRole('button',{name:'自动化工作台'}).waitFor();
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.activeElement.getAttribute('aria-label')==='更多');
    await p.evaluate(()=>document.documentElement.dataset.visualProfile='legacy');
    await p.waitForFunction(()=>document.querySelector('.rail>button')?.getAttribute('aria-label')==='设置');
    await more.click();
    await sheet.getByRole('button',{name:'命令面板',exact:true}).click();
    await input.waitFor();
    await p.waitForFunction(()=>document.activeElement.matches('.palette-search input'));
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.activeElement.getAttribute('aria-label')==='更多');
    assert.deepEqual(errors,[]);
   }finally{await p.close()}
  }}finally{await browser.close()}
 }}finally{server.close()}
});
