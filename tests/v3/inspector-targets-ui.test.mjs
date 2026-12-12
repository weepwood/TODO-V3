import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
const root=fileURLToPath(new URL('../../',import.meta.url));
test('Inspector note toolbar, inline scheduling and step target geometry',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'detail-ui-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   for(const width of [320,390,1000,1440]){
   const page=await browser.newPage({viewport:{width,height:790},timezoneId:'Asia/Tokyo'});page.setDefaultTimeout(4500);
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
   await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
   const detail=page.locator('.details'),title=detail.getByRole('textbox',{name:'任务标题',exact:true});
   await title.waitFor();

   await page.waitForTimeout(350);
   const note=detail.getByRole('textbox',{name:'备注',exact:true});
   const measure=await detail.evaluate(el=>{
    const box=selector=>el.querySelector(selector).getBoundingClientRect();
    const toolbar=box('.inspector-note-tools'),notes=box('#task-note-input'),input=box('.check-add input'),date=box('.date-trigger'),schedule=box('.v3-time-entry');
    return {clearance:notes.y-toolbar.bottom,noteHeight:notes.height,inputHeight:input.height,alignment:schedule.top-date.top,overflow:el.querySelector('.detail-content').scrollWidth-el.querySelector('.detail-content').clientWidth}
   });console.log(engine.name(),width,measure);
   assert.ok(measure.alignment===0&&measure.clearance>=0&&measure.inputHeight>=(width<=390?44:32)&&measure.overflow<=1);
   const check=detail.getByRole('textbox',{name:'新检查项'});
   const plus=await detail.locator('.check-add>svg').first().boundingBox();
   await page.mouse.click(plus.x+8,plus.y+8);
   assert.ok(await check.evaluate(n=>n===document.activeElement));
   await note.fill('Abcd');
   await note.selectText();
   await detail.getByRole('button',{name:'粗体',exact:true}).press('Enter');
   await page.waitForFunction(()=>document.querySelector('#task-note-input').value==='**Abcd**');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('#task-note-input'));
   await page.close();
   }
  }finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
