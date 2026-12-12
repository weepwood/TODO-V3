import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

test('checklist: continuous capture, IME, error recovery and focus safety',async()=>{
 const result=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {useState} from 'react';
  import {createRoot} from 'react-dom/client';
  import {ChecklistSection,StepSection} from './src/features/tasks/v3/DetailSupplement.tsx';
  window.reads=0;
  const app={
   taskChildrenPage:async(id,viewVersion)=>{window.reads++;return {status:'ok',children:[],viewVersion}},
   prepareChecklistAppend:async(task,id,text,version)=>({task,id,text,version}),
   executeFromView:async(command,version)=>{
    window.calls.push(command.parent?[command.title,command.parent.id,command.parent.revision,version]:[command.text,command.task,command.version,version]);
    await new Promise(resolve=>window.release=resolve);
   },
  };
  window.calls=[];
  function Fixture(){
   const [item,onItem]=useState(''),[busy,setBusy]=useState(false);
   const run=async(work,success)=>{
    setBusy(true);
    try{await work();if(!window.fail)success();return !window.fail}
    finally{setBusy(false)}
   };
   return <StepSection task={{id:'task',status:'pending',revision:7}} app={app} version="view" run={run} disabled={busy}>
    <ChecklistSection task={{id:'task'}} rows={[{id:'a',text:'已有',done:false}]} version="view"
    complete orderReady app={app} disabled={busy} run={run} item={item} onItem={onItem} onCreated={()=>onItem('')}/>
   </StepSection>;
  }
  createRoot(document.getElementById('root')).render(<Fixture/>);
 `},bundle:true,write:false,outdir:'capture-fixture',format:'iife',jsx:'automatic',logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'}});
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   const page=await browser.newPage();
   page.setDefaultTimeout(3000);
   await page.route('http://localhost/',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div><button id="other">其他</button>'}));
   await page.goto('http://localhost/');
   await page.addScriptTag({content:result.outputFiles.find(f=>f.path.endsWith('.js')).text});
   const input=page.getByLabel('新检查项',{exact:true});
   await input.fill(' 第一项 ');
   await input.dispatchEvent('compositionstart');
   await input.press('Enter');
   await input.dispatchEvent('compositionend');
   assert.deepEqual(await page.evaluate(()=>window.calls),[]);
   await input.press('Enter');
   await page.waitForFunction(()=>window.calls.length===1);
   await input.press('Enter');
   assert.deepEqual(await page.evaluate(()=>window.calls),[['第一项','task','view','view']]);
   await page.evaluate(()=>window.release());
   await page.waitForFunction(()=>document.activeElement.value===''&&!document.activeElement.readOnly);
   assert.equal(await page.getByRole('button',{name:'添加',exact:true}).count(),0);
   await page.keyboard.type('second');
   await page.evaluate(()=>window.fail=true);
   await page.getByRole('button',{name:'添加',exact:true}).click();
   await page.waitForFunction(()=>window.calls.length===2);
   await page.locator('#other').focus();
   await page.evaluate(()=>window.release());
   await page.waitForFunction(()=>!document.querySelector('.check-add input').readOnly);
   assert.equal(await input.inputValue(),'second');
   assert.equal(await page.evaluate(()=>document.activeElement.id),'other');
   const maintenance=page.getByText('整理末尾排序空间');
   assert.equal(await maintenance.isVisible(),false);
   await page.getByText('排序工具').click();
   await maintenance.waitFor();
   assert.equal(await page.evaluate(()=>window.reads),0);
   const children=page.getByRole('button',{name:'子任务',exact:true});
   assert.equal(await page.getByRole('button',{name:'检查项',exact:true}).count(),0);
   assert.equal(await children.getAttribute('aria-expanded'),'false');
   await children.press('Enter');
   const child=page.getByLabel('新建子任务',{exact:true});
   await child.fill('准备发票');
   assert.equal(await input.isVisible(),true);
   await children.click();
   assert.equal(await child.isVisible(),false);
   assert.equal(await input.inputValue(),'second');
   await children.click();
   assert.equal(await child.inputValue(),'准备发票');
   await page.evaluate(()=>window.fail=false);
   await child.dispatchEvent('compositionstart');
   await child.press('Enter');
   await child.dispatchEvent('compositionend');
   assert.equal(await page.evaluate(()=>window.calls.length),2);
   await child.press('Enter');
   await page.waitForFunction(()=>window.calls.length===3);
   await child.press('Enter');
   assert.deepEqual(await page.evaluate(()=>window.calls.slice(2)),[['准备发票','task',7,'view']]);
   await page.evaluate(()=>window.release());
   await page.waitForFunction(()=>document.activeElement.value===''&&!document.activeElement.readOnly);
   assert.equal(await input.isVisible(),true);
   await children.click();
   assert.equal(await child.isVisible(),false);
   assert.equal(await input.inputValue(),'second');
  }finally{await browser.close()}
 }
});

const root=fileURLToPath(new URL('../../',import.meta.url));
test('Direct checklist: handle click, keyboard and cancellation',async()=>{
 const bundle=await build({absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,write:false,outdir:'checklist-direct-fixture',format:'iife',platform:'browser',target:'es2022',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).contents,css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).contents;
 const server=createServer((req,res)=>{res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>')}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
   const page=await browser.newPage({viewport,timezoneId:'Asia/Tokyo',reducedMotion:'reduce'});page.setDefaultTimeout(12000);
   try{
    await page.clock.setFixedTime(new Date('2026-12-10T03:00:00Z'));
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.waitForFunction(()=>window.fixture||window.fixtureError);assert.equal(await page.evaluate(()=>window.fixtureError),undefined);
    if(viewport.width<860)await page.getByRole('button',{name:'打开导航',exact:true}).click();
    await page.locator('.sidebar').getByRole('button',{name:'今天',exact:true}).click();
    await page.locator('.task-body').filter({hasText:'检查 V3 索引性能'}).click();
    const detail=page.locator('.details');
    const rows=detail.locator('.v3-direct-step');
    await rows.nth(2).waitFor();
    const handle=rows.first().locator(':scope > button');
    const actions=page.getByRole('dialog',{name:'检查项操作',exact:true});
    await handle.press('Enter');await actions.waitFor();
    await page.keyboard.press('Escape');await actions.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.closest('.v3-direct-step'));
    await handle.click();
    page.once('dialog',d=>d.dismiss());
    await actions.getByRole('button',{name:/删除检查项/}).click();
    assert.equal(await rows.count(),3);
    if(viewport.width===1440){
     const a=await handle.boundingBox(),b=await rows.nth(1).boundingBox();
     await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
     await page.mouse.down();
     await page.mouse.move(a.x+a.width/2,b.y+b.height/2,{steps:12});
     await page.mouse.up();
    }else{
     await handle.click();await actions.getByRole('button',{name:/下移检查项/}).click();
    }
    await rows.first().getByRole('textbox',{name:'编辑检查项 验证索引一致性'}).waitFor();
    assert.equal(await actions.count(),0);
    console.log('CHECK_MENU_OK',engine.name(),viewport.width);
    await page.evaluate(()=>window.fixture.close());

   }finally{await page.close()}
  }}finally{await browser.close()}
 }}finally{await new Promise(resolve=>server.close(resolve))}
});
