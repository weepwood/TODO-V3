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
   for(const width of [320,390,1000,1024,1440]){
   const page=await browser.newPage({viewport:{width,height:790},hasTouch:width===1024,timezoneId:'Asia/Tokyo'});page.setDefaultTimeout(4500);
   await page.goto('http://127.0.0.1:'+server.address().port+'/?ui=desktop');
   await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
   await page.locator('.task-body').filter({hasText:'整理今天的任务'}).click();
   const detail=page.locator('.details'),title=detail.getByRole('textbox',{name:'任务标题',exact:true});
   await title.waitFor();

   await page.waitForTimeout(350);
   const note=detail.getByRole('textbox',{name:'备注',exact:true});
   await page.waitForFunction(()=>document.querySelector('.v3-detail-quick [aria-label="提醒"]:enabled'));
   const measure=await detail.evaluate(el=>{
    const box=selector=>el.querySelector(selector).getBoundingClientRect();
    const toolbar=box('.inspector-note-tools'),notes=box('#task-note-input'),input=box('.check-add input'),date=box('.date-trigger'),schedule=box('.v3-time-entry');
    const rows=[...el.querySelectorAll('.v3-detail-quick > .editable-property')].map(row=>{
     const label=row.querySelector('.property-label').getBoundingClientRect(),value=row.querySelector('.property-value').getBoundingClientRect();
     return {x:value.left,gap:value.left-label.right,width:value.width,drift:Math.abs(label.top+label.height/2-value.top-value.height/2),overflow:row.scrollWidth-row.clientWidth};
    });
    const targets=['[aria-label="关闭详情"]','[aria-label="详情操作"]','[data-detail-shared=check]','.date-trigger','.v3-time-entry','[aria-label="优先级"]',
     '[aria-label="截止日期"]','[aria-label="提醒"]','[aria-label="编辑标签"]','.inspector-child-toggle','.v3-focus-heading button',
     '.v3-task-focus-details summary','.v3-document-footer button','[aria-label="粗体"]','[aria-label="展开编辑"]'];
    return {clearance:notes.y-toolbar.bottom,noteHeight:notes.height,inputHeight:input.height,alignment:schedule.left-date.left,rows,
     smallest:Math.min(...targets.map(selector=>Math.min(box(selector).width,box(selector).height))),
     overflow:el.querySelector('.detail-content').scrollWidth-el.querySelector('.detail-content').clientWidth}
   });console.log(engine.name(),width,measure);
   const touch=width<=860||width===1024;
   assert.ok(measure.alignment===0&&measure.clearance>=0&&measure.inputHeight>=(touch?44:32)&&measure.overflow<=1);
   assert.equal(measure.rows.length,6);
   assert.ok(measure.rows.every(r=>r.gap>0&&r.width>0&&r.x===measure.rows[0].x&&r.drift<=0.5&&r.overflow<=1));
   if(touch)assert.ok(measure.smallest>=44);
   // Exercise the real token cascade at all three size extremes. Restore the
   // initial preferences before pressing controls or measuring pointer hits.
   const variants=await detail.evaluate(root=>{
    const prefs=document.documentElement.dataset;
    const {density,font,accent}=prefs;
    const content=root.querySelector('.detail-content');
    try{
     return ['coral','blue','teal','violet','rose','slate'].map((color,i)=>{
      prefs.density=['compact','regular','relaxed'][i%3];
      prefs.font=['small','normal','large'][i%3];
      prefs.accent=color;
      const rows=[...content.querySelectorAll('.v3-detail-quick .editable-property')];
      const overflow=Math.max(...[content,...rows,...root.querySelectorAll('.v3-inspector-card,.detail-header')].map(n=>n.scrollWidth-n.clientWidth));
      const rect=content.querySelector('.v3-time-entry').getBoundingClientRect();
      return {overflow,height:rect.height,body:parseFloat(getComputedStyle(rows[0].querySelector('.property-value')).fontSize),
       accent:getComputedStyle(content).getPropertyValue('--accent').trim()};
     });
    }finally{Object.assign(prefs,{density,font,accent})}
   });
   assert.equal(new Set(variants.map(v=>v.accent)).size,6);
   variants.forEach(({overflow,height,body},i)=>{
    assert.ok(overflow<=1&&height>=(touch?44:[32,36,40][i%3]),JSON.stringify(variants));
    assert.equal(body,[12.5,13.5,15][i%3]);
   });
   const check=detail.getByRole('textbox',{name:'新检查项'});
   await check.scrollIntoViewIfNeeded();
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
